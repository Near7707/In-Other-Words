import { t } from './i18n.js';

export function esc(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function toast(kind, message) {
    try {
        const fn = globalThis.toastr?.[kind] || globalThis.toastr?.info;
        if (fn) fn(message, 'In Other Words');
        else console.log('[In Other Words]', message);
    } catch {
        console.log('[In Other Words]', message);
    }
}

export async function confirmPopup(text) {
    const ctx = SillyTavern.getContext();
    try {
        if (ctx.callGenericPopup && ctx.POPUP_TYPE) {
            const res = await ctx.callGenericPopup(esc(text), ctx.POPUP_TYPE.CONFIRM);
            return res === (ctx.POPUP_RESULT?.AFFIRMATIVE ?? 1);
        }
    } catch (e) {
        console.warn('[In Other Words] popup', e);
    }
    return window.confirm(text);
}

let popupText = '';
let copyBound = false;

function selectPre(pre) {
    try {
        const range = document.createRange();
        range.selectNodeContents(pre);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
    } catch { /* ignore */ }
}

/** Copy text. Works on plain http pages too, where the clipboard API is blocked. */
async function copyText(text, holder) {
    try {
        if (window.isSecureContext && navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            return true;
        }
    } catch { /* try the old way */ }
    try {
        // Inside the popup: a modal dialog blocks focus on anything outside it.
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;';
        (holder || document.body).appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, text.length);
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
    } catch {
        return false;
    }
}

function bindCopy() {
    if (copyBound) return;
    copyBound = true;
    document.addEventListener('click', async e => {
        const btn = e.target?.closest?.('.iow-copy-btn');
        if (!btn) return;
        e.preventDefault();
        const box = btn.closest('dialog, .popup') || btn.closest('.iow-popup');
        const ok = await copyText(popupText, box);
        if (ok) {
            toast('success', t('t_copied'));
        } else {
            const pre = box?.querySelector('.iow-pre');
            if (pre) selectPre(pre);
            toast('info', t('t_copy_manual'));
        }
    }, true);
}

/** Put the copy button beside the popup's OK button (stays in the title row if that row is not found). */
function moveCopyNextToOk() {
    try {
        const boxes = document.querySelectorAll('.iow-popup');
        const box = boxes[boxes.length - 1];
        const btn = box?.querySelector('.iow-copy-btn');
        const popup = box?.closest('dialog, .popup');
        const ok = popup?.querySelector('.popup-button-ok');
        if (!btn || !ok?.parentElement) return;
        btn.classList.add('iow-copy-in-controls');
        ok.parentElement.insertBefore(btn, ok);
    } catch { /* keep it in the title row */ }
}

export async function textPopup(title, text) {
    const ctx = SillyTavern.getContext();
    popupText = String(text ?? '');
    bindCopy();
    const html = `<div class="iow-popup"><div class="iow-popup-head"><h3>${esc(title)}</h3><div class="menu_button iow-copy-btn" role="button" tabindex="0">${esc(t('btn_copy'))}</div></div><pre class="iow-pre">${esc(text)}</pre></div>`;
    try {
        if (ctx.callGenericPopup && ctx.POPUP_TYPE) {
            const done = ctx.callGenericPopup(html, ctx.POPUP_TYPE.TEXT, '', { wide: true, large: true, allowVerticalScrolling: true });
            moveCopyNextToOk();
            await done;
            return;
        }
    } catch (e) {
        console.warn('[In Other Words] popup', e);
    }
    window.alert(text);
}

export function uid() {
    return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

/** Pick a light or dark palette for our panel from the SillyTavern text colour. */
export function isDarkTheme() {
    try {
        const raw = getComputedStyle(document.body).getPropertyValue('--SmartThemeBodyColor').trim()
            || getComputedStyle(document.body).color;
        const m = raw.match(/rgba?\(([^)]+)\)/);
        let r; let g; let b;
        if (m) {
            [r, g, b] = m[1].split(',').map(x => parseFloat(x));
        } else if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) {
            const h = raw.length === 4 ? raw.slice(1).split('').map(c => c + c).join('') : raw.slice(1);
            r = parseInt(h.slice(0, 2), 16); g = parseInt(h.slice(2, 4), 16); b = parseInt(h.slice(4, 6), 16);
        } else {
            return true;
        }
        const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        return lum > 0.5; // light text → dark theme
    } catch {
        return true;
    }
}

/**
 * The part of the screen you can see, in the same numbers that `style.left/top` of a fixed element use.
 * iPhone Safari: with the keyboard up the page is scrolled and the visible area starts at visualViewport.offsetTop;
 * right after the keyboard closes visualViewport keeps the old small values for a moment, so ignore them then.
 */
export function visibleArea() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const vv = window.visualViewport;
    if (!vv || !vv.height) return { left: 0, top: 0, width: W, height: H };
    const el = document.activeElement;
    const typing = el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
    if (!typing && vv.height < H - 80) return { left: 0, top: 0, width: W, height: H };
    return { left: vv.offsetLeft || 0, top: vv.offsetTop || 0, width: vv.width || W, height: vv.height || H };
}

let probe = null;
/**
 * How far `getBoundingClientRect()` numbers are from fixed-position style numbers.
 * Chrome: 0. iPhone with the keyboard up: rects count from the visible top, style counts from the page top.
 * Add the result to a rect value to get a style value.
 */
export function rectToFixed() {
    try {
        if (!probe || !probe.isConnected) {
            probe = document.createElement('div');
            probe.id = 'iow_probe';
            probe.setAttribute('aria-hidden', 'true');
            probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;';
            document.body.appendChild(probe);
        }
        const r = probe.getBoundingClientRect();
        return { x: -r.left || 0, y: -r.top || 0 };
    } catch {
        return { x: 0, y: 0 };
    }
}

/** Top of SillyTavern's input area, as a fixed-position style number. */
export function inputTopFixed() {
    const form = document.getElementById('form_sheld') || document.getElementById('send_form');
    const r = form?.getBoundingClientRect();
    if (!r || !r.height) return null;
    return r.top + rectToFixed().y;
}

/**
 * Bottom edge of the input area. Other extensions put their rows inside #form_sheld above the input box,
 * which moves the top edge; the bottom edge stays put (and still rises with the keyboard).
 */
export function inputBottomFixed() {
    const form = document.getElementById('form_sheld') || document.getElementById('send_form');
    const r = form?.getBoundingClientRect();
    if (!r || !r.height) return null;
    return r.bottom + rectToFixed().y;
}

let insetProbe = null;
/** iPhone home-bar space at the bottom of the screen (0 elsewhere). */
export function safeBottom() {
    try {
        if (!insetProbe || !insetProbe.isConnected) {
            insetProbe = document.createElement('div');
            insetProbe.setAttribute('aria-hidden', 'true');
            insetProbe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-bottom:env(safe-area-inset-bottom, 0px);';
            document.body.appendChild(insetProbe);
        }
        return parseFloat(getComputedStyle(insetProbe).paddingBottom) || 0;
    } catch {
        return 0;
    }
}

/** Is a chat (character or group) open right now? */
export function hasOpenChat() {
    try {
        const ctx = SillyTavern.getContext();
        if (ctx.groupId) return true;
        if (ctx.getCurrentChatId?.()) return true;
        return ctx.characterId !== undefined && ctx.characterId !== null && ctx.characterId !== '';
    } catch {
        return true;
    }
}
