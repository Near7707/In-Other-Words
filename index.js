import { t, setLanguage } from './src/i18n.js';
import { getSettings, saveSettings, onSettingsChanged, targetLanguageName, VERSION } from './src/settings.js';
import { gatherReferences, getCurrentCharacter, buildCardText } from './src/refs.js';
import { buildMessages, buildSummaryMessages, messagesForDisplay } from './src/prompt.js';
import { precheck, requestCompletion, cleanResult, validateResult, TranslateError } from './src/translate.js';
import { initPanel, openPanel, closePanel, refreshPanel, isPanelOpen } from './src/panel.js';
import { initExtSettings, renderExtSettings, refreshSummaryBox, refreshProfileSelects } from './src/extsettings.js';
import { toast, confirmPopup, textPopup } from './src/util.js';

const LOG = '[In Other Words]';
const ICON_GLOBE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"></path></svg>';
const ICON_STOP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg>';
const ICON_ALERT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v6M12 16.5v.5"></path></svg>';

/** @type {'idle'|'busy'|'done'|'failed'} */
let state = 'idle';
let controller = null;
let lastRun = null; // { source, result, refs, tokens, chatId }
let lastSent = null; // messages
let lastError = '';
let lastFailedSource = '';
let warnedDouble = false;
let summaryBusy = false;

function ctx() {
    return SillyTavern.getContext();
}

function currentChatId() {
    try {
        return ctx().getCurrentChatId?.() ?? ctx().chatId ?? null;
    } catch {
        return null;
    }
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
    let btn = document.getElementById('iow_button');
    const s = getSettings();
    if (!s.showButton) {
        btn?.remove();
        return null;
    }
    if (btn) return btn;
    const right = document.getElementById('rightSendForm');
    if (!right) return null;
    btn = document.createElement('div');
    btn.id = 'iow_button';
    btn.className = 'iow-send-btn interactable';
    btn.setAttribute('role', 'button');
    btn.tabIndex = 0;
    const send = document.getElementById('send_but');
    if (send && send.parentElement === right) right.insertBefore(btn, send);
    else right.appendChild(btn);
    bindButton(btn);
    renderButton();
    return btn;
}

function renderButton() {
    const btn = document.getElementById('iow_button');
    if (!btn) return;
    btn.dataset.state = state;
    const icon = state === 'busy' ? ICON_STOP : state === 'failed' ? ICON_ALERT : ICON_GLOBE;
    btn.innerHTML = `${icon}<span class="iow-dot"></span>`;
    const label = state === 'busy' ? t('btn_cancel') : state === 'done' ? t('btn_done') : state === 'failed' ? t('btn_failed') : t('btn_translate');
    btn.title = `${label} · ${t('btn_hold_hint')}`;
    btn.setAttribute('aria-label', label);
}

function setState(next) {
    state = next;
    renderButton();
}

function bindButton(btn) {
    let pressTimer = null;
    let longPressed = false;
    const clear = () => { clearTimeout(pressTimer); pressTimer = null; };
    btn.addEventListener('pointerdown', () => {
        longPressed = false;
        clear();
        pressTimer = setTimeout(() => {
            longPressed = true;
            openPanel('settings', { lastRun, lastError });
        }, 550);
    });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(ev, clear);
    btn.addEventListener('contextmenu', e => {
        e.preventDefault();
        openPanel('settings', { lastRun, lastError });
    });
    btn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        if (longPressed) { longPressed = false; return; }
        onButtonTap();
    });
    btn.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onButtonTap();
        }
    });
}

function onButtonTap() {
    if (state === 'busy') return cancel();
    if (state === 'done') {
        if (isPanelOpen()) return closePanel();
        return openPanel('refs', { lastRun, lastError });
    }
    if (state === 'failed') return translate({ source: lastFailedSource || textarea()?.value || '' });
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
 * @param {{ source?: string }} [opts] source: translate this instead of the input box (retranslate/retry)
 */
async function translate(opts = {}) {
    if (state === 'busy') return;
    const ta = textarea();
    if (!ta) return;
    const startValue = ta.value;
    const source = opts.source ?? startValue;
    const why = precheck(source);
    if (why) {
        toast('info', t(why, { lang: targetLanguageName() }));
        return;
    }
    warnDoubleTranslate();

    const chatId = currentChatId();
    controller = new AbortController();
    const signal = controller.signal;
    closePanel();
    setState('busy');
    lastFailedSource = source;

    try {
        const refs = await gatherReferences(source);
        const messages = buildMessages(source, refs);
        lastSent = messages;
        const raw = await requestCompletion(messages, signal);
        if (signal.aborted) throw new DOMException('aborted', 'AbortError');
        const result = cleanResult(raw);
        const names = [ctx().name2, refs.character?.name].filter(Boolean);
        const bad = validateResult(source, result, names);
        if (bad) throw new TranslateError(bad);

        if (currentChatId() !== chatId) {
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
        lastRun = { source, result, refs, tokens, chatId };
        lastError = '';
        if (getSettings().afterTranslate === 'send') {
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
            setState(lastRun && textarea()?.value === lastRun.result ? 'done' : 'idle');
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

const actions = {
    retranslate: () => translate({ source: lastRun?.source }),
    retry: () => translate({ source: lastFailedSource || textarea()?.value || '' }),
    undo: () => {
        if (!lastRun) return;
        writeInput(lastRun.source);
        lastRun = null;
        closePanel();
        setState('idle');
    },
    viewsent: () => {
        if (!lastSent) return toast('info', t('t_no_last'));
        textPopup(t('view_sent_title'), messagesForDisplay(lastSent));
    },
    makeSummary: () => makeSummary(),
};

async function makeSummary() {
    if (summaryBusy) return;
    const char = getCurrentCharacter();
    if (!char) return toast('info', t('summary_none_char'));
    const s = getSettings();
    const avatar = char.avatar;
    if (s.charSummaries[avatar]?.text?.trim()) {
        const ok = await confirmPopup(t('summary_overwrite'));
        if (!ok) return;
    }
    const card = buildCardText(char);
    if (!card) return toast('info', t('summary_none_char'));
    summaryBusy = true;
    toast('info', t('summary_making'));
    try {
        const messages = buildSummaryMessages(char.name, card);
        lastSent = messages;
        const raw = await requestCompletion(messages, undefined, 800);
        const text = cleanResult(raw);
        if (!text) throw new TranslateError('t_bad_empty');
        // Saved for the character it was made for, even if the chat changed meanwhile.
        s.charSummaries[avatar] = { text, updated: Date.now() };
        saveSettings();
        refreshSummaryBox();
        toast('success', t('summary_done'));
    } catch (e) {
        const msg = e instanceof TranslateError ? t(e.code, e.vars) : String(e?.message || e);
        toast('error', msg);
    } finally {
        summaryBusy = false;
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
    lastRun = null;
    lastError = '';
    closePanel();
    setState('idle');
    ensureButton();
    refreshSummaryBox();
}

function onUserInput(e) {
    if (!e.isTrusted) return; // our own writes
    if (state === 'done' || state === 'failed') {
        setState('idle');
        closePanel();
    }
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
    on(ev.APP_READY, () => { ensureButton(); renderExtSettings(); });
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
