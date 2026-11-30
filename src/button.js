import { t } from './i18n.js';
import { getSettings, saveSettings } from './settings.js';
import { visibleArea, rectToFixed, hasOpenChat } from './util.js';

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
 * 0.3.8 (the Tavvy way): every number comes from one place, the input box's on-screen rect, so nothing
 * mixes in iPhone's visualViewport values (they change at other moments while you type, and the button shook).
 * A spot is kept one of two ways, by where it was dropped:
 * - upper half of the screen: `top`, px from the top of the screen — stays put when the keyboard opens;
 * - lower half: `above`, px above the input box — rises with the box (keyboard, a longer message);
 * - on the input box itself: `barTop`, px below the box's top edge (like Tavvy's bed) — sits on the bar and
 *   rises with it, also when the message gets longer. (0.3.9 kept `inBar` from the bottom edge; moved over once.)
 * The input box is #send_form, so rows other extensions add above it (inside #form_sheld) do not move it.
 * Older spots (share of the visible screen, `y`/`barB`) are turned into this once, on the screen they belong to.
 */
function inputRect() {
    const el = document.getElementById('send_form') || document.getElementById('form_sheld');
    const r = el?.getBoundingClientRect();
    return r && r.height ? r : null;
}

/** Floor for the button: the input box's top, or the bottom of the window. Rect numbers. */
function floorY(r = inputRect()) {
    return r ? r.top : window.innerHeight;
}

function isNewSpot(q) {
    return q && Number.isFinite(q.x) && (Number.isFinite(q.top) || Number.isFinite(q.above) || Number.isFinite(q.barTop));
}

/** Turn a centre point (rect numbers) into a spot to keep. */
function spotFor(cx, cy) {
    const input = inputRect();
    const floor = floorY(input);
    const x = Math.min(1, Math.max(0, cx / Math.max(1, window.innerWidth)));
    // Centre dropped on the input box: keep it on the bar.
    if (input && cy > input.top) return { x, barTop: Math.max(0, Math.round(cy - input.top)) };
    return cy > floor / 2
        ? { x, above: Math.max(0, Math.round(floor - cy)) }
        : { x, top: Math.round(cy) };
}

/** An older spot of this screen (0.3.7 and before) → the new kind, measured now. */
function upgradeSpot(q) {
    if (!q || !Number.isFinite(q.x) || isNewSpot(q)) return q;
    const d = rectToFixed();
    const area = visibleArea(); // the old spot was kept against it; only read here, once
    const cx = area.left + q.x * area.width - d.x;
    let cy;
    if (Number.isFinite(q.barB)) {
        const form = document.getElementById('form_sheld')?.getBoundingClientRect();
        if (!form || !form.height) return q;
        cy = form.bottom - q.barB;
    } else if (Number.isFinite(q.bar)) {
        const form = document.getElementById('form_sheld')?.getBoundingClientRect();
        if (!form || !form.height) return q;
        cy = form.top + q.bar;
    } else if (Number.isFinite(q.y)) {
        cy = area.top + q.y * area.height - d.y;
    } else {
        return null;
    }
    return spotFor(cx, cy);
}

let placeFrame = 0;
/** Many events can come in one moment (keyboard, scrolling, resizing): draw once per frame. */
function schedulePlace() {
    if (placeFrame) return;
    placeFrame = requestAnimationFrame(() => {
        placeFrame = 0;
        placeFloat();
    });
}

export function placeFloat() {
    const btn = document.getElementById('iow_button');
    if (!btn || !btn.classList.contains('iow-float') || btn.classList.contains('iow-away')) return;
    const s = getSettings();
    const kind = screenKind();
    let pos = s.floatPos?.v === POS_FORMAT ? s.floatPos[kind] : null;
    // 0.3.9 bar spot (from the bottom edge) → from the top edge, like Tavvy.
    if (pos && Number.isFinite(pos.inBar) && !Number.isFinite(pos.barTop)) {
        const r = inputRect();
        if (r) {
            pos = { x: pos.x, barTop: Math.max(0, Math.round(r.height - pos.inBar)) };
            s.floatPos[kind] = pos;
            saveSettings();
        }
    }
    if (pos && !isNewSpot(pos)) {
        const up = upgradeSpot(pos);
        if (up !== pos) {
            s.floatPos[kind] = up;
            pos = up;
            saveSettings();
        }
    }
    const input = inputRect();
    const floor = floorY(input);
    const W = window.innerWidth;
    let cx;
    let cy;
    if (isNewSpot(pos)) {
        cx = pos.x * W;
        if (Number.isFinite(pos.barTop) && input) cy = input.top + pos.barTop;
        else if (Number.isFinite(pos.above)) cy = floor - pos.above;
        else cy = Number.isFinite(pos.top) ? pos.top : floor - FLOAT_SIZE / 2 - 12;
    } else {
        cx = (input ? Math.min(input.right, W) : W) - EDGE - FLOAT_SIZE / 2 - 8;
        cy = floor - FLOAT_SIZE / 2 - 12;
    }
    let left = cx - FLOAT_SIZE / 2;
    let top = cy - FLOAT_SIZE / 2;
    left = Math.max(EDGE, Math.min(left, W - FLOAT_SIZE - EDGE));
    // Not on the input box unless it was put on the bar; never above the top of the screen.
    const lowest = Number.isFinite(pos?.barTop) && input ? input.bottom - FLOAT_SIZE : floor - FLOAT_SIZE - EDGE;
    top = Math.max(EDGE, Math.min(top, lowest));
    const d = rectToFixed();
    btn.style.setProperty('left', `${Math.round(left + d.x)}px`, 'important');
    btn.style.setProperty('top', `${Math.round(top + d.y)}px`, 'important');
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
    window.addEventListener('resize', schedulePlace);
    window.addEventListener('scroll', schedulePlace, { passive: true });
    window.visualViewport?.addEventListener('resize', schedulePlace);
    window.visualViewport?.addEventListener('scroll', schedulePlace);
    if ('ResizeObserver' in window) {
        formObserver = new ResizeObserver(schedulePlace);
        for (const id of ['form_sheld', 'send_form']) {
            const el = document.getElementById(id);
            if (el) formObserver.observe(el, { box: 'border-box' });
        }
    }
}

function stopFloatListeners() {
    if (!listening) return;
    listening = false;
    document.removeEventListener('focusin', updateAway);
    document.removeEventListener('focusout', onFocusOut);
    window.removeEventListener('resize', schedulePlace);
    window.removeEventListener('scroll', schedulePlace);
    window.visualViewport?.removeEventListener('resize', schedulePlace);
    window.visualViewport?.removeEventListener('scroll', schedulePlace);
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
                const r = btn.getBoundingClientRect();
                const s = getSettings();
                if (s.floatPos?.v !== POS_FORMAT) s.floatPos = { v: POS_FORMAT, narrow: null, wide: null };
                const spot = spotFor(r.left + r.width / 2, r.top + r.height / 2);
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
            drag = { id: e.pointerId, startX: e.clientX, startY: e.clientY, offX: e.clientX - r.left, offY: e.clientY - r.top, moved: false };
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
        const d = rectToFixed();
        const left = Math.max(EDGE, Math.min(e.clientX - drag.offX, window.innerWidth - FLOAT_SIZE - EDGE));
        const input = inputRect();
        const lowest = input ? input.bottom - FLOAT_SIZE : window.innerHeight - FLOAT_SIZE - EDGE;
        const top = Math.max(EDGE, Math.min(e.clientY - drag.offY, lowest));
        btn.style.setProperty('left', `${Math.round(left + d.x)}px`, 'important');
        btn.style.setProperty('top', `${Math.round(top + d.y)}px`, 'important');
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
