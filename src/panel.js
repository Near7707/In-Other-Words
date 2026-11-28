import { t, setLanguage } from './i18n.js';
import { getSettings, saveSettings, notifySettingsChanged, TARGET_LANGUAGES, getProfiles, VERSION, clampInt, instructionMark } from './settings.js';
import { currentRoomKey, currentPersonaAvatar } from './store.js';
import { esc, isDarkTheme, visibleArea, rectToFixed, inputTopFixed, toast, safeBottom } from './util.js';
import { getCurrentCharacter, isGroupChat } from './refs.js';

const ICON_GEAR = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"></path></svg>';
const ICON_CLOSE = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg>';
const ICON_BACK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M15 5l-7 7 7 7"></path></svg>';
const ICON_CHECK = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" aria-hidden="true"><path d="M5 12l5 5L20 7"></path></svg>';

let panel = null;
let view = 'refs'; // 'refs' | 'failed' | 'settings' | 'memo'
let prevView = 'refs';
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
        panel.addEventListener('focusin', onPanelFocus);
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
}

export function closePanel() {
    if (!panel) return;
    panel.remove();
    panel = null;
    focusTimers.forEach(clearTimeout);
    focusTimers = [];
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
    if (isWideScreen() && (view === 'settings' || view === 'memo')) {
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
 * iPhone: with the keyboard up the panel shrinks to the space above it, and Safari does not
 * scroll a fixed panel's content to the focused box (a finger swipe may not either).
 * So the body is scrolled here, by our own numbers, until the box sits at the bottom of the panel.
 */
function keepFieldInView() {
    const el = document.activeElement;
    if (!panel || !(el instanceof HTMLElement) || !panel.contains(el) || !el.matches('input, textarea')) return;
    const body = panel.querySelector('.iow-body');
    if (!body || !body.contains(el)) return;
    const top = el.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop;
    // A box taller than the room left: show its top, where typing starts.
    if (el.offsetHeight + 20 > body.clientHeight) {
        body.scrollTop = Math.max(0, top - 8);
        return;
    }
    const bottom = top + el.offsetHeight + 12;
    if (bottom > body.scrollTop + body.clientHeight) body.scrollTop = bottom - body.clientHeight;
    else if (top - 8 < body.scrollTop) body.scrollTop = Math.max(0, top - 8);
}

let focusTimers = [];
function onPanelFocus(e) {
    if (!e.target?.matches?.('input, textarea')) return;
    // the keyboard slides up over about half a second; place again as it settles
    focusTimers.forEach(clearTimeout);
    focusTimers = [0, 250, 500, 800].map(ms => setTimeout(placePanel, ms));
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

function select(key, options, value, label) {
    const opts = options.map(o => `<option value="${esc(o.value)}"${o.value === value ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
    return `<select class="iow-select" data-set="${key}" aria-label="${esc(label)}">${opts}</select>`;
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
    if (refs.persona) people.push(refs.persona.has ? t('ref_persona_full', { name: refs.persona.name }) : t('ref_persona_none'));
    if (refs.personaNote) people.push(t('ref_persona_note'));
    if (refs.character) people.push(t(refs.character.kind === 'summary' ? 'ref_char_summary' : 'ref_char_excerpt', { name: refs.character.name }));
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
    return `${header(t(past ? 'past_title' : 'panel_title'))}
        <div class="iow-body">
        ${pastRows}
        ${elsewhere ? '' : modeBlock(run)}
        ${elsewhere ? '' : styleBlock(run)}
        ${refRow(Boolean(refs.persona || refs.character || refs.personaNote), t(refs.group ? 'row_people_group' : 'row_people'), people.join(' · ') || t('ref_off'))}
        ${refRow(refs.entries.length > 0, refs.entries.length ? t('row_lore', { n: refs.entries.length }) : t('row_lore_none'), lore || '—')}
        ${refRow(turns > 0, t('row_recent', { n: turns }), tokens ? t('row_tokens', { n: Number(tokens).toLocaleString() }) : '—')}
        ${elsewhere ? '' : instructionBlock(run)}
        ${blocked ? `<div class="iow-desc" style="margin-top:8px">${esc(t(elsewhere ? 'past_other_blocked' : 'past_need_empty'))}</div>` : ''}
        <div class="iow-btns">
            <button type="button" class="iow-btn-main${redoPending(run) && !blocked ? ' iow-btn-go' : ''}" data-act="retranslate"${dis}>${esc(t('btn_retranslate'))}</button>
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
    const changed = (s.stylePreset || '') !== (run.styleId || '');
    const note = changed
        ? `<div class="iow-desc iow-desc-accent iow-ellipsis">${esc(t('style_picked'))}</div>`
        : `<div class="iow-desc iow-ellipsis">${esc(run.styleName ? t('style_used', { name: run.styleName }) : t('style_used_none'))}</div>`;
    const opts = styleOptions(s).map(o => `<option value="${esc(o.value)}"${o.value === (s.stylePreset || '') ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
    return `<div class="iow-row iow-row-col">
        <div class="iow-row iow-row-flat"><div class="iow-row-text"><div class="iow-name">${esc(t('style'))}</div></div><select class="iow-select" data-style aria-label="${esc(t('style'))}">${opts}</select></div>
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
    return t(mode === 'interpret' ? 'mode_interpret' : mode === 'translate' ? 'mode_translate' : 'mode_auto');
}

function modeSeg(current, attr) {
    return `<div class="iow-seg iow-seg-3" role="radiogroup">${['auto', 'translate', 'interpret'].map(m =>
        `<button type="button" role="radio" aria-checked="${m === current}" class="${m === current ? 'on' : ''}" ${attr}="${m}">${esc(modeName(m))}</button>`).join('')}</div>`;
}

/** Mode buttons in the confirm panel: another mode redoes this message that way. */
function modeBlock(run) {
    const current = run.pickedMode ?? (run.how === 'auto' ? 'auto' : run.mode);
    const key = run.how === 'auto' ? 'mode_used_auto' : run.how === 'once' ? 'mode_used_once' : 'mode_used_fixed';
    const used = t(key, { mode: modeName(run.mode) });
    // One line until a mode is picked; then the picked line shows under it.
    const note = run.pickedMode
        ? `<div class="iow-desc">${esc(used)}</div><div class="iow-desc iow-desc-accent">${esc(t('mode_picked', { mode: modeName(run.pickedMode) }))}</div>`
        : `<div class="iow-desc iow-ellipsis">${esc(`${used} · ${t('mode_pick_hint_short')}`)}</div>`;
    return `<div class="iow-row iow-row-col">
        <div class="iow-name">${esc(t('mode'))}</div>
        ${modeSeg(current, 'data-act="pickMode" data-val')}
        <div>${note}</div>
    </div>`;
}

/** Something was changed in the panel that only takes effect after Redo. */
function redoPending(run) {
    if (!run) return false;
    const styleChanged = (getSettings().stylePreset || '') !== (run.styleId || '');
    return Boolean(run.pickedMode) || styleChanged || String(run.instruction ?? '').trim() !== String(run.usedInstruction ?? '').trim();
}

function instructionBlock(run) {
    const badge = run.instructionFromText ? `<span class="iow-badge">${esc(t('instr_from_text', { mark: instructionMark() }))}</span>` : '';
    return `<div class="iow-row iow-row-col">
        <div class="iow-name-line"><div class="iow-name">${esc(t('instr'))}</div>${badge}</div>
        <input type="text" class="iow-input" data-instr value="${esc(run.instruction || '')}" placeholder="${esc(t('instr_ph'))}" aria-label="${esc(t('instr'))}" enterkeyhint="go">
    </div>`;
}

function summaryRow(s) {
    let char = null;
    try {
        if (isGroupChat()) return '';
        char = getCurrentCharacter();
    } catch {
        return '';
    }
    if (!char?.avatar) return '';
    const has = Boolean(s.charSummaries?.[char.avatar]?.text?.trim());
    const busy = Boolean(actions?.isSummaryBusy?.());
    const label = busy ? t('summary_making') : t(has ? 'btn_remake_summary' : 'btn_make_summary');
    return `<div class="iow-row">
        <div class="iow-row-text"><div class="iow-desc iow-ellipsis">${esc(t(has ? 'qs_summary_have' : 'qs_summary_none', { name: char.name }))}</div></div>
        <div class="iow-row-btns">
            <button type="button" class="iow-btn-sub" data-act="openSummarySettings">${esc(t('btn_edit_summary'))}</button>
            <button type="button" class="iow-btn-sub" data-act="makeSummary"${busy ? ' disabled' : ''}>${esc(label)}</button>
        </div>
    </div>`;
}

/** Quick settings: the note for the persona in use, with a shortcut to edit it. */
function personaNoteRow(s) {
    const avatar = currentPersonaAvatar();
    if (!avatar) return '';
    let name = '';
    try { name = SillyTavern.getContext().name1 || ''; } catch { /* ignore */ }
    const has = Boolean(String(s.personaNotes?.[avatar]?.text || '').trim());
    return `<div class="iow-row">
        <div class="iow-row-text"><div class="iow-desc iow-ellipsis">${esc(t(has ? 'qs_pnote_have' : 'qs_pnote_none', { name }))}</div></div>
        <div class="iow-row-btns"><button type="button" class="iow-btn-sub" data-act="openPersonaNote">${esc(t('btn_edit_summary'))}</button></div>
    </div>`;
}

/** Quick settings: pick the speaking style for the scene. */
function styleRow(s) {
    const empty = !s.stylePresets.length;
    return `<div class="iow-row"><div class="iow-row-text"><div class="iow-name">${esc(t('style'))}</div><div class="iow-desc">${esc(t(empty ? 'style_desc_empty' : 'style_desc'))}</div></div>
        ${empty
        ? `<div class="iow-row-btns"><button type="button" class="iow-btn-sub" data-act="openStyleSettings">${esc(t('btn_make_style'))}</button></div>`
        : select('stylePreset', styleOptions(s), s.stylePreset || '', t('style'))}
    </div>`;
}

/** Quick settings → Edit: the persona note and character summary, edited right in the panel. */
function renderMemo() {
    const s = getSettings();
    let ctxName = '';
    try { ctxName = SillyTavern.getContext().name1 || ''; } catch { /* ignore */ }
    const avatar = currentPersonaAvatar();
    const pnote = avatar
        ? `<div class="iow-name">${esc(t('memo_pnote', { name: ctxName }))}</div>
            <div class="iow-desc">${esc(t('memo_pnote_desc'))}</div>
            <textarea class="iow-textarea" rows="6" data-memo="persona" data-key="${esc(avatar)}" placeholder="${esc(t('pnote_ph'))}" aria-label="${esc(t('sec_pnote'))}">${esc(s.personaNotes[avatar]?.text || '')}</textarea>`
        : `<div class="iow-name">${esc(t('sec_pnote'))}</div><div class="iow-desc">${esc(t('pnote_unknown'))}</div>`;
    let summary;
    let char = null;
    try { char = isGroupChat() ? null : getCurrentCharacter(); } catch { char = null; }
    if (isGroupChat()) {
        summary = `<div class="iow-name">${esc(t('sec_summary'))}</div><div class="iow-desc">${esc(t('summary_group'))}</div>`;
    } else if (!char?.avatar) {
        summary = `<div class="iow-name">${esc(t('sec_summary'))}</div><div class="iow-desc">${esc(t('summary_none_char'))}</div>`;
    } else {
        const busy = Boolean(actions?.isSummaryBusy?.());
        const has = Boolean(String(s.charSummaries[char.avatar]?.text || '').trim());
        summary = `<div class="iow-name">${esc(t('memo_summary', { name: char.name }))}</div>
            <div class="iow-desc">${esc(t('memo_summary_desc'))}</div>
            <textarea class="iow-textarea" rows="6" data-memo="summary" data-key="${esc(char.avatar)}" placeholder="${esc(t('summary_empty_ph'))}" aria-label="${esc(t('sec_summary'))}"${busy ? ' readonly' : ''}>${esc(s.charSummaries[char.avatar]?.text || '')}</textarea>
            <div class="iow-btns iow-btns-1"><button type="button" class="iow-btn-main" data-act="makeSummary"${busy ? ' disabled' : ''}>${esc(busy ? t('summary_making') : t(has ? 'btn_remake_summary' : 'btn_make_summary'))}</button></div>`;
    }
    return `${header(t('memo_title'), { back: true, gear: false })}
        <div class="iow-body iow-settings">
        <div class="iow-desc" style="margin:6px 0 2px">${esc(t('memo_saved'))}</div>
        <div class="iow-row iow-row-col">${pnote}</div>
        <div class="iow-row iow-row-col">${summary}</div>
        </div>`;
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
        <div class="iow-row">
            <div class="iow-row-text"><div class="iow-desc iow-ellipsis">${esc(data.lastRun ? (isOtherRoom(data.lastRun) ? t('qs_last_other') + ' ' : '') + data.lastRun.result : t('qs_last_none'))}</div></div>
            <div class="iow-row-btns"><button type="button" class="iow-btn-sub" data-act="showLast"${data.lastRun ? '' : ' disabled'}>${esc(t('qs_last'))}</button></div>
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
            ${styleRow(s)}
            <div class="iow-row"><div class="iow-row-text"><div class="iow-name">${esc(t('set_profile'))}</div><div class="iow-desc">${esc(t('set_profile_desc'))}</div></div>${select('profileId', profileOptions(s), s.profileId, t('set_profile'))}</div>
            <div class="iow-row iow-row-col"><div class="iow-name">${esc(t('set_after'))}</div>
                <div class="iow-seg" role="radiogroup">
                    <button type="button" role="radio" aria-checked="${s.afterTranslate === 'input'}" class="${s.afterTranslate === 'input' ? 'on' : ''}" data-seg="afterTranslate" data-val="input">${esc(t('after_input'))}</button>
                    <button type="button" role="radio" aria-checked="${s.afterTranslate === 'send'}" class="${s.afterTranslate === 'send' ? 'on' : ''}" data-seg="afterTranslate" data-val="send">${esc(t('after_send'))}</button>
                </div>
                <div class="iow-desc">${esc(t('after_desc'))}</div>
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
            if (view === 'memo') view = 'settings';
            else view = prevView === 'settings' || prevView === 'memo' ? 'refs' : prevView;
            return render();
        }
        // Quick settings → Edit opens the notes inside the panel (the Extensions panel keeps its own boxes).
        if (act === 'openPersonaNote' || act === 'openSummarySettings') {
            view = 'memo';
            render();
            const body = panel.querySelector('.iow-body');
            if (body) body.scrollTop = 0;
            return;
        }
        if (act === 'showLast') {
            if (!data.lastRun) return;
            prevView = 'settings';
            view = 'refs';
            return render();
        }
        return actions?.[act]?.(el.dataset);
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
        const store = el.dataset.memo === 'persona' ? s.personaNotes : s.charSummaries;
        const key = el.dataset.key;
        if (!key) return;
        if (el.value.trim()) store[key] = { text: el.value, updated: Date.now() };
        else delete store[key];
        saveSettings();
        notifySettingsChanged('panel');
    }
}
