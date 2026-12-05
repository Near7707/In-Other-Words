import { t, setLanguage, getLanguage } from './i18n.js';
import { getSettings, saveSettings, notifySettingsChanged, TARGET_LANGUAGES, getProfiles, VERSION, clampInt, instructionMark, targetLanguageName, roomStyleId, setRoomStyle } from './settings.js';
import { currentRoomKey, currentPersonaAvatar } from './store.js';
import { esc, isDarkTheme, visibleArea, rectToFixed, inputTopFixed, toast, safeBottom, confirmPopup, uid } from './util.js';
import { cachedNotes, refreshNotes, clearNotes, notesAsText, NOTE_LIMIT, NOTE_TYPES } from './notes.js';
import { getCurrentCharacter, isGroupChat, sheetState } from './refs.js';

const ICON_GEAR = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"></path></svg>';
const ICON_CLOSE = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg>';
const ICON_BACK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M15 5l-7 7 7 7"></path></svg>';
const ICON_CHECK = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" aria-hidden="true"><path d="M5 12l5 5L20 7"></path></svg>';

let panel = null;
let view = 'refs'; // 'refs' | 'failed' | 'settings' | 'memo' | 'notes'
// Review notes screen: which kind and language are shown (kept while the page is open).
let noteType = 'all';
let noteLang = '';
let notesState = 'idle'; // 'idle' | 'loading' | 'failed'
/** Which groups are unfolded on the notes screen (kept while the page is open). */
const memoOpen = { persona: true, char: true };
/** The fix list on a past correction is unfolded until folded (kept while the page is open). */
let fixesOpen = true;
const MEMO_STORES = ['personaSummaries', 'personaNotes', 'charSummaries', 'charNotes'];
let prevView = 'refs';
// Quick settings: a style being added or edited in place. id '' = new. Kept here so redraws do not lose it.
let styleDraft = null;
let resizeObs = null;
let actions = null;
let data = { lastRun: null, lastError: '' };

export function initPanel(acts) {
    actions = acts;
}

export function isPanelOpen() {
    return Boolean(panel);
}

export function openPanel(which, payload) {
    if (payload) data = { ...data, ...payload };
    if (!panel) {
        panel = document.createElement('div');
        panel.id = 'iow_panel';
        panel.setAttribute('role', 'dialog');
        panel.addEventListener('click', onPanelClick);
        panel.addEventListener('change', onPanelChange);
        panel.addEventListener('input', onPanelInput);
        panel.addEventListener('keydown', onPanelKey);
        panel.addEventListener('pointerdown', onPanelPress, true);
        panel.addEventListener('pointerup', onPanelRelease, true);
        panel.addEventListener('pointercancel', () => { press = null; }, true);
        panel.addEventListener('focusin', onPanelFocus);
        panel.addEventListener('focusout', onPanelBlur);
        document.body.appendChild(panel);
        document.addEventListener('pointerdown', onOutsideDown, true);
        document.addEventListener('click', onOutsideClick, true);
        window.addEventListener('resize', placePanel);
        window.visualViewport?.addEventListener('resize', placePanel);
        window.visualViewport?.addEventListener('scroll', placePanel);
        const form = document.getElementById('form_sheld');
        if (form && 'ResizeObserver' in window) {
            resizeObs = new ResizeObserver(() => placePanel());
            resizeObs.observe(form);
        }
    }
    if (which === 'settings' && view !== 'settings') prevView = view === 'settings' ? 'refs' : view;
    view = which;
    render();
    requestAnimationFrame(() => setTimeout(checkVisible, 120));
    // Quick settings show how many review notes there are: read the list in the background.
    if (which === 'settings' || which === 'notes') loadNotes();
}

export function closePanel() {
    if (!panel) return;
    styleDraft = null;
    panel.remove();
    panel = null;
    focusTimers.forEach(clearTimeout);
    focusTimers = [];
    clearTimeout(thawTimer);
    frozen = false;
    document.removeEventListener('pointerdown', onOutsideDown, true);
    // the click listener stays until it has eaten the click that closed us (it removes itself)
    if (!swallowClick) document.removeEventListener('click', onOutsideClick, true);
    window.removeEventListener('resize', placePanel);
    window.visualViewport?.removeEventListener('resize', placePanel);
    window.visualViewport?.removeEventListener('scroll', placePanel);
    resizeObs?.disconnect();
    resizeObs = null;
}

// ---------- tap outside closes ----------

let swallowClick = false;
let swallowTimer = null;

/** Things that are not "outside": our panel and button, SillyTavern popups, menus and notices. */
function isInside(target) {
    if (!(target instanceof Element)) return true;
    if (panel?.contains(target)) return true;
    return Boolean(target.closest('#iow_button, dialog, .popup, #toast-container, .toast, #extensionsMenu, #iow_probe'));
}

function onOutsideDown(e) {
    if (!panel || isInside(e.target)) return;
    // Only close. The tap must not also press what is under it (send button, swipe arrows...).
    swallowClick = true;
    clearTimeout(swallowTimer);
    swallowTimer = setTimeout(stopSwallow, 700);
    closePanel();
}

function onOutsideClick(e) {
    if (!swallowClick) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation?.();
    stopSwallow();
}

function stopSwallow() {
    swallowClick = false;
    clearTimeout(swallowTimer);
    swallowTimer = null;
    if (!panel) document.removeEventListener('click', onOutsideClick, true);
}

export function refreshPanel(payload) {
    if (payload) data = { ...data, ...payload };
    if (panel) render();
}

/** Bottom edge of SillyTavern's top icon bar (fixed-position number), so the panel never slides under it. */
function topLimit(area, d) {
    let bottom = area.top;
    for (const id of ['top-bar', 'top-settings-holder']) {
        const r = document.getElementById(id)?.getBoundingClientRect();
        if (r && r.height > 0 && r.height < area.height / 2 && r.top < area.height / 2) bottom = Math.max(bottom, r.bottom + d.y);
    }
    return bottom;
}

/**
 * The panel gets an explicit top and height in pixels. Leaving the height to the content
 * (bottom + max-height only) can come out 0 px tall on iPhone Safari, so it is measured and set here.
 */
function placePanel() {
    if (!panel) return;
    // 0.3.4: while you type in the panel it keeps the size and spot it had before the keyboard
    // (the NAIce Shot way). Only the inside scrolls, so nothing jumps or gets cut while the keyboard moves.
    if (frozen) { keepFieldInView(); return; }
    if (!document.activeElement?.matches?.('input, textarea, select')) rememberFullHeight();
    const area = visibleArea();
    const d = rectToFixed();
    const sheld = document.getElementById('sheld');
    const sRect = sheld?.getBoundingClientRect();
    const baseLeft = sRect && sRect.width ? sRect.left + d.x : area.left;
    const baseWidth = sRect && sRect.width ? Math.min(sRect.width, area.width) : area.width;
    const width = Math.min(440, Math.max(260, baseWidth - 20), area.width - 12);
    let left = baseLeft + (baseWidth - width) / 2;
    left = Math.max(area.left + 6, Math.min(left, area.left + area.width - width - 6));
    const topEdge = topLimit(area, d) + 8;
    // natural height of the content
    const head = panel.querySelector('.iow-head');
    const body = panel.querySelector('.iow-body');
    const natural = (head?.offsetHeight || 0) + contentHeight(body) + 2;
    // Short panels sit above the input box; long ones may cover it, down to the bottom of what you can see.
    const aboveInput = Math.min(area.top + area.height, inputTopFixed() ?? Infinity) - 8;
    const screenBottom = area.top + area.height - safeBottom() - 20;
    const bottomEdge = natural > 40 && natural <= aboveInput - topEdge ? aboveInput : Math.max(aboveInput, screenBottom);
    let maxH = Math.max(160, bottomEdge - topEdge);
    let height = Math.round(natural > 40 ? Math.min(natural, maxH) : maxH);
    let top = bottomEdge - height;
    if (isWideScreen() && (view === 'settings' || view === 'memo' || view === 'notes')) {
        // PC: quick settings float in the middle, up to 90% of the screen tall.
        const room = screenBottom - topEdge;
        maxH = Math.max(160, Math.min(room, Math.round(area.height * 0.9)));
        height = Math.round(natural > 40 ? Math.min(natural, maxH) : maxH);
        top = Math.max(topEdge, area.top + (area.height - height) / 2);
    }
    if (top < area.top + 6) top = area.top + 6;
    panel.style.removeProperty('bottom');
    panel.style.setProperty('width', `${Math.round(width)}px`, 'important');
    panel.style.setProperty('left', `${Math.round(left)}px`, 'important');
    panel.style.setProperty('top', `${Math.round(top)}px`, 'important');
    panel.style.setProperty('height', `${height}px`, 'important');
    panel.style.setProperty('max-height', `${Math.round(maxH)}px`, 'important');
    keepFieldInView();
}

/**
 * Height of what is inside the body. scrollHeight is never less than the body's own height,
 * so after a tall view (quick settings) a short one would keep the tall size. Measured from the last child instead.
 */
function contentHeight(body) {
    if (!body) return 0;
    const last = body.lastElementChild;
    if (!last) return body.scrollHeight;
    const pad = (Number.parseFloat(getComputedStyle(body).paddingBottom) || 0) + (Number.parseFloat(getComputedStyle(last).marginBottom) || 0);
    const h = last.getBoundingClientRect().bottom - body.getBoundingClientRect().top + body.scrollTop + pad;
    return h > 0 ? Math.ceil(h) : body.scrollHeight;
}

/**
 * 0.3.4: the panel stays where it was; only its body scrolls so the box you type in sits above the keyboard.
 * Counted inside the panel (box rect minus panel rect), so Safari's and Chrome's different rect numbers cancel out.
 * While the keyboard is up the body gets that much extra room at its end, so the last box can scroll up too.
 * It only ever scrolls down to reveal the box, never back, so the inside does not jiggle while the keyboard moves.
 */
let fullH = 0;      // visible height with no keyboard, remembered while nothing is being typed
let restTop = 0;    // panel top when typing started
let basePad = 0;    // body's own bottom padding
function rememberFullHeight() {
    const h = window.visualViewport?.height || window.innerHeight;
    if (h > 0) fullH = h;
}
function keyboardUp() {
    const vv = window.visualViewport;
    return Boolean(vv && fullH && vv.height < fullH - 80);
}
/** Room a phone keyboard will need, given before it is up (Safari decides where to scroll as the box gets focus). */
function guessKeyboard() {
    return Math.round(Math.max(260, (fullH || window.innerHeight) * 0.45));
}
/** Extra room at the end of the body. Only grows while you type, so the scroll never snaps back mid-way. */
function giveRoom(body, room) {
    const now = Number.parseFloat(body.style.paddingBottom) || 0;
    const want = Math.round(basePad + room);
    if (want > now) body.style.setProperty('padding-bottom', `${want}px`);
}
function keepFieldInView() {
    const el = document.activeElement;
    const body = panel?.querySelector('.iow-body');
    if (!body) return;
    if (!(el instanceof HTMLElement) || !body.contains(el) || !el.matches('input, textarea')) return;
    const vv = window.visualViewport;
    if (keyboardUp()) giveRoom(body, fullH - vv.height);
    // 0.3.5: if Safari already slid the whole page up to show the box, leave it there; scrolling the inside
    // as well moved the box twice and pushed the panel's top off the screen.
    if (vv && vv.offsetTop > 2) return;
    const pr = panel.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const seen = keyboardUp()
        ? vv.height - restTop - (isWideScreen() ? 16 : 56) // how much of the panel, from its top, you can see
        : body.getBoundingClientRect().bottom - pr.top - 4;
    const boxBottom = r.bottom - pr.top + 8;
    const boxTop = r.top - pr.top;
    const bodyTop = body.getBoundingClientRect().top - pr.top;
    let d = boxBottom > seen ? boxBottom - seen : 0;
    if (boxTop - d < bodyTop + 4) d = boxTop - bodyTop - 4; // a box taller than the room: show its top
    if (d >= 1) body.scrollTop += d;
}

/**
 * 0.3.5: a box near the end of the panel had no room to scroll up, so Safari slid the whole page up
 * to show it (panel top cut off). Room for the keyboard is given at the touch, before the box gets focus,
 * so Safari can scroll the panel's inside instead.
 */
/**
 * 0.3.7: room is given when a finger is lifted after a tap (it hardly moved), right before the box gets focus.
 * Given at the touch (0.3.5), a scroll that started on a box left a blank strip at the end of the panel.
 */
let press = null;
function onPanelPress(e) {
    press = null;
    if (isWideScreen() || !(e.target instanceof HTMLElement) || !e.target.matches('input, textarea')) return;
    press = { x: e.clientX, y: e.clientY, at: Date.now(), target: e.target };
}

function onPanelRelease(e) {
    const p = press;
    press = null;
    if (!p || Math.abs(e.clientX - p.x) > 10 || Math.abs(e.clientY - p.y) > 10 || Date.now() - p.at > 800) return;
    const body = panel?.querySelector('.iow-body');
    if (!body || !body.contains(p.target)) return;
    startTyping();
    giveRoom(body, guessKeyboard());
    // A tap that still gives no focus (a read-only box): undo the room then.
    setTimeout(() => {
        if (panel && !(panel.contains(document.activeElement) && isFieldOrPicker(document.activeElement))) onPanelBlur();
    }, 800);
}

/** Takes the keyboard room away and pulls the scroll back inside the content, so iPhone redraws at once. */
function dropRoom() {
    const body = panel?.querySelector('.iow-body');
    if (!body) return;
    body.style.removeProperty('padding-bottom');
    const max = Math.max(0, body.scrollHeight - body.clientHeight);
    if (body.scrollTop > max) body.scrollTop = max;
}

function startTyping() {
    clearTimeout(thawTimer);
    if (frozen) return;
    if (!keyboardUp()) rememberFullHeight();
    restTop = Number.parseFloat(panel.style.top) || panel.getBoundingClientRect().top;
    const body = panel.querySelector('.iow-body');
    if (body) { body.style.removeProperty('padding-bottom'); basePad = Number.parseFloat(getComputedStyle(body).paddingBottom) || 0; }
    frozen = true;
}

let focusTimers = [];
let frozen = false;
let thawTimer = null;

function isFieldOrPicker(el) {
    return el instanceof HTMLElement && el.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]), textarea, select');
}

function onPanelFocus(e) {
    if (!isFieldOrPicker(e.target)) return;
    startTyping();
    const body = panel.querySelector('.iow-body');
    if (body && !isWideScreen() && body.contains(e.target) && e.target.matches('input, textarea')) giveRoom(body, guessKeyboard());
    // the keyboard slides up over about half a second: line the box up again as it settles (inside scroll only)
    focusTimers.forEach(clearTimeout);
    focusTimers = [0, 320, 650].map(ms => setTimeout(keepFieldInView, ms));
}

function onPanelBlur() {
    // Focus may be moving to the next box in the panel; look again once it has landed.
    setTimeout(() => {
        if (!panel || (panel.contains(document.activeElement) && isFieldOrPicker(document.activeElement))) return;
        focusTimers.forEach(clearTimeout);
        focusTimers = [];
        // 0.3.6: the room for the keyboard goes now, not with the panel, or a blank strip shows for a moment.
        dropRoom();
        // Right after the keyboard closes the iPhone reports old sizes for a moment, so wait before placing again.
        clearTimeout(thawTimer);
        thawTimer = setTimeout(() => {
            if (!panel) return;
            frozen = false;
            dropRoom();
            placePanel();
        }, 700);
    }, 0);
}

/** Same rule as the other extensions: narrow screens count as phones. */
function isWideScreen() {
    return window.innerWidth >= 600 && Math.min(window.innerWidth, window.innerHeight) >= 600;
}

let warnedHidden = false;
/** Safety net: if the panel still is not on screen, pull it to the middle and say where it was. */
function checkVisible() {
    if (!panel) return;
    try {
        const r = panel.getBoundingClientRect();
        const vh = window.visualViewport?.height || window.innerHeight;
        const vw = window.visualViewport?.width || window.innerWidth;
        const ok = r.height >= 40 && r.width >= 100 && r.bottom > 20 && r.top < vh - 20 && r.right > 20 && r.left < vw - 20;
        if (ok) return;
        const info = `top ${Math.round(r.top)}, left ${Math.round(r.left)}, ${Math.round(r.width)}×${Math.round(r.height)}, view ${Math.round(vw)}×${Math.round(vh)}, inner ${window.innerWidth}×${window.innerHeight}`;
        console.warn('[In Other Words] panel off screen', info);
        const area = visibleArea();
        const h = Math.max(240, Math.min(520, area.height - 40));
        const w = Math.min(440, area.width - 12);
        panel.style.setProperty('width', `${Math.round(w)}px`, 'important');
        panel.style.setProperty('left', `${Math.round(area.left + (area.width - w) / 2)}px`, 'important');
        panel.style.setProperty('top', `${Math.round(area.top + (area.height - h) / 2)}px`, 'important');
        panel.style.setProperty('height', `${Math.round(h)}px`, 'important');
        if (!warnedHidden) {
            warnedHidden = true;
            toast('warning', t('t_panel_offscreen', { info }));
        }
    } catch { /* ignore */ }
}

function sw(key, on, labelKey, descKey, descVars) {
    return `<div class="iow-row">
        <div class="iow-row-text"><div class="iow-name">${esc(t(labelKey))}</div>${descKey ? `<div class="iow-desc">${esc(t(descKey, descVars))}</div>` : ''}</div>
        <button type="button" class="iow-switch${on ? ' on' : ''}" role="switch" aria-checked="${on}" data-set="${key}" aria-label="${esc(t(labelKey))}"><span></span></button>
    </div>`;
}

function select(key, options, value, label, disabled = false) {
    const opts = options.map(o => `<option value="${esc(o.value)}"${o.value === value ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
    return `<select class="iow-select" data-set="${key}" aria-label="${esc(label)}"${disabled ? ' disabled' : ''}>${opts}</select>`;
}

function languageOptions(s) {
    const opts = TARGET_LANGUAGES.map(l => ({ value: l, label: l }));
    opts.push({ value: '__custom', label: t('set_target_custom') });
    if (!TARGET_LANGUAGES.includes(s.targetLanguage) && s.targetLanguage !== '__custom') opts.unshift({ value: s.targetLanguage, label: s.targetLanguage });
    return opts;
}

export function profileOptions(s) {
    const profiles = getProfiles() || [];
    const opts = [{ value: '', label: t('set_profile_none') }];
    for (const p of profiles) opts.push({ value: p.id, label: p.name || p.id });
    if (s.profileId && !profiles.some(p => p.id === s.profileId)) opts.push({ value: s.profileId, label: `? ${s.profileId.slice(0, 8)}` });
    return opts;
}

function header(title, { back = false, gear = true } = {}) {
    return `<div class="iow-head">
        ${back ? `<button type="button" class="iow-ico" data-act="back" aria-label="${esc(t('panel_back'))}">${ICON_BACK}</button>` : ''}
        <div class="iow-title">${esc(title)}</div>
        ${gear ? `<button type="button" class="iow-ico" data-act="settings" aria-label="${esc(t('panel_settings'))}">${ICON_GEAR}</button>` : ''}
        <button type="button" class="iow-ico" data-act="close" aria-label="${esc(t('panel_close'))}">${ICON_CLOSE}</button>
    </div>`;
}

function refRow(on, name, desc) {
    return `<div class="iow-row iow-ref">
        <div class="iow-chk${on ? ' on' : ''}">${on ? ICON_CHECK : ''}</div>
        <div class="iow-row-text"><div class="iow-name">${esc(name)}</div><div class="iow-desc iow-ellipsis">${esc(desc)}</div></div>
    </div>`;
}

function renderRefs() {
    const run = data.lastRun;
    if (!run) return renderSettings();
    const { refs, tokens } = run;
    const people = [];
    if (refs.persona) {
        if (!refs.persona.has) people.push(t('ref_persona_none'));
        else people.push(t({ summary: 'ref_persona_summary', cut: 'ref_persona_cut' }[refs.persona.kind] || 'ref_persona_full', { name: refs.persona.name }));
    }
    if (refs.personaNote) people.push(t('ref_persona_note'));
    if (refs.character) people.push(t({ summary: 'ref_char_summary', cut: 'ref_char_cut', full: 'ref_char_full' }[refs.character.kind] || 'ref_char_excerpt', { name: refs.character.name }));
    if (refs.charNote) people.push(t('ref_char_note'));
    if (refs.group) people.push(t('t_group_no_summary'));
    const lore = refs.entries.map(e => (e.hit ? `${e.title} (${t('ref_keyword', { k: e.hit })})` : e.title)).join(' · ');
    const turns = Math.ceil((refs.recentCount || 0) / 2);
    const elsewhere = isOtherRoom(run);
    const past = elsewhere || isPast(run);
    const blocked = elsewhere || (past && !inputEmpty());
    const dis = blocked ? ' disabled' : '';
    const sentDim = actions?.hasSent?.() ? '' : ' iow-dim';
    const pastRows = past ? `<div class="iow-row iow-row-col">
            ${elsewhere ? `<div class="iow-desc iow-desc-accent iow-ellipsis">${esc(t('past_other_chat', { name: run.roomName || '—' }))}</div>` : ''}
            <div class="iow-name">${esc(t('past_source'))}</div><div class="iow-past-text">${esc(run.source)}</div>
            <div class="iow-name">${esc(t('past_result'))}</div><div class="iow-past-text">${esc(run.result)}</div>
        </div>` : '';
    const correcting = run.mode === 'correct';
    const study = correcting && run.study && !past;
    const title = past ? (correcting ? 'past_title_correct' : 'past_title') : study ? 'study_title' : correcting ? 'panel_title_correct' : 'panel_title';
    return `${header(t(title))}
        <div class="iow-body">
        ${pastRows}
        ${past ? pastFixes(run) : ''}
        ${study ? studyBlock(run) : ''}
        ${elsewhere ? '' : targetNote(run)}
        ${elsewhere ? '' : modeBlock(run)}
        ${elsewhere ? '' : strengthBlock(run)}
        ${elsewhere ? '' : styleBlock(run)}
        ${elsewhere ? '' : profileBlock(run)}
        ${past ? '' : fixSummary(run)}
        ${refRow(Boolean(refs.persona || refs.character || refs.personaNote || refs.charNote), t(refs.group ? 'row_people_group' : 'row_people'), people.join(' · ') || t('ref_off'))}
        ${refRow(refs.entries.length > 0, refs.entries.length ? t('row_lore', { n: refs.entries.length }) : t('row_lore_none'), lore || '—')}
        ${refRow(turns > 0, t('row_recent', { n: turns }), tokens ? t('row_tokens', { n: Number(tokens).toLocaleString() }) : '—')}
        ${elsewhere ? '' : instructionBlock(run)}
        ${blocked ? `<div class="iow-desc" style="margin-top:8px">${esc(t(elsewhere ? 'past_other_blocked' : 'past_need_empty'))}</div>` : ''}
        <div class="iow-btns">
            <button type="button" class="iow-btn-main${redoPending(run) && !blocked ? ' iow-btn-go' : ''}" data-act="retranslate"${dis}>${esc(redoLabel(run))}</button>
            <button type="button" class="iow-btn-main" data-act="${past ? 'putSource' : 'undo'}"${dis}>${esc(t(past ? 'btn_put_source' : 'btn_undo'))}</button>
            <button type="button" class="iow-btn-main${sentDim}" data-act="viewsent">${esc(t('btn_view_sent'))}</button>
        </div>
        </div>`;
}

/** Saved on this device, the last result may be from another chat. */
function isOtherRoom(run) {
    return Boolean(run) && run.room !== currentRoomKey();
}

function styleOptions(s) {
    return [{ value: '', label: t('style_none') }, ...s.stylePresets.map(p => ({ value: p.id, label: p.name || '—' }))];
}

/** Style row in the confirm panel: picking changes the setting; Redo uses it. */
function styleBlock(run) {
    const s = getSettings();
    if (!s.stylePresets.length && !run.styleId) return '';
    const cur = roomStyleId(s);
    const changed = cur !== (run.styleId || '');
    // In correction the strength limits how far the style reaches.
    const reach = correctNext(run) && strengthNow(run) !== 'natural' ? ` · ${t(`style_reach_${strengthNow(run)}`)}` : '';
    const note = changed
        ? `<div class="iow-desc iow-desc-accent iow-ellipsis">${esc(t(correctNext(run) ? 'style_picked_correct' : 'style_picked'))}</div>`
        : `<div class="iow-desc iow-ellipsis">${esc((run.styleName ? t('style_used', { name: run.styleName }) : t('style_used_none')) + (run.styleName ? reach : ''))}</div>`;
    // A style is picked but correction keeps most of the sentence: say why it barely shows.
    const hint = cur && correctNext(run) && strengthNow(run) !== 'natural'
        ? `<div class="iow-desc iow-style-hint">${esc(t('style_correct_hint', { natural: t('strength_natural') }))}</div>`
        : '';
    const opts = styleOptions(s).map(o => `<option value="${esc(o.value)}"${o.value === cur ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
    return `<div class="iow-row iow-row-col">
        <div class="iow-row iow-row-flat"><div class="iow-row-text"><div class="iow-name">${esc(t('style'))}</div></div><select class="iow-select" data-style aria-label="${esc(t('style'))}">${opts}</select></div>
        ${note}${hint}
    </div>`;
}

/** The profile was changed after this result (older results do not know theirs). */
function profileChanged(run) {
    return typeof run?.profileId === 'string' && run.profileId !== (getSettings().profileId || '');
}

/** Profile row in the confirm panel: the same setting as quick settings; Redo uses it. */
function profileBlock(run) {
    const s = getSettings();
    const opts = profileOptions(s);
    let note;
    if (profileChanged(run)) {
        note = `<div class="iow-desc iow-desc-accent">${esc(t('profile_picked'))}</div>`;
    } else if (run.profileId) {
        const name = opts.find(o => o.value === run.profileId)?.label || '—';
        note = `<div class="iow-desc iow-ellipsis">${esc(t('profile_used', { name }))}</div>`;
    } else {
        note = `<div class="iow-desc iow-ellipsis">${esc(t('profile_next'))}</div>`;
    }
    return `<div class="iow-row iow-row-col">
        <div class="iow-row iow-row-flat"><div class="iow-row-text"><div class="iow-name">${esc(t('set_profile'))}</div></div>${select('profileId', opts, s.profileId || '', t('set_profile'))}</div>
        ${note}
    </div>`;
}

function inputText() {
    return /** @type {HTMLTextAreaElement|null} */ (document.getElementById('send_textarea'))?.value ?? '';
}

function inputEmpty() {
    return inputText().trim() === '';
}

/** The result is no longer waiting in the input box (sent, or the box was changed). */
export function isPast(run) {
    return Boolean(run) && inputText() !== run.result;
}

export function modeName(mode) {
    return t({ interpret: 'mode_interpret', translate: 'mode_translate', correct: 'mode_correct' }[mode] || 'mode_auto');
}

function segButtons(values, current, attr, label) {
    return values.map(v =>
        `<button type="button" role="radio" aria-checked="${v === current}" class="${v === current ? 'on' : ''}" ${attr}="${v}">${esc(label(v))}</button>`).join('');
}

function modeSeg(current, attr) {
    return `<div class="iow-seg iow-seg-4" role="radiogroup">${segButtons(['auto', 'translate', 'interpret', 'correct'], current, attr, modeName)}</div>`;
}

const STRENGTH_KEYS = { minimal: 'strength_minimal', normal: 'strength_normal', natural: 'strength_natural' };

function strengthSeg(current, attr) {
    return `<div class="iow-seg iow-seg-3" role="radiogroup">${segButtons(['minimal', 'normal', 'natural'], current, attr, v => t(STRENGTH_KEYS[v]))}</div>`;
}

/** Redo will correct (the mode picked for it, or the one it was done in). */
function correctNext(run) {
    return run.pickedMode ? run.pickedMode === 'correct' : run.mode === 'correct';
}

/** Strength the next correction uses: picked here, else the one this run used, else the setting. */
function strengthNow(run) {
    const used = run.mode === 'correct' && run.strength ? run.strength : getSettings().correctStrength;
    return run.pickedStrength ?? used;
}

function redoLabel(run) {
    return t(correctNext(run) ? 'btn_recorrect' : 'btn_retranslate');
}

/** Strength buttons in the confirm panel: like the mode buttons, they only pick for this message. */
function strengthBlock(run) {
    if (!correctNext(run)) return '';
    const now = strengthNow(run);
    const note = run.pickedStrength
        ? `<div class="iow-desc iow-desc-accent">${esc(t('strength_picked', { s: t(STRENGTH_KEYS[now]) }))}</div>`
        : `<div class="iow-desc">${esc(t(`strength_desc_${now}`))}</div>`;
    return `<div class="iow-row iow-row-col">
        <div class="iow-name">${esc(t('set_strength'))}</div>
        ${strengthSeg(now, 'data-act="pickStrength" data-val')}
        ${note}
    </div>`;
}

const FIX_MARKS = { error: '🔴', awkward: '🟡', taste: '⚪', meaning: '⚠', rendered: '↪', tone: '💬' };

/** "from → to", or for a tone note (nothing changed) just the words. */
function fixWords(f) {
    if (f.type === 'tone') return `<b>${esc(f.to || f.from || '—')}</b>`;
    return `<span class="iow-fix-from">${esc(f.from || '—')}</span> → <b>${esc(f.to || '—')}</b>`;
}

/** Real changes, without the tone notes (those leave the words as they are). */
function changesOf(fixes) {
    return (fixes || []).filter(f => f.type !== 'tone');
}

function fixCounts(fixes) {
    return Object.keys(FIX_MARKS).map(k => {
        const n = fixes.filter(f => f.type === k).length;
        if (!n) return '';
        return k === 'rendered' ? t('fix_rendered_n', { n }) : k === 'tone' ? t('fixes_tone_n', { n }) : `${FIX_MARKS[k]} ${n}`;
    }).filter(Boolean).join(' · ');
}

function fixRows(fixes) {
    return fixes.map(f => `<div class="iow-fix">
            <span class="iow-fix-mark" aria-label="${esc(t(`fix_${f.type}`))}">${FIX_MARKS[f.type]}</span>
            <div class="iow-row-text">
                <div class="iow-fix-line">${fixWords(f)}</div>
                ${f.why ? `<div class="iow-desc">${esc(f.why)}</div>` : ''}
            </div>
        </div>`).join('');
}

function fixLegend() {
    return `<div class="iow-desc iow-fix-legend">${esc(t('fix_legend'))}</div>`;
}

/** One line under the mode: how many fixes. Study mode shows the list instead. */
function fixSummary(run) {
    if (run.mode !== 'correct' || run.study) return '';
    const fixes = run.fixes;
    let head, desc;
    if (!fixes) { head = t('fixes_title'); desc = t('fixes_unknown'); }
    else if (!fixes.length) { head = t('fixes_none'); desc = t('fixes_none_desc'); }
    else { head = t('fixes_n', { n: changesOf(fixes).length }); desc = `${fixCounts(fixes)} · ${t('fixes_study_hint')}`; }
    return `<div class="iow-row iow-row-col"><div class="iow-name">${esc(head)}</div><div class="iow-desc">${esc(desc)}</div></div>`;
}

/** Study mode: before and after, then every fix with its reason. */
function studyBlock(run) {
    const fixes = run.fixes || [];
    const parts = [t('fixes_n', { n: changesOf(fixes).length }), t(STRENGTH_KEYS[run.strength] || 'strength_normal')];
    const tones = fixes.length - changesOf(fixes).length;
    if (tones) parts.push(t('fixes_tone_n', { n: tones }));
    if (run.styleName) parts.push(t('style_named', { name: run.styleName }));
    return `<div class="iow-row iow-row-col">
            <div class="iow-name">${esc(t('study_before'))}</div><div class="iow-past-text iow-full iow-muted-text">${esc(run.source)}</div>
            <div class="iow-name">${esc(t('study_after'))}</div><div class="iow-past-text iow-full">${esc(run.result)}</div>
        </div>
        ${run.explainMissing ? `<div class="iow-desc iow-desc-warn" style="margin-top:6px">${esc(t('t_no_explain'))}</div>` : ''}
        ${!run.fixes ? '' : fixes.length
        ? `<div class="iow-name iow-fix-head">${esc(parts.join(' · '))}</div>${fixRows(fixes)}${fixLegend()}`
        : `<div class="iow-row iow-row-col"><div class="iow-name">${esc(t('fixes_none'))}</div><div class="iow-desc">${esc(t('fixes_none_desc'))}</div></div>`}`;
}

/** A past correction: the fix list (with reasons when they were kept) folds away. */
function pastFixes(run) {
    if (run.mode !== 'correct' || !run.fixes?.length) return '';
    return `<button type="button" class="iow-fixfold" data-fixfold aria-expanded="${fixesOpen}">
            <span class="iow-fold-arrow" aria-hidden="true">${fixesOpen ? '▾' : '▸'}</span>
            <span class="iow-fixfold-text">${esc(`${t('fixes_n', { n: changesOf(run.fixes).length })} · ${fixCounts(run.fixes)}`)}</span>
            ${run.fixes.some(f => f.why) ? `<span class="iow-fixfold-kind">${esc(t('fixes_reasons'))}</span>` : ''}
        </button>
        ${fixesOpen ? fixRows(run.fixes) : ''}`;
}

/** Mode buttons in the confirm panel: another mode redoes this message that way. */
function modeBlock(run) {
    const current = run.pickedMode ?? (run.how === 'auto' ? 'auto' : run.mode);
    const key = run.how === 'auto' ? (run.mode === 'correct' ? 'mode_used_auto_correct' : 'mode_used_auto')
        : run.how === 'once' ? 'mode_used_once' : run.how === 'switched' ? 'mode_used_switched' : 'mode_used_fixed';
    const used = t(key, { mode: modeName(run.mode) });
    // One line until a mode is picked; then the picked line shows under it.
    const note = run.pickedMode
        ? `<div class="iow-desc">${esc(used)}</div><div class="iow-desc iow-desc-accent">${esc(t('mode_picked', { mode: modeName(run.pickedMode), btn: redoLabel(run) }))}</div>`
        : `<div class="iow-desc iow-ellipsis">${esc(`${used} · ${t('mode_pick_hint_short', { btn: redoLabel(run) })}`)}</div>`;
    return `<div class="iow-row iow-row-col">
        <div class="iow-name">${esc(t('mode'))}</div>
        ${modeSeg(current, 'data-act="pickMode" data-val')}
        <div>${note}</div>
    </div>`;
}

/** The target language was changed after this result (older results do not know theirs). */
function targetChanged(run) {
    return Boolean(run?.target) && run.target !== targetLanguageName();
}

function targetNote(run) {
    if (!targetChanged(run)) return '';
    return `<div class="iow-desc iow-desc-accent" style="margin-top:6px">${esc(t('target_changed', { lang: targetLanguageName(), btn: redoLabel(run) }))}</div>`;
}

/** Something was changed in the panel that only takes effect after Redo. */
function redoPending(run) {
    if (!run) return false;
    if (targetChanged(run)) return true;
    const styleChanged = roomStyleId() !== (run.styleId || '');
    return Boolean(run.pickedMode) || Boolean(run.pickedStrength) || styleChanged || profileChanged(run) || String(run.instruction ?? '').trim() !== String(run.usedInstruction ?? '').trim();
}

function instructionBlock(run) {
    const badge = run.instructionFromText ? `<span class="iow-badge">${esc(t('instr_from_text', { mark: instructionMark() }))}</span>` : '';
    return `<div class="iow-row iow-row-col">
        <div class="iow-name-line"><div class="iow-name">${esc(t('instr'))}</div>${badge}</div>
        <input type="text" class="iow-input" data-instr value="${esc(run.instruction || '')}" placeholder="${esc(t('instr_ph'))}" aria-label="${esc(t('instr'))}" enterkeyhint="go">
    </div>`;
}

function hasText(store, key) {
    return Boolean(key && String(store?.[key]?.text || '').trim());
}

function chip(name) {
    return `<span class="iow-chip" title="${esc(name)}">${esc(name || '—')}</span>`;
}

/** "summary ready · no note", with a warning when the sheet gets cut or changed after the summary. */
function personState(st, note) {
    let sum = t(st?.hasSummary ? 'qs_sum_have' : 'qs_sum_none');
    let warn = '';
    if (st?.stale) warn = t('qs_sheet_changed');
    else if (st?.cut) warn = t('qs_sheet_cut');
    const noteText = t(note ? 'qs_note_have' : 'qs_note_none');
    return { text: `${sum}${warn ? ' · ' + warn : ''} · ${noteText}`, html: `${esc(sum)}${warn ? ` · <span class="iow-warn-text">${esc(warn)}</span>` : ''} · ${esc(noteText)}` };
}

/** Quick settings: one line per person — name chip, what is saved, and Edit (opens the notes screen). */
function personRow(name, st, note, which) {
    const state = personState(st, note);
    return `<div class="iow-row">
        <div class="iow-row-text iow-person">${chip(name)}<span class="iow-desc iow-ellipsis" title="${esc(state.text)}">${state.html}</span></div>
        <div class="iow-row-btns"><button type="button" class="iow-btn-sub" data-act="openMemo" data-which="${which}">${esc(t('btn_edit_summary'))}</button></div>
    </div>`;
}

function safeSheetState(kind) {
    try { return sheetState(kind); } catch { return null; }
}

function currentChar() {
    try { return isGroupChat() ? null : getCurrentCharacter(); } catch { return null; }
}

function personaName() {
    try { return SillyTavern.getContext().name1 || ''; } catch { return ''; }
}

/** Quick settings: the persona in use. */
function personaNoteRow(s) {
    const avatar = currentPersonaAvatar();
    if (!avatar) return '';
    return personRow(personaName(), safeSheetState('persona'), hasText(s.personaNotes, avatar), 'persona');
}

/** Quick settings: the character in this one-on-one chat. */
function summaryRow(s) {
    const char = currentChar();
    if (!char?.avatar) return '';
    return personRow(char.name, safeSheetState('char'), hasText(s.charNotes, char.avatar), 'char');
}

/** Quick settings: pick the speaking style for the scene, or add / edit one right here. */
function styleRow(s) {
    const empty = !s.stylePresets.length;
    const cur = roomStyleId(s);
    // Correction (fixed, or maybe in auto) keeps most of the sentence unless the strength is natural.
    const hint = !empty && cur && (s.mode === 'correct' || s.mode === 'auto') && s.correctStrength !== 'natural'
        ? `<div class="iow-desc iow-style-hint">${esc(t('style_correct_hint', { natural: t('strength_natural') }))}</div>`
        : '';
    const busy = Boolean(styleDraft);
    let controls;
    if (empty) {
        controls = `<div class="iow-row-btns"><button type="button" class="iow-btn-sub" data-act="addStarterStyles"${busy ? ' disabled' : ''}>${esc(t('btn_starter_short'))}</button><button type="button" class="iow-btn-sub" data-act="styleNew"${busy ? ' disabled' : ''}>${esc(t('btn_make_style'))}</button></div>`;
    } else {
        const dis = busy ? ' disabled' : '';
        controls = `<div class="iow-style-ctl">${select('stylePreset', styleOptions(s), cur, t('style'), busy)}
            <button type="button" class="iow-btn-sub iow-btn-icon" data-act="styleNew" aria-label="${esc(t('style_add_here'))}" title="${esc(t('style_add_here'))}"${dis}>＋</button>
            <button type="button" class="iow-btn-sub iow-btn-icon" data-act="styleEdit" aria-label="${esc(t('style_edit_here'))}" title="${esc(t('style_edit_here'))}"${cur ? dis : ' disabled'}>✎</button></div>`;
    }
    return `<div class="iow-row"><div class="iow-row-text"><div class="iow-name">${esc(t('style'))}</div><div class="iow-desc">${esc(t(empty ? 'style_desc_empty' : 'style_desc'))}</div>${hint}</div>
        ${controls}
    </div>${styleDraft ? styleForm() : ''}`;
}

/** Add or edit a style inside quick settings. Deleting stays in the Extensions panel (harder to hit by mistake). */
function styleForm() {
    const d = styleDraft;
    return `<div class="iow-style-form">
        <div class="iow-name">${esc(t(d.id ? 'style_edit_here' : 'style_add_here'))}</div>
        <input type="text" class="iow-input" data-style-draft="name" value="${esc(d.name)}" placeholder="${esc(t('style_name_ph'))}" aria-label="${esc(t('style_name'))}">
        <textarea class="iow-textarea" rows="3" data-style-draft="text" placeholder="${esc(t('style_text_ph'))}" aria-label="${esc(t('style_text'))}">${esc(d.text)}</textarea>
        <div class="iow-btns iow-btns-2">
            <button type="button" class="iow-btn-main" data-act="styleCancel">${esc(t('btn_cancel_edit'))}</button>
            <button type="button" class="iow-btn-main iow-btn-go" data-act="styleSave">${esc(t('btn_save'))}</button>
        </div>
    </div>`;
}

/** Scroll only inside the panel so the form shows. No auto focus: on phones the keyboard comes when the box is tapped. */
function focusStyleDraft() {
    const form = panel?.querySelector('.iow-style-form');
    const body = panel?.querySelector('.iow-body');
    if (!form || !body) return;
    // Show a long instruction whole (up to a limit) instead of a tiny scrolling box.
    const ta = form.querySelector('textarea');
    if (ta && ta.scrollHeight > ta.clientHeight) ta.style.height = Math.min(ta.scrollHeight + 4, 180) + 'px';
    const over = form.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom + 8;
    if (over > 0) body.scrollTop += over;
}

function saveStyleDraft() {
    const s = getSettings();
    const name = String(styleDraft?.name || '').trim();
    const text = String(styleDraft?.text || '').trim();
    if (!name) {
        toast('warning', t('style_need_name'));
        panel?.querySelector('[data-style-draft="name"]')?.focus();
        return;
    }
    const i = styleDraft.id ? s.stylePresets.findIndex(p => p.id === styleDraft.id) : -1;
    if (i >= 0) {
        // Keep other fields (such as which starter it came from).
        s.stylePresets[i] = { ...s.stylePresets[i], name, text };
    } else {
        const id = uid();
        s.stylePresets.push({ id, name, text });
        setRoomStyle(id, s); // a new style is picked right away (for this chat)
    }
    styleDraft = null;
    saveSettings();
    notifySettingsChanged('panel');
    render();
}

/** One textarea of the notes screen. */
function memoBox(label, desc, store, key, ph, busy = false) {
    return `<div class="iow-name">${esc(label)}</div>
        <div class="iow-desc">${esc(desc)}</div>
        <textarea class="iow-textarea" rows="4" data-memo="${store}" data-key="${esc(key)}" placeholder="${esc(ph)}" aria-label="${esc(label)}"${busy ? ' readonly' : ''}>${esc(getSettings()[store][key]?.text || '')}</textarea>`;
}

/** Make summary · Load sheet, then a line when the sheet gets cut or changed after the summary. */
function makeBtn(kind, has) {
    const busy = Boolean(actions?.isSummaryBusy?.(kind));
    const other = !busy && Boolean(actions?.isSummaryBusy?.());
    const dis = busy || other ? ' disabled' : '';
    const st = safeSheetState(kind);
    let hint = '';
    if (st?.stale) hint = t('sheet_changed_hint');
    else if (st?.cut) hint = t('sheet_cut_hint', { n: st.limit });
    return `<div class="iow-btns iow-btns-2">
            <button type="button" class="iow-btn-main" data-act="makeSummary" data-kind="${kind}"${dis}>${esc(busy ? t('summary_making') : t(has ? 'btn_remake_summary' : 'btn_make_summary'))}</button>
            <button type="button" class="iow-btn-main" data-act="loadSheet" data-kind="${kind}"${dis}>${esc(t('btn_load_sheet'))}</button>
        </div>${hint ? `<div class="iow-desc iow-desc-warn iow-sheet-hint">${esc(hint)}</div>` : ''}`;
}

/** A foldable group: the name chip is the fold button; folded, it still says what is saved. */
function memoGroup(which, name, kindLabel, state, body) {
    const open = memoOpen[which];
    return `<button type="button" class="iow-fold" data-fold="${which}" aria-expanded="${open}">
            <span class="iow-fold-arrow" aria-hidden="true">${open ? '▾' : '▸'}</span>${chip(name)}<span class="iow-fold-kind">${esc(kindLabel)}</span>
            ${open ? '' : `<span class="iow-fold-state">${esc(state)}</span>`}
        </button>
        ${open ? `<div class="iow-card iow-memo-card">${body}</div>` : ''}`;
}

/** Quick settings → Edit: summary and note for the persona and the character, edited right in the panel. */
function renderMemo() {
    const s = getSettings();
    const avatar = currentPersonaAvatar();
    const groups = [];
    if (avatar) {
        const hasSum = hasText(s.personaSummaries, avatar);
        const state = personState(safeSheetState('persona'), hasText(s.personaNotes, avatar)).text;
        groups.push(memoGroup('persona', personaName(), t('kind_persona'), state, `
            <div class="iow-row iow-row-col">${memoBox(t('sheet_summary'), t('psum_desc'), 'personaSummaries', avatar, t('psum_ph'), actions?.isSummaryBusy?.('persona'))}${makeBtn('persona', hasSum)}</div>
            <div class="iow-row iow-row-col">${memoBox(t('extra_note'), t('memo_pnote_desc'), 'personaNotes', avatar, t('pnote_ph'))}</div>`));
    } else {
        groups.push(`<div class="iow-row iow-row-col"><div class="iow-name">${esc(t('kind_persona'))}</div><div class="iow-desc">${esc(t('pnote_unknown'))}</div></div>`);
    }
    const char = currentChar();
    if (isGroupChat()) {
        groups.push(`<div class="iow-row iow-row-col"><div class="iow-name">${esc(t('kind_char'))}</div><div class="iow-desc">${esc(t('summary_group'))}</div></div>`);
    } else if (!char?.avatar) {
        groups.push(`<div class="iow-row iow-row-col"><div class="iow-name">${esc(t('kind_char'))}</div><div class="iow-desc">${esc(t('summary_none_char'))}</div></div>`);
    } else {
        const hasSum = hasText(s.charSummaries, char.avatar);
        const state = personState(safeSheetState('char'), hasText(s.charNotes, char.avatar)).text;
        groups.push(memoGroup('char', char.name, t('kind_char'), state, `
            <div class="iow-row iow-row-col">${memoBox(t('sheet_summary'), t('memo_summary_desc'), 'charSummaries', char.avatar, t('summary_empty_ph'), actions?.isSummaryBusy?.('char'))}${makeBtn('char', hasSum)}</div>
            <div class="iow-row iow-row-col">${memoBox(t('extra_note'), t('cnote_desc'), 'charNotes', char.avatar, t('cnote_ph'))}</div>`));
    }
    return `${header(t('memo_title'), { back: true, gear: false })}
        <div class="iow-body iow-settings">
        <div class="iow-desc" style="margin:6px 4px 2px">${esc(t('memo_saved'))}</div>
        ${groups.join('')}
        </div>`;
}

// ---------- review notes ----------

function notesTotal() {
    return (cachedNotes()?.items || []).filter(it => NOTE_TYPES.includes(it.type)).length;
}

/** Read the list from the server, then redraw if a screen that shows it is open (not while typing). */
function loadNotes() {
    if (!cachedNotes()) notesState = 'loading';
    refreshNotes().then(d => {
        notesState = d ? 'idle' : 'failed';
        if (!panel || !(view === 'notes' || view === 'settings')) return;
        if (panel.contains(document.activeElement) && document.activeElement.matches('input, textarea, select')) return;
        render();
    });
}

/** Languages in the list, newest first. */
function noteLangs(items) {
    const seen = [];
    for (const it of items) if (!seen.includes(it.lang)) seen.push(it.lang);
    return seen;
}

function shownLang(items) {
    const langs = noteLangs(items);
    if (langs.includes(noteLang)) return noteLang;
    const now = targetLanguageName();
    return langs.includes(now) ? now : (langs[0] ?? '');
}

function noteDate(time) {
    const d = new Date(time);
    if (Number.isNaN(d.getTime()) || !time) return '';
    if (getLanguage() === 'ko') return `${d.getMonth() + 1}/${d.getDate()}`;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function noteRow(it) {
    const ctx = it.before || it.after
        ? `<div class="iow-note-ctx">${esc(it.before)}<mark>${esc(it.to)}</mark>${esc(it.after)}</div>` : '';
    const meta = [noteDate(it.time), it.char].filter(Boolean).join(' · ');
    return `<div class="iow-fix iow-note">
            <span class="iow-fix-mark" aria-label="${esc(t(`fix_${it.type}`))}">${FIX_MARKS[it.type] || '•'}</span>
            <div class="iow-row-text">
                <div class="iow-fix-line">${fixWords(it)}${it.count > 1 ? ` <span class="iow-count">×${it.count}</span>` : ''}</div>
                ${ctx}
                <div class="iow-desc${it.why ? '' : ' iow-note-noreason'}">${esc(it.why || t('notes_no_reason'))}</div>
                ${meta ? `<div class="iow-note-meta">${esc(meta)}</div>` : ''}
            </div>
        </div>`;
}

/** The notes of the language shown, filtered by kind. */
function notesShown() {
    const all = cachedNotes()?.items || [];
    const lang = shownLang(all);
    const inLang = all.filter(it => it.lang === lang && NOTE_TYPES.includes(it.type));
    return { all, lang, inLang, list: noteType === 'all' ? inLang : inLang.filter(it => it.type === noteType) };
}

/** Quick settings → Review notes: 🔴 and 🟡 fixes from sent corrections, the same on phone and PC. */
function renderNotes() {
    const { all, lang, inLang, list } = notesShown();
    const langs = noteLangs(all);
    const n = k => inLang.filter(it => it.type === k).length;
    // 💬 gets its own tab only once there are tone notes.
    const kinds = [['all', t('notes_all', { n: inLang.length })], ['error', t('notes_error', { n: n('error') })], ['awkward', t('notes_awkward', { n: n('awkward') })]];
    if (n('tone') || noteType === 'tone') kinds.push(['tone', t('notes_tone', { n: n('tone') })]);
    // Four tabs do not fit the words on a phone: then the kinds show as mark + count.
    const short = kinds.length > 3;
    const seg = `<div class="iow-seg iow-seg-${kinds.length}" role="radiogroup">${kinds
        .map(([v, label]) => `<button type="button" role="radio" aria-checked="${noteType === v}" class="${noteType === v ? 'on' : ''}" data-notetype="${v}" aria-label="${esc(label)}">${esc(short && v !== 'all' ? `${FIX_MARKS[v]} ${n(v)}` : label)}</button>`).join('')}</div>`;
    const langPick = langs.length > 1
        ? `<select class="iow-select iow-note-lang" data-notelang aria-label="${esc(t('notes_lang'))}">${langs.map(l => `<option value="${esc(l)}"${l === lang ? ' selected' : ''}>${esc(l || '—')}</option>`).join('')}</select>` : '';
    let main;
    if (!cachedNotes() && notesState === 'loading') main = `<div class="iow-note-empty"><div class="iow-desc">${esc(t('notes_loading'))}</div></div>`;
    else if (!cachedNotes() && notesState === 'failed') main = `<div class="iow-note-empty"><div class="iow-desc iow-desc-warn">${esc(t('notes_load_failed'))}</div></div>`;
    else if (!all.length) main = `<div class="iow-note-empty"><div class="iow-name">${esc(t('notes_empty_title'))}</div><div class="iow-desc">${esc(t('notes_empty_desc'))}</div></div>`;
    else if (!list.length) main = `<div class="iow-note-empty"><div class="iow-desc">${esc(t('notes_filter_empty'))}</div></div>`;
    else main = list.map(noteRow).join('');
    const none = !all.length;
    if (!cachedNotes()) return `${header(t('qs_notes'), { back: true, gear: false })}<div class="iow-body iow-settings">${main}</div>`;
    return `${header(t('qs_notes'), { back: true, gear: false })}
        <div class="iow-body iow-settings">
            <div class="iow-row iow-row-col iow-note-filters">
                ${seg}
                <div class="iow-note-sub"><div class="iow-desc iow-ellipsis">${esc(t('notes_merge_hint'))}</div>${langPick}</div>
            </div>
            ${main}
            <div class="iow-note-foot">
                <div class="iow-desc">${esc(t('notes_count', { n: all.length, max: NOTE_LIMIT }))}</div>
                <div class="iow-btns iow-btns-2">
                    <button type="button" class="iow-btn-main" data-act="exportNotes"${none || !list.length ? ' disabled' : ''}>${esc(t('notes_export'))}</button>
                    <button type="button" class="iow-btn-main iow-btn-danger" data-act="clearNotes"${none ? ' disabled' : ''}>${esc(t('notes_clear'))}</button>
                </div>
            </div>
        </div>`;
}

/** Save the notes shown (this language and kind) as a text file. */
function exportNotes() {
    const { lang, list } = notesShown();
    if (!list.length) return;
    const text = notesAsText(list, { title: t('notes_export_title', { lang: lang || '—' }), dateOf: noteDate, noReason: t('notes_no_reason') });
    try {
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `review-notes-${String(lang || 'notes').replace(/[^\w-]+/g, '_')}.txt`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) {
        console.warn('[In Other Words] export', e);
        toast('error', t('notes_export_failed'));
    }
}

async function clearAllNotes() {
    const n = notesTotal();
    if (!n) return;
    const ok = await confirmPopup(t('notes_clear_confirm', { n }));
    if (!ok) return;
    const saved = await clearNotes();
    if (saved) toast('success', t('notes_cleared'));
    else toast('error', t('notes_save_failed'));
    if (panel && view === 'notes') render();
}

function renderFailed() {
    return `${header(t('failed_title'))}
        <div class="iow-body">
        <div class="iow-fail">${esc(data.lastError || '')}</div>
        <div class="iow-desc">${esc(t('failed_kept'))}</div>
        <div class="iow-btns iow-btns-2">
            <button type="button" class="iow-btn-main" data-act="retry">${esc(t('btn_retranslate'))}</button>
            <button type="button" class="iow-btn-main" data-act="viewsent">${esc(t('btn_view_sent'))}</button>
        </div>
        </div>`;
}

function renderSettings() {
    const s = getSettings();
    const lorenotesOn = s.useLorebook || s.useNotes;
    const hasBack = Boolean(data.lastRun) || Boolean(data.lastError);
    return `${header(t('panel_settings'), { back: hasBack, gear: false })}
    <div class="iow-body iow-settings">
        <div class="iow-row iow-row-col">
            <div class="iow-desc iow-ellipsis">${esc(data.lastRun ? (isOtherRoom(data.lastRun) ? t('qs_last_other') + ' ' : '') + data.lastRun.result : t('qs_last_none'))}</div>
            <div class="iow-pair">
                <button type="button" class="iow-btn-sub" data-act="showLast"${data.lastRun ? '' : ' disabled'}>${esc(t('qs_last'))}</button>
                <button type="button" class="iow-btn-sub" data-act="openNotes">${esc(t('qs_notes'))}${notesTotal() ? ` <span class="iow-count">${notesTotal()}</span>` : ''}</button>
            </div>
        </div>
        <div class="iow-cap">${esc(t('qs_cap_translation'))}</div>
        <div class="iow-card">
            <div class="iow-row"><div class="iow-row-text"><div class="iow-name">${esc(t('set_target'))}</div></div>${select('targetLanguage', languageOptions(s), s.targetLanguage, t('set_target'))}</div>
            ${s.targetLanguage === '__custom' ? `<div class="iow-row"><input type="text" class="iow-input" data-set="customTarget" value="${esc(s.customTarget)}" placeholder="${esc(t('set_target_custom_ph'))}" aria-label="${esc(t('set_target_custom'))}"></div>` : ''}
            <div class="iow-row iow-row-col"><div class="iow-name">${esc(t('mode'))}</div>
                ${modeSeg(s.mode, 'data-seg="mode" data-val')}
                <div class="iow-desc">${esc(t('mode_set_desc'))}</div>
            </div>
            ${s.mode === 'auto' ? `<div class="iow-row"><div class="iow-row-text"><div class="iow-name">${esc(t('set_auto_mode'))}</div><div class="iow-desc">${esc(t('set_auto_mode_desc'))}</div></div>${select('autoMode', [{ value: 'interpret', label: t('mode_interpret') }, { value: 'translate', label: t('mode_translate') }], s.autoMode, t('set_auto_mode'))}</div>` : ''}
            ${s.mode === 'auto' || s.mode === 'correct' ? `<div class="iow-row iow-row-col"><div class="iow-name">${esc(t('set_strength'))}</div>
                ${strengthSeg(s.correctStrength, 'data-seg="correctStrength" data-val')}
                <div class="iow-desc">${esc(t(`strength_set_desc_${s.correctStrength}`))}</div>
            </div>
            ${sw('studyMode', s.studyMode, 'set_study', 'set_study_desc')}` : ''}
            ${styleRow(s)}
            <div class="iow-row"><div class="iow-row-text"><div class="iow-name">${esc(t('set_profile'))}</div><div class="iow-desc">${esc(t('set_profile_desc'))}</div></div>${select('profileId', profileOptions(s), s.profileId, t('set_profile'))}</div>
            <div class="iow-row iow-row-col"><div class="iow-name">${esc(t('set_after'))}</div>
                <div class="iow-seg" role="radiogroup">
                    <button type="button" role="radio" aria-checked="${s.afterTranslate === 'input'}" class="${s.afterTranslate === 'input' ? 'on' : ''}" data-seg="afterTranslate" data-val="input">${esc(t('after_input'))}</button>
                    <button type="button" role="radio" aria-checked="${s.afterTranslate === 'send'}" class="${s.afterTranslate === 'send' ? 'on' : ''}" data-seg="afterTranslate" data-val="send">${esc(t('after_send'))}</button>
                </div>
                <div class="iow-desc">${esc(t('after_desc'))}</div>
            </div>
            <div class="iow-row iow-row-col"><div class="iow-name">${esc(t('set_quotes'))}</div>
                <div class="iow-seg iow-seg-3" role="radiogroup">${segButtons(['keep', 'source', 'always'], s.quoteMode, 'data-seg="quoteMode" data-val', v => t(`quotes_${v}`))}</div>
                <div class="iow-desc">${esc(t(`quotes_desc_${s.quoteMode}`))}</div>
            </div>
        </div>
        <div class="iow-cap">${esc(t('qs_cap_refs'))}</div>
        <div class="iow-card">
            ${sw('usePersona', s.usePersona, 'set_persona', 'set_persona_desc')}
            ${personaNoteRow(s)}
            ${sw('useCharSummary', s.useCharSummary, 'set_char', 'set_char_desc')}
            ${summaryRow(s)}
            ${sw('useLoreNotes', lorenotesOn, 'set_lorenotes', 'set_lorenotes_desc', { n: s.maxEntries })}
            <div class="iow-row"><div class="iow-row-text"><div class="iow-name">${esc(t('set_recent'))}</div><div class="iow-desc">${esc(t('set_recent_desc'))}</div></div>
                <div class="iow-stepper">
                    <button type="button" data-step="recentTurns" data-d="-1" aria-label="${esc(t('fewer'))}">−</button>
                    <span>${s.recentTurns}</span>
                    <button type="button" data-step="recentTurns" data-d="1" aria-label="${esc(t('more'))}">+</button>
                </div>
            </div>
        </div>
        <div class="iow-cap">${esc(t('qs_cap_display'))}</div>
        <div class="iow-card">
            ${sw('showButton', s.showButton, 'set_show_button', 'qs_show_button_desc')}
            <div class="iow-row iow-row-col"><div class="iow-name">${esc(t('set_orig'))}</div>
                <div class="iow-seg iow-seg-3" role="radiogroup">${segButtons(['off', 'line', 'fold'], s.origShow, 'data-seg="origShow" data-val', v => t(`orig_${v}`))}</div>
                <div class="iow-desc">${esc(t('set_orig_desc'))}</div>
            </div>
            ${s.origShow !== 'off' ? sw('origCorrect', s.origCorrect, 'set_orig_correct', 'set_orig_correct_desc') : ''}
            <div class="iow-row"><div class="iow-row-text"><div class="iow-name">${esc(t('set_language'))}</div></div>${select('uiLanguage', [{ value: 'auto', label: t('lang_auto') }, { value: 'en', label: 'English' }, { value: 'ko', label: '한국어' }], s.uiLanguage, t('set_language'))}</div>
        </div>
        <div class="iow-foot">${esc(t('qs_footer'))}<br>${esc(t('version', { v: VERSION }))}</div>
    </div>`;
}

function render() {
    if (!panel) return;
    panel.classList.toggle('iow-dark', isDarkTheme());
    panel.classList.toggle('iow-light', !isDarkTheme());
    const scroll = panel.querySelector('.iow-body')?.scrollTop || 0;
    let html;
    if (view === 'settings') html = renderSettings();
    else if (view === 'memo') html = renderMemo();
    else if (view === 'notes') html = renderNotes();
    else if (view === 'failed') html = renderFailed();
    else html = renderRefs();
    panel.innerHTML = html;
    const body = panel.querySelector('.iow-body');
    if (body) body.scrollTop = scroll;
    placePanel();
}

function applySetting(key, value) {
    const s = getSettings();
    if (key === 'useLoreNotes') {
        s.useLorebook = value;
        s.useNotes = value;
    } else if (key === 'stylePreset') {
        if (!setRoomStyle(value, s)) return; // remembered per chat
    } else {
        s[key] = value;
    }
    if (key === 'uiLanguage') setLanguage(value);
    saveSettings();
    notifySettingsChanged('panel');
}

function onPanelClick(e) {
    const el = e.target.closest('button');
    if (!el || !panel.contains(el)) return;
    const s = getSettings();
    if (el.dataset.act) {
        const act = el.dataset.act;
        if (act === 'close') return closePanel();
        if (act === 'settings') { prevView = view; view = 'settings'; return render(); }
        if (act === 'back') {
            if (view === 'memo' || view === 'notes') view = 'settings';
            else view = prevView === 'settings' || prevView === 'memo' ? 'refs' : prevView;
            return render();
        }
        // Quick settings → Edit opens the notes inside the panel (the Extensions panel keeps its own boxes).
        if (act === 'openMemo') {
            // The group whose Edit was pressed opens unfolded; the other keeps how it was.
            memoOpen[el.dataset.which === 'char' ? 'char' : 'persona'] = true;
            view = 'memo';
            render();
            const body = panel.querySelector('.iow-body');
            if (body) body.scrollTop = 0;
            return;
        }
        if (act === 'openNotes') {
            view = 'notes';
            render();
            const body = panel.querySelector('.iow-body');
            if (body) body.scrollTop = 0;
            loadNotes();
            return;
        }
        if (act === 'styleNew') { styleDraft = { id: '', name: '', text: '' }; render(); return focusStyleDraft(); }
        if (act === 'styleEdit') {
            const p = s.stylePresets.find(x => x.id === roomStyleId(s));
            if (!p) return;
            styleDraft = { id: p.id, name: p.name || '', text: p.text || '' };
            render();
            return focusStyleDraft();
        }
        if (act === 'styleCancel') { styleDraft = null; return render(); }
        if (act === 'styleSave') return saveStyleDraft();
        if (act === 'exportNotes') return exportNotes();
        if (act === 'clearNotes') return clearAllNotes();
        if (act === 'showLast') {
            if (!data.lastRun) return;
            prevView = 'settings';
            view = 'refs';
            return render();
        }
        return actions?.[act]?.(el.dataset);
    }
    if (el.dataset.notetype) {
        noteType = NOTE_TYPES.includes(el.dataset.notetype) ? el.dataset.notetype : 'all';
        return render();
    }
    if (el.dataset.fixfold !== undefined) {
        fixesOpen = !fixesOpen;
        return render();
    }
    if (el.dataset.fold) {
        memoOpen[el.dataset.fold] = !memoOpen[el.dataset.fold];
        return render();
    }
    if (el.dataset.set && el.classList.contains('iow-switch')) {
        const key = el.dataset.set;
        const on = key === 'useLoreNotes' ? !(s.useLorebook || s.useNotes) : !s[key];
        applySetting(key, on);
        return render();
    }
    if (el.dataset.seg) {
        applySetting(el.dataset.seg, el.dataset.val);
        return render();
    }
    if (el.dataset.step) {
        const key = el.dataset.step;
        applySetting(key, clampInt(Number(s[key]) + Number(el.dataset.d), 0, 10, s[key]));
        return render();
    }
}

function onPanelChange(e) {
    const el = e.target;
    if (el.matches('select[data-notelang]')) {
        noteLang = el.value;
        render();
        return;
    }
    if (el.matches('select[data-style]')) {
        actions?.pickStyle?.(el.value);
        return;
    }
    if (el.matches('select[data-set]')) {
        applySetting(el.dataset.set, el.value);
        render();
    }
}

function onPanelKey(e) {
    // Enter in the one-time instruction box redoes the message with it.
    if (e.key === 'Enter' && !e.isComposing && e.target.matches?.('input[data-instr]')) {
        e.preventDefault();
        e.stopPropagation();
        actions?.retranslate?.();
    }
}

function onPanelInput(e) {
    const el = e.target;
    if (el.matches('[data-style-draft]')) {
        // Only the draft changes while typing; nothing is saved or redrawn until Save.
        if (styleDraft) styleDraft[el.dataset.styleDraft === 'text' ? 'text' : 'name'] = el.value;
        return;
    }
    if (el.matches('input[data-instr]')) {
        actions?.setInstruction?.(el.value);
        // the "from ::" badge no longer fits once the box is edited
        el.closest('.iow-row')?.querySelector('.iow-badge')?.remove();
        panel.querySelector('button[data-act="retranslate"]')?.classList.toggle('iow-btn-go', redoPending(data.lastRun));
        return;
    }
    if (el.matches('input[data-set]')) {
        applySetting(el.dataset.set, el.value);
        return;
    }
    if (el.matches('textarea[data-memo]')) {
        // Saved as typed, into the same place the Extensions panel uses. The panel is not redrawn (keeps the caret).
        const s = getSettings();
        if (!MEMO_STORES.includes(el.dataset.memo)) return;
        const store = s[el.dataset.memo];
        const key = el.dataset.key;
        if (!key) return;
        // Hand edits keep the sheet fingerprint of a loaded or made summary (the sheet itself did not change).
        if (el.value.trim()) store[key] = { ...store[key], text: el.value, updated: Date.now() };
        else delete store[key];
        saveSettings();
        notifySettingsChanged('panel');
    }
}
