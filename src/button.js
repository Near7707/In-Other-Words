import { t } from './i18n.js';
import { getSettings, saveSettings } from './settings.js';
import { visibleArea, inputTopFixed, inputBottomFixed, rectToFixed, hasOpenChat } from './util.js';

// Quotation-mark icon (filled marks read better at small sizes).
const ICON_QUOTE = '<svg viewBox="4 5 16 14" fill="currentColor" aria-hidden="true"><path d="M10 7.5C7.2 8.3 5.5 10.6 5.5 13.6V17h4.6v-4.6H7.9c.1-1.6 1-2.7 2.6-3.2L10 7.5zm8.5 0c-2.8.8-4.5 3.1-4.5 6.1V17h4.6v-4.6h-2.2c.1-1.6 1-2.7 2.6-3.2l-.5-1.7z"></path></svg>';
const ICON_STOP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg>';
const ICON_ALERT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v6M12 16.5v.5"></path></svg>';

const FLOAT_SIZE = 44;
const EDGE = 6;
const POS_FORMAT = 2;

/**
 * Which saved spot to use. Decided by the device's screen, not the window height, so an iPad keyboard
 * does not flip it while typing. Phone-sized screens and narrow windows are 'narrow'.
 */
function screenKind() {
    const shortSide = Math.min(window.screen?.width || 0, window.screen?.height || 0);
    return window.innerWidth >= 600 && shortSide >= 600 ? 'wide' : 'narrow';
}

let handlers = { tap: () => {}, hold: () => {} };
let formObserver = null;
let listening = false;
let dropCurrent = null;
let windowDropBound = false;

export function initButton(h) {
    handlers = h;
}

function floatMode() {
    return getSettings().buttonPlace !== 'bar';
}

/** Create the button in the right place, or remove it when hidden. */
export function ensureButton(state) {
    const s = getSettings();
    let btn = document.getElementById('iow_button');
    // Hidden when turned off, and on the start screen where no chat is open.
    if (!s.showButton || !hasOpenChat()) {
        btn?.remove();
        stopFloatListeners();
        return null;
    }
    const wantFloat = floatMode();
    if (btn && btn.classList.contains('iow-float') !== wantFloat) {
        btn.remove();
        btn = null;
    }
    if (!btn) {
        btn = document.createElement('div');
        btn.id = 'iow_button';
        btn.setAttribute('role', 'button');
        btn.tabIndex = 0;
        if (wantFloat) {
            btn.className = 'iow-float';
            document.body.appendChild(btn);
        } else {
            btn.className = 'iow-bar interactable';
            const left = document.getElementById('leftSendForm');
            const right = document.getElementById('rightSendForm');
            if (left) left.appendChild(btn);
            else if (right) right.prepend(btn);
            else return null;
        }
        bind(btn);
    }
    renderButton(state);
    if (wantFloat) {
        startFloatListeners();
        placeFloat();
    } else {
        stopFloatListeners();
    }
    return btn;
}

export function renderButton(state) {
    const btn = document.getElementById('iow_button');
    if (!btn) return;
    btn.dataset.state = state;
    const icon = state === 'busy' ? ICON_STOP : state === 'failed' ? ICON_ALERT : ICON_QUOTE;
    const mode = getSettings().mode;
    const mark = mode === 'translate' ? t('mark_translate') : mode === 'interpret' ? t('mark_interpret') : mode === 'correct' ? '✎' : '';
    btn.innerHTML = `${icon}<span class="iow-dot"></span>${mark ? `<span class="iow-mark">${mark}</span>` : ''}`;
    const label = state === 'busy' ? t('btn_cancel') : state === 'done' ? t('btn_done') : state === 'failed' ? t('btn_failed') : t('btn_translate');
    const hint = floatMode() ? t('btn_float_hint') : t('btn_hold_hint');
    const modeText = t({ auto: 'mode_auto', translate: 'mode_translate', interpret: 'mode_interpret', correct: 'mode_correct' }[mode] || 'mode_auto');
    btn.title = `${label} (${modeText}) · ${hint}`;
    btn.setAttribute('aria-label', label);
}

// ---------- floating position ----------

/**
 * Saved position is the button centre as a share of the whole visible screen (not of the area above the input),
 * so other extensions adding rows above the input box do not move it. When drawing, it only steps aside
 * if it would actually cover the input area. All numbers are fixed-position style numbers, so it also
 * works on iPhone with the keyboard up (the page is scrolled then).
 */
export function placeFloat() {
    const btn = document.getElementById('iow_button');
    if (!btn || !btn.classList.contains('iow-float') || btn.classList.contains('iow-away')) return;
    const area = visibleArea();
    const bottom = Math.min(area.top + area.height, inputTopFixed() ?? Infinity);
    const saved = getSettings().floatPos;
    const pos = saved?.v === POS_FORMAT ? saved[screenKind()] : null;
    const inputBottom = inputBottomFixed();
    // 0.3.3: a bar spot was kept from the top edge of the input area (moves when other rows appear there).
    // Turn it once into a distance from the bottom edge.
    if (pos && Number.isFinite(pos.bar) && !Number.isFinite(pos.barB) && inputBottom != null) {
        const inputTop = inputTopFixed();
        if (inputTop != null) {
            pos.barB = Math.max(0, inputBottom - inputTop - pos.bar);
            delete pos.bar;
            saveSettings();
        }
    }
    // Dropped onto the input bar by the user: stay on it (it moves with the keyboard), only kept on screen.
    const onBar = pos && Number.isFinite(pos.barB) && Number.isFinite(pos.x) && inputBottom != null;
    let cx;
    let cy;
    if (onBar) {
        cx = area.left + pos.x * area.width;
        cy = inputBottom - pos.barB;
    } else if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) {
        cx = area.left + pos.x * area.width;
        cy = area.top + pos.y * area.height;
    } else {
        cx = area.left + area.width - EDGE - FLOAT_SIZE / 2 - 8;
        cy = bottom - FLOAT_SIZE / 2 - 12;
    }
    let left = cx - FLOAT_SIZE / 2;
    let top = cy - FLOAT_SIZE / 2;
    left = Math.max(area.left + EDGE, Math.min(left, area.left + area.width - FLOAT_SIZE - EDGE));
    const lowest = onBar ? area.top + area.height : bottom;
    top = Math.max(area.top + EDGE, Math.min(top, lowest - FLOAT_SIZE - EDGE));
    btn.style.setProperty('left', `${Math.round(left)}px`, 'important');
    btn.style.setProperty('top', `${Math.round(top)}px`, 'important');
}

/** Back to the first spot, for this kind of screen only. */
export function resetFloatPosition() {
    const s = getSettings();
    if (s.floatPos?.v === POS_FORMAT) s.floatPos[screenKind()] = null;
    else s.floatPos = null;
    saveSettings();
    placeFloat();
}

/**
 * True while the user types in some other text box (editing a message, another extension's window...).
 * The button only works on the main input, and on iPhone it would chase the scrolling page over the text.
 */
function typingElsewhere() {
    const el = document.activeElement;
    if (!el || el === document.body) return false;
    if (el.id === 'send_textarea' || el.closest?.('#iow_panel')) return false;
    if (el.isContentEditable || el.tagName === 'TEXTAREA') return true;
    if (el.tagName !== 'INPUT') return false;
    return !/^(checkbox|radio|range|button|submit|reset|color|file|image|hidden)$/i.test(el.type || 'text');
}

function updateAway() {
    const btn = document.getElementById('iow_button');
    if (!btn || !btn.classList.contains('iow-float')) return;
    const away = typingElsewhere();
    btn.classList.toggle('iow-away', away);
    if (!away) placeFloat();
}

// focusout fires before the next box gets focus, so look again a moment later.
const onFocusOut = () => setTimeout(updateAway, 0);

function startFloatListeners() {
    if (listening) return;
    listening = true;
    document.addEventListener('focusin', updateAway);
    document.addEventListener('focusout', onFocusOut);
    updateAway();
    window.addEventListener('resize', placeFloat);
    window.visualViewport?.addEventListener('resize', placeFloat);
    window.visualViewport?.addEventListener('scroll', placeFloat);
    const form = document.getElementById('form_sheld');
    if (form && 'ResizeObserver' in window) {
        formObserver = new ResizeObserver(() => placeFloat());
        formObserver.observe(form, { box: 'border-box' });
    }
}

function stopFloatListeners() {
    if (!listening) return;
    listening = false;
    document.removeEventListener('focusin', updateAway);
    document.removeEventListener('focusout', onFocusOut);
    window.removeEventListener('resize', placeFloat);
    window.visualViewport?.removeEventListener('resize', placeFloat);
    window.visualViewport?.removeEventListener('scroll', placeFloat);
    formObserver?.disconnect();
    formObserver = null;
}

// ---------- tap / hold / drag ----------

function bind(btn) {
    let holdTimer = null;
    let held = false;
    let drag = null; // { id, startX, startY, offX, offY, moved }
    let suppressClick = false;

    const clearHold = () => { clearTimeout(holdTimer); holdTimer = null; };
    const endDrag = (save) => {
        if (!drag) return;
        const wasMoved = drag.moved;
        try { btn.releasePointerCapture?.(drag.id); } catch { /* already released */ }
        drag = null;
        btn.classList.remove('iow-dragging');
        if (wasMoved) {
            suppressClick = true;
            setTimeout(() => { suppressClick = false; }, 350);
            if (save) {
                const area = visibleArea();
                const left = parseFloat(btn.style.left) || 0;
                const top = parseFloat(btn.style.top) || 0;
                const s = getSettings();
                if (s.floatPos?.v !== POS_FORMAT) s.floatPos = { v: POS_FORMAT, narrow: null, wide: null };
                const spot = {
                    x: (left - area.left + FLOAT_SIZE / 2) / area.width,
                    y: (top - area.top + FLOAT_SIZE / 2) / area.height,
                };
                // Centre dropped inside the input area: remember it as a spot on the bar.
                const inputTop = inputTopFixed();
                const inputBottom = inputBottomFixed();
                const cy = top + FLOAT_SIZE / 2;
                if (inputTop != null && inputBottom != null && cy > inputTop) spot.barB = Math.max(0, inputBottom - cy);
                s.floatPos[screenKind()] = spot;
                saveSettings();
            }
            placeFloat();
        }
    };

    btn.addEventListener('pointerdown', e => {
        if (e.button !== undefined && e.button !== 0) return;
        held = false;
        clearHold();
        holdTimer = setTimeout(() => {
            if (drag?.moved) return;
            held = true;
            handlers.hold();
        }, 550);
        if (btn.classList.contains('iow-float')) {
            const r = btn.getBoundingClientRect();
            const d = rectToFixed();
            drag = { id: e.pointerId, startX: e.clientX, startY: e.clientY, offX: e.clientX - r.left - d.x, offY: e.clientY - r.top - d.y, moved: false };
            try { btn.setPointerCapture?.(e.pointerId); } catch { /* not supported */ }
        }
    });
    btn.addEventListener('pointermove', e => {
        if (!drag || e.pointerId !== drag.id) return;
        if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 8) return;
        if (!drag.moved) {
            drag.moved = true;
            clearHold();
            btn.classList.add('iow-dragging');
        }
        e.preventDefault();
        const area = visibleArea();
        const left = Math.max(area.left + EDGE, Math.min(e.clientX - drag.offX, area.left + area.width - FLOAT_SIZE - EDGE));
        const top = Math.max(area.top + EDGE, Math.min(e.clientY - drag.offY, area.top + area.height - FLOAT_SIZE - EDGE));
        btn.style.setProperty('left', `${Math.round(left)}px`, 'important');
        btn.style.setProperty('top', `${Math.round(top)}px`, 'important');
    });
    btn.addEventListener('pointerup', () => { clearHold(); endDrag(true); });
    btn.addEventListener('pointercancel', () => { clearHold(); endDrag(true); });
    btn.addEventListener('lostpointercapture', () => { clearHold(); endDrag(true); });
    btn.addEventListener('pointerleave', () => { if (!drag) clearHold(); });
    // Never stay stuck mid-drag if the release is missed.
    dropCurrent = () => { clearHold(); endDrag(true); };
    if (!windowDropBound) {
        windowDropBound = true;
        window.addEventListener('blur', () => dropCurrent?.());
        window.addEventListener('pagehide', () => dropCurrent?.());
        document.addEventListener('visibilitychange', () => { if (document.hidden) dropCurrent?.(); });
    }

    btn.addEventListener('contextmenu', e => {
        e.preventDefault();
        if (!held) handlers.hold();
    });
    btn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        if (suppressClick) return;
        if (held) { held = false; return; }
        handlers.tap();
    });
    btn.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handlers.tap();
        }
    });
}
