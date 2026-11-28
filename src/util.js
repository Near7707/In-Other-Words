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

export async function textPopup(title, text) {
    const ctx = SillyTavern.getContext();
    const html = `<div class="iow-popup"><h3>${esc(title)}</h3><pre class="iow-pre">${esc(text)}</pre></div>`;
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
