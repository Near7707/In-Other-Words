import { t, setLanguage } from './src/i18n.js';
import { getSettings, saveSettings, onSettingsChanged, notifySettingsChanged, targetLanguageName, instructionMark, VERSION } from './src/settings.js';
import { gatherReferences, getCurrentCharacter, buildCardText, getPersonaSheet } from './src/refs.js';
import { buildMessages, buildSummaryMessages, messagesForDisplay } from './src/prompt.js';
import { precheck, requestCompletion, cleanResult, matchEllipses, validateResult, splitInstruction, TranslateError } from './src/translate.js';
import { initPanel, openPanel, closePanel, refreshPanel, isPanelOpen, isPast } from './src/panel.js';
import { initExtSettings, renderExtSettings, refreshSummaryBox, refreshPersonaNoteBox, refreshProfileSelects, openExtSettings } from './src/extsettings.js';
import { toast, confirmPopup, textPopup, uid } from './src/util.js';
import { currentRoom, currentRoomKey, loadPersonaModule, slimRefs, saveLast, loadLast, currentPersonaAvatar } from './src/store.js';
import { initWand, ensureWandItem } from './src/wand.js';
import { initButton, ensureButton as ensureButtonIn, renderButton as renderButtonIn, resetFloatPosition } from './src/button.js';

const LOG = '[In Other Words]';

/** @type {'idle'|'busy'|'done'|'failed'} */
let state = 'idle';
let controller = null;
// { id, time, source, body, result, refs (slim), tokens, room, roomName, mode, how, instruction, usedInstruction,
//   pickedMode, instructionFromText, styleId, styleName } — also kept on this device (store.js)
let lastRun = null;
let lastSent = null; // messages
let lastError = '';
let lastFailedSource = '';
let lastFailedOpts = {}; // { mode, instruction } of the run that failed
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

/**
 * @param {{ source?: string, mode?: 'auto'|'translate'|'interpret', instruction?: string }} [opts]
 *   source: translate this instead of the input box (redo/retry). It may still hold "::" instructions.
 *   mode: use this mode just this once ('auto' = work it out).
 *   instruction: one-time instruction to use instead of the ones written in the text.
 */
async function translate(opts = {}) {
    if (state === 'busy') return;
    const ta = textarea();
    if (!ta) return;
    const s = getSettings();
    const startValue = ta.value;
    const source = opts.source ?? startValue;
    const { body, instruction: written } = splitInstruction(source, instructionMark(s));
    const instruction = String(opts.instruction ?? written).trim();
    const why = precheck(body);
    if (why) {
        toast('info', t(why, { lang: targetLanguageName() }));
        return;
    }
    // Which mode, and how it was chosen (shown in the confirm panel).
    const asked = opts.mode ?? s.mode;
    const mode = asked === 'auto' ? s.autoMode : asked;
    const how = asked === 'auto' ? 'auto' : opts.mode ? 'once' : 'fixed';
    warnDoubleTranslate();

    const room = currentRoom();
    controller = new AbortController();
    const signal = controller.signal;
    closePanel();
    setState('busy');
    lastFailedSource = source;
    lastFailedOpts = { mode: opts.mode, instruction: opts.instruction };

    try {
        const refs = await gatherReferences(body);
        const messages = buildMessages(body, refs, { mode, instruction });
        lastSent = messages;
        const raw = await requestCompletion(messages, signal);
        if (signal.aborted) throw new DOMException('aborted', 'AbortError');
        const result = matchEllipses(body, cleanResult(raw));
        const names = [ctx().name2, refs.character?.name].filter(Boolean);
        const bad = validateResult(body, result, names);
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
            styleId: refs.style?.id ?? '', styleName: refs.style?.name ?? '',
        };
        keepLast();
        lastError = '';
        // Interpret rebuilds the line, so it always waits in the input box for a look first.
        if (getSettings().afterTranslate === 'send' && mode !== 'interpret') {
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

/** Redo the last message, keeping a mode picked just for it and the instruction box as it is now. */
function redo(mode) {
    if (!lastRun) return;
    let keep = mode ?? lastRun.pickedMode ?? (lastRun.how === 'once' ? lastRun.mode : undefined);
    if (keep === getSettings().mode) keep = undefined; // same as the usual mode: not a one-off

    translate({ source: lastRun.source, mode: keep, instruction: lastRun.instruction });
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
        if (!lastRun || !['auto', 'translate', 'interpret'].includes(d?.val)) return;
        const used = lastRun.how === 'auto' ? 'auto' : lastRun.mode;
        lastRun.pickedMode = d.val === used ? undefined : d.val;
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
    hasSent: () => Boolean(lastSent),
    isSummaryBusy: (kind) => (kind ? summaryBusy === kind : Boolean(summaryBusy)),
    resetButton: () => resetFloatPosition(),
};

/** Make a short summary of the character card or of the persona sheet in use. */
async function makeSummary(kind = 'char') {
    if (summaryBusy) return;
    const s = getSettings();
    let key, name, sheet, store, noneMsg;
    if (kind === 'persona') {
        key = currentPersonaAvatar();
        noneMsg = 'pnote_unknown';
        if (!key) return toast('info', t(noneMsg));
        try { name = SillyTavern.getContext().name1 || 'User'; } catch { name = 'User'; }
        sheet = getPersonaSheet();
        noneMsg = 'psum_no_sheet';
        store = s.personaSummaries;
    } else {
        const char = getCurrentCharacter();
        noneMsg = 'summary_none_char';
        if (!char) return toast('info', t(noneMsg));
        key = char.avatar;
        name = char.name;
        sheet = buildCardText(char);
        store = s.charSummaries;
    }
    if (!sheet) return toast('info', t(noneMsg));
    if (store[key]?.text?.trim()) {
        const ok = await confirmPopup(t('summary_overwrite'));
        if (!ok) return;
    }
    summaryBusy = kind;
    refreshPanel();
    toast('info', t('summary_making'));
    try {
        const messages = buildSummaryMessages(name, sheet, kind);
        lastSent = messages;
        const raw = await requestCompletion(messages, undefined, 800);
        const text = cleanResult(raw);
        if (!text) throw new TranslateError('t_bad_empty');
        // Saved for the character or persona it was made for, even if the chat or persona changed meanwhile.
        store[key] = { text, updated: Date.now() };
        saveSettings();
        refreshSummaryBox();
        refreshPersonaNoteBox(true);
        toast('success', t('summary_done'));
    } catch (e) {
        const msg = e instanceof TranslateError ? t(e.code, e.vars) : String(e?.message || e);
        toast('error', msg);
    } finally {
        summaryBusy = '';
        refreshPanel();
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
    on(ev.MESSAGE_SENT, () => {
        if (state === 'done') setState('idle');
        closePanel();
    });
    for (const name of [ev.PERSONA_CHANGED, ev.PERSONA_RENAMED, ev.PERSONA_DELETED]) {
        on(name, () => {
            refreshPersonaNoteBox();
            if (isPanelOpen()) refreshPanel();
        });
    }
    on(ev.APP_READY, () => { ensureButton(); ensureWandItem(); renderExtSettings(); });
    // Connection profiles can be added, renamed or removed while we run.
    for (const name of [ev.CONNECTION_PROFILE_CREATED, ev.CONNECTION_PROFILE_DELETED, ev.CONNECTION_PROFILE_UPDATED]) {
        on(name, () => {
            refreshProfileSelects();
            if (isPanelOpen()) refreshPanel();
        });
    }

    onSettingsChanged(src => {
        setLanguage(getSettings().uiLanguage);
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
