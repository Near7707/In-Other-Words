import { t, setLanguage } from './i18n.js';
import { getSettings, saveSettings, notifySettingsChanged, TARGET_LANGUAGES, getProfiles, VERSION, clampInt } from './settings.js';
import { esc, isDarkTheme } from './util.js';
import { getCurrentCharacter, isGroupChat } from './refs.js';

const ICON_GEAR = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"></path></svg>';
const ICON_CLOSE = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg>';
const ICON_BACK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M15 5l-7 7 7 7"></path></svg>';
const ICON_CHECK = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" aria-hidden="true"><path d="M5 12l5 5L20 7"></path></svg>';

let panel = null;
let view = 'refs'; // 'refs' | 'failed' | 'settings'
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
        document.body.appendChild(panel);
        window.addEventListener('resize', placePanel);
        window.visualViewport?.addEventListener('resize', placePanel);
        const form = document.getElementById('form_sheld');
        if (form && 'ResizeObserver' in window) {
            resizeObs = new ResizeObserver(() => placePanel());
            resizeObs.observe(form);
        }
    }
    if (which === 'settings' && view !== 'settings') prevView = view === 'settings' ? 'refs' : view;
    view = which;
    render();
}

export function closePanel() {
    if (!panel) return;
    panel.remove();
    panel = null;
    window.removeEventListener('resize', placePanel);
    window.visualViewport?.removeEventListener('resize', placePanel);
    resizeObs?.disconnect();
    resizeObs = null;
}

export function refreshPanel(payload) {
    if (payload) data = { ...data, ...payload };
    if (panel) render();
}

/** Bottom edge of SillyTavern's top icon bar, so the panel never slides under it. */
function topLimit() {
    let bottom = 0;
    for (const id of ['top-bar', 'top-settings-holder']) {
        const r = document.getElementById(id)?.getBoundingClientRect();
        if (r && r.height > 0 && r.top < window.innerHeight / 2) bottom = Math.max(bottom, r.bottom);
    }
    return bottom;
}

function placePanel() {
    if (!panel) return;
    const form = document.getElementById('form_sheld');
    const sheld = document.getElementById('sheld') || document.body;
    const vw = window.innerWidth;
    const sRect = sheld.getBoundingClientRect();
    const fRect = form ? form.getBoundingClientRect() : { top: window.innerHeight };
    const width = Math.min(440, Math.max(260, (sRect.width || vw) - 20));
    let left = (sRect.left || 0) + ((sRect.width || vw) - width) / 2;
    left = Math.max(6, Math.min(left, vw - width - 6));
    const bottomGap = Math.max(8, window.innerHeight - fRect.top + 8);
    const maxH = Math.max(160, fRect.top - 8 - topLimit() - 8);
    panel.style.setProperty('width', `${width}px`, 'important');
    panel.style.setProperty('left', `${left}px`, 'important');
    panel.style.setProperty('bottom', `${bottomGap}px`, 'important');
    panel.style.setProperty('max-height', `${maxH}px`, 'important');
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
    if (refs.persona) people.push(refs.persona.text ? t('ref_persona_full', { name: refs.persona.name }) : t('ref_persona_none'));
    if (refs.character) people.push(t(refs.character.kind === 'summary' ? 'ref_char_summary' : 'ref_char_excerpt', { name: refs.character.name }));
    if (refs.group) people.push(t('t_group_no_summary'));
    const lore = refs.entries.map(e => (e.hit ? `${e.title} (${t('ref_keyword', { k: e.hit })})` : e.title)).join(' · ');
    const turns = Math.ceil(refs.recent.length / 2);
    return `${header(t('panel_title'))}
        <div class="iow-body">
        ${refRow(Boolean(refs.persona || refs.character), t(refs.group ? 'row_people_group' : 'row_people'), people.join(' · ') || t('ref_off'))}
        ${refRow(refs.entries.length > 0, refs.entries.length ? t('row_lore', { n: refs.entries.length }) : t('row_lore_none'), lore || '—')}
        ${refRow(turns > 0, t('row_recent', { n: turns }), tokens ? t('row_tokens', { n: Number(tokens).toLocaleString() }) : '—')}
        <div class="iow-btns">
            <button type="button" class="iow-btn-main" data-act="retranslate">${esc(t('btn_retranslate'))}</button>
            <button type="button" class="iow-btn-main" data-act="undo">${esc(t('btn_undo'))}</button>
            <button type="button" class="iow-btn-main" data-act="viewsent">${esc(t('btn_view_sent'))}</button>
        </div>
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
        <button type="button" class="iow-btn-sub" data-act="makeSummary"${busy ? ' disabled' : ''}>${esc(label)}</button>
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
        <div class="iow-cap">${esc(t('qs_cap_translation'))}</div>
        <div class="iow-card">
            <div class="iow-row"><div class="iow-row-text"><div class="iow-name">${esc(t('set_target'))}</div></div>${select('targetLanguage', languageOptions(s), s.targetLanguage, t('set_target'))}</div>
            ${s.targetLanguage === '__custom' ? `<div class="iow-row"><input type="text" class="iow-input" data-set="customTarget" value="${esc(s.customTarget)}" placeholder="${esc(t('set_target_custom'))}" aria-label="${esc(t('set_target_custom'))}"></div>` : ''}
            <div class="iow-row"><div class="iow-row-text"><div class="iow-name">${esc(t('set_profile'))}</div><div class="iow-desc">${esc(t('set_profile_desc'))}</div></div>${select('profileId', profileOptions(s), s.profileId, t('set_profile'))}</div>
            <div class="iow-row iow-row-col"><div class="iow-name">${esc(t('set_after'))}</div>
                <div class="iow-seg" role="radiogroup">
                    <button type="button" role="radio" aria-checked="${s.afterTranslate === 'input'}" class="${s.afterTranslate === 'input' ? 'on' : ''}" data-seg="afterTranslate" data-val="input">${esc(t('after_input'))}</button>
                    <button type="button" role="radio" aria-checked="${s.afterTranslate === 'send'}" class="${s.afterTranslate === 'send' ? 'on' : ''}" data-seg="afterTranslate" data-val="send">${esc(t('after_send'))}</button>
                </div>
            </div>
        </div>
        <div class="iow-cap">${esc(t('qs_cap_refs'))}</div>
        <div class="iow-card">
            ${sw('usePersona', s.usePersona, 'set_persona', 'set_persona_desc')}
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
        if (act === 'back') { view = prevView === 'settings' ? 'refs' : prevView; return render(); }
        return actions?.[act]?.();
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
    if (el.matches('select[data-set]')) {
        applySetting(el.dataset.set, el.value);
        render();
    }
}

function onPanelInput(e) {
    const el = e.target;
    if (el.matches('input[data-set]')) {
        applySetting(el.dataset.set, el.value);
    }
}
