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
        const box = btn.closest('.iow-popup');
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

export async function textPopup(title, text) {
    const ctx = SillyTavern.getContext();
    popupText = String(text ?? '');
    bindCopy();
    const html = `<div class="iow-popup"><div class="iow-popup-head"><h3>${esc(title)}</h3><div class="menu_button iow-copy-btn" role="button" tabindex="0">${esc(t('btn_copy'))}</div></div><pre class="iow-pre">${esc(text)}</pre></div>`;
    try {
        if (ctx.callGenericPopup && ctx.POPUP_TYPE) {
            await ctx.callGenericPopup(html, ctx.POPUP_TYPE.TEXT, '', { wide: true, large: true, allowVerticalScrolling: true });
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
