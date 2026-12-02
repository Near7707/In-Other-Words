import { t, setLanguage, getLanguage } from './src/i18n.js';
import { getSettings, saveSettings, onSettingsChanged, notifySettingsChanged, targetLanguageName, instructionMark, VERSION } from './src/settings.js';
import { gatherReferences, getCurrentCharacter, buildCardText, getPersonaSheet, getRawPersonaSheet, sheetPrint } from './src/refs.js';
import { buildMessages, buildSummaryMessages, messagesForDisplay, tidySummary, parseCorrection } from './src/prompt.js';
import { precheck, judgeLanguage, mostlyOtherLanguage, requestCompletion, cleanResult, matchEllipses, validateResult, splitInstruction, applyQuotes, TranslateError } from './src/translate.js';
import { initPanel, openPanel, closePanel, refreshPanel, isPanelOpen, isPast } from './src/panel.js';
import { initExtSettings, renderExtSettings, refreshSummaryBox, refreshPersonaNoteBox, refreshProfileSelects, openExtSettings } from './src/extsettings.js';
import { toast, confirmPopup, textPopup, uid } from './src/util.js';
import { currentRoom, currentRoomKey, loadPersonaModule, slimRefs, saveLast, loadLast, currentPersonaAvatar, cleanFixes } from './src/store.js';
import { initWand, ensureWandItem } from './src/wand.js';
import { addNotes, notesFromRun } from './src/notes.js';
import { initOriginals, attachOriginal, renderOriginals } from './src/original.js';
import { addStarterStyles, seedStylesOnce, updateStarterTexts } from './src/styles.js';
import { initButton, ensureButton as ensureButtonIn, renderButton as renderButtonIn, resetFloatPosition } from './src/button.js';

const LOG = '[In Other Words]';

/** @type {'idle'|'busy'|'done'|'failed'} */
let state = 'idle';
let controller = null;
// { id, time, source, body, result, refs (slim), tokens, room, roomName, mode, how, instruction, usedInstruction,
//   pickedMode, instructionFromText, styleId, styleName, profileId,
//   correction only: strength, strengthHow, pickedStrength, study, fixes, explainMissing } — also kept on this device (store.js)
let lastRun = null;
let lastSent = null; // messages
let lastError = '';
let lastFailedSource = '';
let lastFailedOpts = {}; // { mode, instruction, strength } of the run that failed
let warnedDouble = false;
/** Which summary is being made right now: '' | 'char' | 'persona'. */
let summaryBusy = '';

function ctx() {
    return SillyTavern.getContext();
}

/** The last result belongs to another chat: it can be read, not reused. */
function otherRoom(run = lastRun) {
    return Boolean(run) && run.room !== currentRoomKey();
}

function keepLast() {
    saveLast(lastRun);
}

function textarea() {
    return /** @type {HTMLTextAreaElement|null} */ (document.getElementById('send_textarea'));
}

/** Put text into SillyTavern's input box and let it resize. */
function writeInput(text) {
    const ta = textarea();
    if (!ta) return;
    ta.value = text;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
}

// ---------------- button ----------------

function ensureButton() {
    return ensureButtonIn(state);
}

function renderButton() {
    renderButtonIn(state);
}

function setState(next) {
    state = next;
    renderButton();
}

function onButtonTap() {
    if (state === 'busy') return cancel();
    if (state === 'done') {
        if (isPanelOpen()) return closePanel();
        return openPanel('refs', { lastRun, lastError });
    }
    if (state === 'failed') return retry();
    return translate();
}

function cancel() {
    controller?.abort();
}

// ---------------- translation ----------------

function warnDoubleTranslate() {
    if (warnedDouble) return;
    const all = ctx().extensionSettings || {};
    const disabled = all.disabledExtensions || [];
    const builtIn = all.translate?.auto_mode;
    if (!disabled.includes('translate') && (builtIn === 'inputs' || builtIn === 'both')) {
        warnedDouble = true;
        toast('warning', t('t_warn_builtin'));
        return;
    }
    if (all['verba-deep']?.autoInput === true) {
        warnedDouble = true;
        toast('warning', t('t_warn_other'));
    }
}

async function countTokens(messages) {
    try {
        const text = messages.map(m => m.content).join('\n');
        if (ctx().getTokenCountAsync) return await ctx().getTokenCountAsync(text);
    } catch { /* estimate below */ }
    return Math.round(messages.map(m => m.content).join('').length / 3);
}

/** Answers with every fix explained are much longer. */
function replyLength(mode, study) {
    const n = getSettings().maxTokens;
    if (mode !== 'correct') return n;
    return Math.min(8000, study ? Math.max(3000, n * 2) : n + 500);
}

/**
 * @param {{ source?: string, mode?: 'auto'|'translate'|'interpret'|'correct', instruction?: string, strength?: string }} [opts]
 *   source: translate this instead of the input box (redo/retry). It may still hold "::" instructions.
 *   mode: use this mode just this once ('auto' = work it out).
 *   instruction: one-time instruction to use instead of the ones written in the text.
 *   strength: correction strength just this once.
 */
let switchNoticeShown = false;

async function translate(opts = {}) {
    if (state === 'busy') return;
    const ta = textarea();
    if (!ta) return;
    const s = getSettings();
    const startValue = ta.value;
    const profileId = s.profileId || '';
    const source = opts.source ?? startValue;
    const { body, instruction: written } = splitInstruction(source, instructionMark(s));
    const instruction = String(opts.instruction ?? written).trim();
    const why = precheck(body);
    if (why) {
        toast('info', t(why, { lang: targetLanguageName() }));
        return;
    }
    // Which mode, and how it was chosen (shown in the confirm panel).
    // Auto corrects text in the target language and uses autoMode for other languages.
    // When it cannot tell (short Latin-letter text), it corrects: correction also puts other-language parts
    // into the target language, so a wrong guess still ends in the target language.
    const asked = opts.mode ?? s.mode;
    const lang = judgeLanguage(body);
    let mode = asked === 'auto' ? (lang === 'other' ? s.autoMode : 'correct') : asked;
    let how = asked === 'auto' ? 'auto' : opts.mode ? 'once' : 'fixed';
    // Correct as the usual mode, but the line is (nearly) all another language: correcting would only
    // translate it with the wrong rules, so it goes the way Auto sends other languages. Correct picked
    // just for this message still corrects.
    if (how === 'fixed' && mode === 'correct' && mostlyOtherLanguage(body)) {
        mode = s.autoMode;
        how = 'switched';
        // Said once a session; the confirm panel also shows it every time.
        if (!switchNoticeShown) {
            switchNoticeShown = true;
            toast('info', t('t_switched', { lang: targetLanguageName(), mode: t(mode === 'translate' ? 'mode_translate' : 'mode_interpret') }));
        }
    }
    if (lang === 'target' && (mode === 'translate' || mode === 'interpret')) {
        toast('info', t('t_already_target', { lang: targetLanguageName() }));
        return;
    }
    const correcting = mode === 'correct';
    const strength = opts.strength || s.correctStrength;
    const study = correcting && s.studyMode;
    warnDoubleTranslate();

    const room = currentRoom();
    controller = new AbortController();
    const signal = controller.signal;
    closePanel();
    setState('busy');
    lastFailedSource = source;
    lastFailedOpts = { mode: opts.mode, instruction: opts.instruction, strength: opts.strength };

    try {
        const refs = await gatherReferences(body);
        const whyLang = getLanguage() === 'ko' ? 'Korean' : 'English';
        const messages = buildMessages(body, refs, { mode, instruction, strength, explain: study, whyLang });
        lastSent = messages;
        const raw = await requestCompletion(messages, signal, replyLength(mode, study));
        if (signal.aborted) throw new DOMException('aborted', 'AbortError');
        let text = cleanResult(raw);
        let fixes;
        if (correcting) {
            const read = parseCorrection(text);
            text = read.text;
            fixes = cleanFixes(read.fixes);
        }
        // Correction keeps the user's own shape, so the quote choice is only for translate / interpret.
        const shaped = matchEllipses(body, text);
        const result = correcting ? shaped : applyQuotes(body, shaped, getSettings().quoteMode);
        const names = [ctx().name2, refs.character?.name].filter(Boolean);
        // Check before the quote step too: wrapping in quotes would hide a line that starts
        // with a speaker name or "Reasoning:". The check after it still catches what unwrapping shows.
        const bad = (result !== shaped && validateResult(body, shaped, names)) || validateResult(body, result, names);
        if (bad) throw new TranslateError(bad);

        if (currentRoomKey() !== (room?.key ?? null)) {
            toast('warning', t('t_chat_changed'));
            setState('idle');
            return;
        }
        if (textarea()?.value !== startValue) {
            toast('warning', t('t_input_changed'));
            setState('idle');
            return;
        }
        writeInput(result);
        const tokens = await countTokens(messages);
        lastRun = {
            id: uid(), time: Date.now(), source, body, result, refs: slimRefs(refs), tokens,
            room: room?.key ?? null, roomName: room?.name ?? '', mode, how, instruction, usedInstruction: instruction,
            pickedMode: undefined, instructionFromText: Boolean(instruction) && instruction === written.trim(),
            styleId: refs.style?.id ?? '', styleName: refs.style?.name ?? '', target: targetLanguageName(), profileId,
        };
        if (correcting) {
            Object.assign(lastRun, {
                strength, strengthHow: opts.strength ? 'once' : 'fixed', pickedStrength: undefined, study,
                fixes: fixes ?? null,
                // With study mode on, the reasons are the point: say so when they did not come back.
                explainMissing: study && (!fixes || (fixes.length > 0 && fixes.every(f => !f.why))),
            });
            if (lastRun.explainMissing) toast('warning', t('t_no_explain'));
        }
        keepLast();
        lastError = '';
        if (study) {
            // Study mode: the panel opens right away with the reasons.
            setState('done');
            openPanel('refs', { lastRun, lastError });
        } else if (getSettings().afterTranslate === 'send' && mode !== 'interpret') {
            // Interpret rebuilds the line, so it always waits in the input box for a look first.
            setState('idle');
            setTimeout(() => {
                const send = document.getElementById('send_but');
                if (send && textarea()?.value === result) send.click();
            }, 0);
        } else {
            setState('done');
        }
    } catch (e) {
        if (signal.aborted || e?.name === 'AbortError') {
            toast('info', t('t_cancelled'));
            setState(lastRun && !otherRoom() && textarea()?.value === lastRun.result ? 'done' : 'idle');
            return;
        }
        lastError = e instanceof TranslateError ? t(e.code, e.vars) : t('t_request_failed', { msg: String(e?.message || e).slice(0, 200) });
        if (!(e instanceof TranslateError)) console.error(LOG, e);
        setState('failed');
        toast('error', lastError);
    } finally {
        controller = null;
    }
}

function retry() {
    return translate({ source: lastFailedSource || textarea()?.value || '', ...lastFailedOpts });
}

/** Redo the last message, keeping a mode or strength picked just for it and the instruction box as it is now. */
function redo(mode) {
    if (!lastRun) return;
    const s = getSettings();
    let keep = mode ?? lastRun.pickedMode ?? (lastRun.how === 'once' ? lastRun.mode : undefined);
    // Same as the usual mode: not a one-off. After a switch away from Correct, picking Correct
    // must stay a one-off, or the same switch would happen again.
    if (keep === s.mode && !(lastRun.how === 'switched' && keep === 'correct')) keep = undefined;
    let strength = lastRun.pickedStrength ?? (lastRun.strengthHow === 'once' ? lastRun.strength : undefined);
    if (strength === s.correctStrength) strength = undefined;

    translate({ source: lastRun.source, mode: keep, instruction: lastRun.instruction, strength });
}

/** Opened again after sending: Redo and "Use original" would overwrite what is being typed now. */
function blockedByInput() {
    if (otherRoom()) return true; // the buttons are off there; this catches a stale tap
    if (!isPast(lastRun) || !(textarea()?.value ?? '').trim()) return false;
    toast('info', t('past_need_empty'));
    refreshPanel({ lastRun });
    return true;
}

const actions = {
    retranslate: () => {
        if (blockedByInput()) return;
        redo();
    },
    putSource: () => {
        if (!lastRun || blockedByInput()) return;
        writeInput(lastRun.source);
        closePanel();
        setState('idle');
    },
    retry: () => retry(),
    pickMode: (d) => {
        // Only picks. Nothing is sent until Redo, so a mode and an instruction can go out together.
        if (!lastRun || !['auto', 'translate', 'interpret', 'correct'].includes(d?.val)) return;
        const used = lastRun.how === 'auto' ? 'auto' : lastRun.mode;
        lastRun.pickedMode = d.val === used ? undefined : d.val;
        keepLast();
        refreshPanel({ lastRun });
    },
    pickStrength: (d) => {
        // Like the mode buttons: only picks, for this message; Redo uses it.
        if (!lastRun || !['minimal', 'normal', 'natural'].includes(d?.val)) return;
        const used = lastRun.mode === 'correct' ? (lastRun.strength || getSettings().correctStrength) : getSettings().correctStrength;
        lastRun.pickedStrength = d.val === used ? undefined : d.val;
        keepLast();
        refreshPanel({ lastRun });
    },
    setInstruction: (value) => {
        if (!lastRun) return;
        lastRun.instruction = String(value ?? '');
        lastRun.instructionFromText = false;
        keepLast();
    },
    pickStyle: (id) => {
        // Changes the setting itself (one style for all chats); Redo then uses it.
        const s = getSettings();
        s.stylePreset = s.stylePresets.some(p => p.id === id) ? id : '';
        saveSettings();
        notifySettingsChanged('panel');
        refreshPanel({ lastRun });
    },
    undo: () => {
        if (!lastRun || otherRoom()) return;
        writeInput(lastRun.source);
        lastRun = null;
        keepLast();
        closePanel();
        setState('idle');
    },
    viewsent: () => {
        // What was sent is kept in memory only (it holds the full persona and card).
        if (!lastSent) return toast('info', t(lastRun ? 't_no_sent_here' : 't_no_last'));
        textPopup(t('view_sent_title'), messagesForDisplay(lastSent));
    },
    makeSummary: (d) => makeSummary(d?.kind === 'persona' ? 'persona' : 'char'),
    loadSheet: (d) => loadSheet(d?.kind === 'persona' ? 'persona' : 'char'),
    openSummarySettings: () => {
        closePanel();
        openExtSettings('summary');
    },
    openPersonaNote: () => {
        closePanel();
        openExtSettings('personaNote');
    },
    openStyleSettings: () => {
        closePanel();
        openExtSettings('style');
    },
    addStarterStyles: () => {
        const n = addStarterStyles();
        if (n) {
            saveSettings();
            notifySettingsChanged('panel');
            toast('success', t('starter_styles_added', { n }));
        } else toast('info', t('starter_styles_none'));
        if (isPanelOpen()) refreshPanel();
    },
    hasSent: () => Boolean(lastSent),
    isSummaryBusy: (kind) => (kind ? summaryBusy === kind : Boolean(summaryBusy)),
    resetButton: () => resetFloatPosition(),
    openNotes: () => openPanel('notes', { lastRun, lastError }),
};

// A sheet this short is usually fine as it is; ask before summarizing it.
const SHORT_SHEET = 300;

/** Where the summary of the persona or the character in use is kept, and the sheet it comes from. */
function summaryTarget(kind) {
    const s = getSettings();
    if (kind === 'persona') {
        const key = currentPersonaAvatar();
        if (!key) return { error: 'pnote_unknown' };
        let name = 'User';
        try { name = SillyTavern.getContext().name1 || 'User'; } catch { /* ignore */ }
        const raw = getRawPersonaSheet();
        return { key, name, raw, sheet: getPersonaSheet(), store: s.personaSummaries, error: raw ? '' : 'psum_no_sheet' };
    }
    const char = getCurrentCharacter();
    if (!char?.avatar) return { error: 'summary_none_char' };
    const raw = buildCardText(char, true);
    return { key: char.avatar, name: char.name, raw, sheet: buildCardText(char), store: s.charSummaries, error: raw ? '' : 'summary_none_char' };
}

function afterSummarySaved() {
    saveSettings();
    refreshSummaryBox();
    refreshPersonaNoteBox(true);
    notifySettingsChanged('summary');
}

/** Make a short summary of the character card or of the persona sheet in use. */
async function makeSummary(kind = 'char') {
    if (summaryBusy) return;
    const { key, name, raw, sheet, store, error } = summaryTarget(kind);
    if (error) return toast('info', t(error));
    if (store[key]?.text?.trim()) {
        const ok = await confirmPopup(t('summary_overwrite'));
        if (!ok) return;
    } else if (sheet.length <= SHORT_SHEET) {
        const ok = await confirmPopup(t('summary_short', { n: sheet.length }));
        if (!ok) return;
    }
    summaryBusy = kind;
    refreshPanel();
    toast('info', t('summary_making'));
    try {
        // Sent with {{user}} and {{char}} as written, so the summary still fits after a persona change.
        const messages = buildSummaryMessages(name, raw, kind);
        lastSent = messages;
        const res = await requestCompletion(messages, undefined, 800);
        const cleaned = cleanResult(res);
        if (!cleaned) throw new TranslateError('t_bad_empty');
        const text = tidySummary(cleaned);
        if (!text) {
            toast('info', t('summary_nothing'));
            return;
        }
        // Saved for the character or persona it was made for, even if the chat or persona changed meanwhile.
        // The sheet fingerprint lets the notes screen say when the sheet was edited afterwards.
        store[key] = { text, updated: Date.now(), src: sheetPrint(raw) };
        afterSummarySaved();
        toast('success', t('summary_done'));
    } catch (e) {
        const msg = e instanceof TranslateError ? t(e.code, e.vars) : String(e?.message || e);
        toast('error', msg);
    } finally {
        summaryBusy = '';
        refreshPanel();
    }
}

/** Put the sheet itself into the summary box, to trim by hand. Macros stay as written. */
async function loadSheet(kind = 'char') {
    if (summaryBusy) return;
    const { key, raw, store, error } = summaryTarget(kind);
    if (error) return toast('info', t(error));
    if (store[key]?.text?.trim()) {
        const ok = await confirmPopup(t('sheet_load_overwrite'));
        if (!ok) return;
    }
    store[key] = { text: raw, updated: Date.now(), src: sheetPrint(raw) };
    afterSummarySaved();
    refreshPanel();
    toast('success', t('sheet_loaded'));
}

/**
 * A renamed character gets a new avatar file name. Move its summary and note along.
 * If the new name already has its own, nothing is overwritten (both are kept).
 */
function onCharacterRenamed(oldAvatar, newAvatar) {
    if (!oldAvatar || !newAvatar || oldAvatar === newAvatar) return;
    const s = getSettings();
    let moved = false, clash = false;
    for (const store of [s.charSummaries, s.charNotes]) {
        if (!store[oldAvatar]) continue;
        if (store[newAvatar]) { clash = true; continue; }
        store[newAvatar] = store[oldAvatar];
        delete store[oldAvatar];
        moved = true;
    }
    if (moved) saveSettings();
    if (clash) toast('warning', t('rename_clash'));
    refreshSummaryBox();
    if (isPanelOpen()) refreshPanel();
}

// ---------------- review notes ----------------

/**
 * A correction was sent: its 🔴 and 🟡 fixes go to the review notes, once.
 * Only fixes that are really in the sent message count (it may have been edited first),
 * so a redone or undone correction leaves nothing behind.
 */
function noteSentCorrection(id) {
    try {
        if (!lastRun || lastRun.mode !== 'correct' || lastRun.noted || otherRoom()) return;
        const msg = ctx().chat?.[Number(id)];
        if (!msg?.is_user || typeof msg.mes !== 'string') return;
        const list = notesFromRun(lastRun, msg.mes);
        if (!list.length) return;
        lastRun.noted = true;
        keepLast();
        addNotes(list).then(ok => { if (!ok) toast('warning', t('notes_save_failed')); });
    } catch (e) {
        console.warn(LOG, 'review notes', e);
    }
}

/** Keep what I wrote before the translation inside the sent message (shown under it, never sent to the AI). */
function keepOriginal(id) {
    try {
        if (!lastRun || otherRoom()) return;
        if (attachOriginal(id, lastRun)) {
            lastRun.attached = true;
            keepLast();
        }
    } catch (e) {
        console.warn(LOG, 'original', e);
    }
}

// ---------------- setup ----------------

function reloadStyleWithVersion() {
    try {
        const href = new URL('./style.css', import.meta.url);
        const base = href.href.split('?')[0];
        const existing = [...document.querySelectorAll('link[rel="stylesheet"]')].find(l => l.href.split('?')[0] === base);
        const link = existing || document.createElement('link');
        link.rel = 'stylesheet';
        link.href = `${base}?v=${VERSION}`;
        if (!existing) document.head.appendChild(link);
    } catch (e) {
        console.warn(LOG, 'style reload', e);
    }
}

function onChatChanged() {
    if (controller) {
        controller.abort();
    }
    // The last result stays (it is shown as another chat's result there).
    lastError = '';
    closePanel();
    setState('idle');
    ensureButton();
    refreshSummaryBox();
    refreshPersonaNoteBox();
}

function onUserInput(e) {
    if (!e.isTrusted) return; // our own writes
    if (state === 'done' || state === 'failed') {
        setState('idle');
        closePanel();
        return;
    }
    // The last result is open: its buttons depend on whether the input box is empty.
    if (isPanelOpen()) refreshPanel({ lastRun, lastError });
}

function init() {
    const c = ctx();
    if (!c?.eventSource || !c?.eventTypes) {
        console.error(LOG, 'getContext is missing events');
        return;
    }
    const s = getSettings();
    setLanguage(s.uiLanguage);
    reloadStyleWithVersion();
    lastRun = loadLast();
    loadPersonaModule().then(() => { refreshPersonaNoteBox(); if (isPanelOpen()) refreshPanel(); });
    const openQuickSettings = () => openPanel('settings', { lastRun, lastError });
    initButton({ tap: onButtonTap, hold: openQuickSettings });
    initWand(openQuickSettings);
    initPanel(actions);
    initExtSettings(actions);
    ensureButton();

    document.addEventListener('input', e => {
        if (e.target?.id === 'send_textarea') onUserInput(e);
    }, true);

    const ev = c.eventTypes;
    const on = (name, fn) => { if (name) c.eventSource.on(name, fn); };
    on(ev.CHAT_CHANGED, onChatChanged);
    on(ev.MESSAGE_SENT, (id) => {
        keepOriginal(id);
        noteSentCorrection(id);
        if (state === 'done') setState('idle');
        closePanel();
    });
    for (const name of [ev.PERSONA_CHANGED, ev.PERSONA_RENAMED, ev.PERSONA_DELETED]) {
        on(name, () => {
            refreshPersonaNoteBox();
            if (isPanelOpen()) refreshPanel();
        });
    }
    on(ev.CHARACTER_RENAMED, onCharacterRenamed);
    on(ev.APP_READY, () => {
        // Settings are fully loaded here, so it is safe to add the starter styles and save once.
        const seeded = seedStylesOnce();
        if (updateStarterTexts() || seeded) notifySettingsChanged('seed');
        ensureButton(); ensureWandItem(); renderExtSettings();
    });
    // Connection profiles can be added, renamed or removed while we run.
    for (const name of [ev.CONNECTION_PROFILE_CREATED, ev.CONNECTION_PROFILE_DELETED, ev.CONNECTION_PROFILE_UPDATED]) {
        on(name, () => {
            refreshProfileSelects();
            if (isPanelOpen()) refreshPanel();
        });
    }

    initOriginals();
    onSettingsChanged(src => {
        setLanguage(getSettings().uiLanguage);
        renderOriginals();
        ensureButton();
        ensureWandItem();
        renderButton();
        // The panel re-renders itself; re-rendering here would steal focus from its text box.
        if (src !== 'panel' && isPanelOpen()) refreshPanel({ lastRun, lastError });
    });
}

jQuery(() => {
    try {
        init();
    } catch (e) {
        console.error(LOG, 'failed to start', e);
    }
});
