import { t, setLanguage } from './i18n.js';
import { getSettings, saveSettings, notifySettingsChanged, onSettingsChanged, TARGET_LANGUAGES, VERSION, clampInt, badMark, sheetLimitValue, roomStyleId, setRoomStyle, forgetRoomStyle } from './settings.js';
import { profileOptions } from './panel.js';
import { getCurrentCharacter, isGroupChat, sheetState } from './refs.js';
import { currentPersonaAvatar, currentRoomKey } from './store.js';
import { esc, confirmPopup, toast, uid, isDarkTheme } from './util.js';
import { NOTE_LIMIT } from './notes.js';
import { addStarterStyles } from './styles.js';

let root = null;
let actions = null;
let editingNoteId = null;
let editingStyleId = null;

export function initExtSettings(acts) {
    actions = acts;
    const host = document.getElementById('extensions_settings') || document.getElementById('extensions_settings2');
    if (!host || document.getElementById('iow_ext_settings')) return;
    root = document.createElement('div');
    root.id = 'iow_ext_settings';
    root.className = 'iow-ext';
    host.appendChild(root);
    root.addEventListener('change', onChange);
    root.addEventListener('input', onInput);
    root.addEventListener('click', onClick);
    onSettingsChanged(src => { if (src !== 'ext') renderExtSettings(); });
    renderExtSettings();
}

function opt(value, label, current) {
    return `<option value="${esc(value)}"${value === current ? ' selected' : ''}>${esc(label)}</option>`;
}

function check(key, on, label) {
    return `<label class="checkbox_label"><input type="checkbox" data-set="${key}"${on ? ' checked' : ''}><span>${esc(label)}</span></label>`;
}

function markWarning(mark) {
    const why = badMark(mark);
    return why ? t(why) + ' ' + t('mark_fallback') : '';
}

/** Make summary · Load sheet, then a line when the sheet gets cut or changed after the summary. */
function summaryButtons(kind, has) {
    let st = null;
    try { st = sheetState(kind); } catch { /* ignore */ }
    let hint = '';
    if (st?.stale) hint = t('sheet_changed_hint');
    else if (st?.cut) hint = t('sheet_cut_hint', { n: st.limit });
    return `<div class="iow-ext-btns">
            <div class="menu_button" data-act="makeSummary" data-kind="${kind}">${esc(has ? t('btn_remake_summary') : t('btn_make_summary'))}</div>
            <div class="menu_button" data-act="loadSheet" data-kind="${kind}">${esc(t('btn_load_sheet'))}</div>
        </div>${hint ? `<div class="iow-hint iow-warn">${esc(hint)}</div>` : ''}`;
}

function renderSummary() {
    const s = getSettings();
    if (isGroupChat()) return `<div class="iow-hint">${esc(t('summary_group'))}</div>`;
    const char = getCurrentCharacter();
    if (!char) return `<div class="iow-hint">${esc(t('summary_none_char'))}</div>`;
    const saved = s.charSummaries[char.avatar]?.text || '';
    const note = s.charNotes[char.avatar]?.text || '';
    return `<div class="iow-hint">${esc(t('summary_for', { name: char.name }))}</div>
        <label>${esc(t('sheet_summary'))}</label>
        <textarea class="text_pole textarea_compact" rows="5" data-summary="${esc(char.avatar)}" placeholder="${esc(t('summary_empty_ph'))}">${esc(saved)}</textarea>
        ${summaryButtons('char', Boolean(saved.trim()))}
        <label>${esc(t('extra_note'))}</label>
        <div class="iow-hint">${esc(t('cnote_desc'))}</div>
        <textarea class="text_pole textarea_compact" rows="3" data-cnote="${esc(char.avatar)}" placeholder="${esc(t('cnote_ph'))}">${esc(note)}</textarea>`;
}

function renderPersonaNote() {
    const s = getSettings();
    const avatar = currentPersonaAvatar();
    if (!avatar) return `<div class="iow-hint">${esc(t('pnote_unknown'))}</div>`;
    let name = '';
    try { name = SillyTavern.getContext().name1 || ''; } catch { /* ignore */ }
    const saved = s.personaNotes[avatar]?.text || '';
    const summary = s.personaSummaries[avatar]?.text || '';
    return `<div class="iow-hint">${esc(t('summary_for', { name }))}</div>
        <label>${esc(t('sheet_summary'))}</label>
        <div class="iow-hint">${esc(t('psum_desc'))}</div>
        <textarea class="text_pole textarea_compact" rows="4" data-psum="${esc(avatar)}" placeholder="${esc(t('psum_ph'))}">${esc(summary)}</textarea>
        ${summaryButtons('persona', Boolean(summary.trim()))}
        <label>${esc(t('extra_note'))}</label>
        <div class="iow-hint">${esc(t('pnote_desc'))}</div>
        <textarea class="text_pole textarea_compact" rows="4" data-pnote="${esc(avatar)}" placeholder="${esc(t('pnote_ph'))}">${esc(saved)}</textarea>`;
}

function renderStyleForm(p) {
    return `<div class="iow-note-form" data-style-form="${esc(p.id)}">
        <label>${esc(t('style_name'))}<input type="text" class="text_pole" data-sf="name" value="${esc(p.name)}" placeholder="${esc(t('style_name_ph'))}"></label>
        <label>${esc(t('style_text'))}<textarea class="text_pole textarea_compact" rows="3" data-sf="text" placeholder="${esc(t('style_text_ph'))}">${esc(p.text)}</textarea></label>
        <div class="iow-ext-btns">
            <div class="menu_button" data-act="saveStyle">${esc(t('btn_save'))}</div>
            <div class="menu_button" data-act="closeStyle">${esc(t('btn_close'))}</div>
        </div>
    </div>`;
}

function renderStyles() {
    const s = getSettings();
    const items = s.stylePresets.map(p => {
        if (p.id === editingStyleId) return renderStyleForm(p);
        return `<div class="iow-note">
            <span class="iow-note-label">${esc(p.name || '—')}</span>
            <div class="menu_button" data-act="editStyle" data-id="${esc(p.id)}">${esc(t('btn_edit'))}</div>
            <div class="menu_button" data-act="deleteStyle" data-id="${esc(p.id)}">${esc(t('btn_delete'))}</div>
        </div>`;
    }).join('');
    const newForm = editingStyleId && !s.stylePresets.some(p => p.id === editingStyleId)
        ? renderStyleForm({ id: editingStyleId, name: '', text: '' })
        : '';
    const cur = roomStyleId(s);
    const inChat = Boolean(currentRoomKey());
    const choose = [opt('', t('style_none'), cur), ...s.stylePresets.map(p => opt(p.id, p.name || '—', cur))].join('');
    return `<label>${esc(t('style_current'))}</label>
        <select class="text_pole iow-ext-select" data-set="stylePreset"${inChat ? '' : ' disabled'}>${choose}</select>
        ${inChat ? '' : `<div class="iow-hint">${esc(t('style_no_chat'))}</div>`}
        <div class="iow-notes">${items || `<div class="iow-hint">${esc(t('styles_empty'))}</div>`}${newForm}</div>
        ${editingStyleId ? '' : `<div class="iow-ext-btns">
            <div class="menu_button" data-act="addStyle">${esc(t('btn_add_style'))}</div>
            <div class="menu_button" data-act="addStarterStyles">${esc(t('btn_add_starter_styles'))}</div>
        </div>`}`;
}

function renderNoteForm(note) {
    return `<div class="iow-note-form" data-note-form="${esc(note.id)}">
        <label>${esc(t('note_name'))}<input type="text" class="text_pole" data-nf="name" value="${esc(note.name)}"></label>
        <label>${esc(t('note_term'))}<input type="text" class="text_pole" data-nf="term" value="${esc(note.term)}"></label>
        <label>${esc(t('note_what'))}<textarea class="text_pole textarea_compact" rows="2" data-nf="what">${esc(note.what)}</textarea></label>
        <label>${esc(t('note_how'))}<textarea class="text_pole textarea_compact" rows="2" data-nf="how">${esc(note.how)}</textarea></label>
        <label>${esc(t('note_keywords'))}<input type="text" class="text_pole" data-nf="keywords" value="${esc(note.keywords)}"></label>
        <div class="iow-hint">${esc(t('note_keywords_hint'))}</div>
        <div class="iow-hint iow-warn" data-kw-warn></div>
        <div class="iow-ext-btns">
            <div class="menu_button" data-act="saveNote">${esc(t('btn_save'))}</div>
            <div class="menu_button" data-act="closeNote">${esc(t('btn_close'))}</div>
        </div>
    </div>`;
}

function renderNotes() {
    const s = getSettings();
    const items = s.notes.map(n => {
        if (n.id === editingNoteId) return renderNoteForm(n);
        const label = [n.name || n.term || '—', n.keywords ? t('note_label_kw', { k: n.keywords }) : ''].filter(Boolean).join(' · ');
        return `<div class="iow-note">
            <span class="iow-note-label">${esc(label)}</span>
            <div class="menu_button" data-act="editNote" data-id="${esc(n.id)}">${esc(t('btn_edit'))}</div>
            <div class="menu_button" data-act="deleteNote" data-id="${esc(n.id)}">${esc(t('btn_delete'))}</div>
        </div>`;
    }).join('');
    const newForm = editingNoteId && !s.notes.some(n => n.id === editingNoteId)
        ? renderNoteForm({ id: editingNoteId, name: '', term: '', what: '', how: '', keywords: '' })
        : '';
    return `<div class="iow-notes">${items || `<div class="iow-hint">${esc(t('notes_empty'))}</div>`}${newForm}</div>
        ${editingNoteId ? '' : `<div class="menu_button" data-act="addNote">${esc(t('btn_add_note'))}</div>`}`;
}

export function renderExtSettings() {
    if (!root) return;
    const s = getSettings();
    const wasOpen = root.querySelector('.inline-drawer-content')?.style.display === 'block'
        || root.querySelector('.inline-drawer-icon')?.classList.contains('up');
    const langOpts = [...TARGET_LANGUAGES];
    const targetOpts = langOpts.map(l => opt(l, l, s.targetLanguage)).join('') + opt('__custom', t('set_target_custom'), s.targetLanguage);
    const profiles = profileOptions(s).map(o => opt(o.value, o.label, s.profileId)).join('');

    root.classList.toggle('iow-ext-dark', isDarkTheme());
    root.classList.toggle('iow-ext-light', !isDarkTheme());
    root.innerHTML = `<div class="inline-drawer">
        <div class="inline-drawer-toggle inline-drawer-header">
            <b>${esc(t('ext_name'))}</b>
            <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
        </div>
        <div class="inline-drawer-content">
            <h4>${esc(t('sec_translation'))}</h4>
            <label>${esc(t('set_target'))}</label>
            <select class="text_pole iow-ext-select" data-set="targetLanguage">${targetOpts}</select>
            ${s.targetLanguage === '__custom' ? `<input type="text" class="text_pole" data-set="customTarget" value="${esc(s.customTarget)}" placeholder="${esc(t('set_target_custom_ph'))}">` : ''}
            <label>${esc(t('mode'))}</label>
            <select class="text_pole iow-ext-select" data-set="mode">${opt('auto', t('mode_auto'), s.mode)}${opt('translate', t('mode_translate'), s.mode)}${opt('interpret', t('mode_interpret'), s.mode)}${opt('correct', t('mode_correct'), s.mode)}</select>
            <div class="iow-hint">${esc(t('mode_ext_desc'))}</div>
            ${s.mode === 'auto' ? `<label>${esc(t('set_auto_mode'))}</label>
            <select class="text_pole iow-ext-select" data-set="autoMode">${opt('interpret', t('mode_interpret'), s.autoMode)}${opt('translate', t('mode_translate'), s.autoMode)}</select>` : ''}
            <label>${esc(t('set_strength'))}</label>
            <select class="text_pole iow-ext-select" data-set="correctStrength">${opt('minimal', t('strength_minimal'), s.correctStrength)}${opt('normal', t('strength_normal'), s.correctStrength)}${opt('natural', t('strength_natural'), s.correctStrength)}</select>
            <div class="iow-hint">${esc(t('strength_ext_desc'))}</div>
            ${check('studyMode', s.studyMode, t('set_study') + ' — ' + t('set_study_desc'))}
            <label>${esc(t('qs_notes'))}</label>
            <div class="iow-hint">${esc(t('notes_ext_desc', { max: NOTE_LIMIT }))}</div>
            <div class="iow-ext-btns"><div class="menu_button" data-act="openNotes">${esc(t('notes_ext_open'))}</div></div>
            <label>${esc(t('set_profile'))}</label>
            <select class="text_pole iow-ext-select" data-set="profileId">${profiles}</select>
            <label>${esc(t('set_after'))}</label>
            <select class="text_pole iow-ext-select" data-set="afterTranslate">${opt('input', t('after_input'), s.afterTranslate)}${opt('send', t('after_send'), s.afterTranslate)}</select>
            <div class="iow-hint">${esc(t('after_desc'))}</div>
            <label>${esc(t('set_quotes'))}</label>
            <select class="text_pole iow-ext-select" data-set="quoteMode">${opt('keep', t('quotes_keep'), s.quoteMode)}${opt('source', t('quotes_source'), s.quoteMode)}${opt('always', t('quotes_always'), s.quoteMode)}</select>
            <div class="iow-hint">${esc(t('quotes_ext_desc'))}</div>
            <label>${esc(t('set_mark'))}</label>
            <input type="text" class="text_pole" data-set="instructionMark" value="${esc(s.instructionMark)}" maxlength="6" autocomplete="off" autocapitalize="off" spellcheck="false">
            <div class="iow-hint">${esc(t('set_mark_desc'))}</div>
            <div class="iow-hint iow-warn" data-mark-warn>${esc(markWarning(s.instructionMark))}</div>
            <label>${esc(t('set_max_tokens'))}</label>
            <input type="number" class="text_pole" min="100" max="8000" step="100" data-set="maxTokens" value="${s.maxTokens}">

            <h4>${esc(t('sec_refs'))}</h4>
            ${check('usePersona', s.usePersona, t('set_persona') + ' — ' + t('set_persona_desc'))}
            ${check('useCharSummary', s.useCharSummary, t('set_char'))}
            ${check('useLorebook', s.useLorebook, t('set_lore') + ' — ' + t('set_lore_desc'))}
            ${check('useNotes', s.useNotes, t('set_notes') + ' — ' + t('set_notes_desc'))}
            <div class="iow-two">
                <div><label>${esc(t('set_recent'))}</label><input type="number" class="text_pole" min="0" max="10" data-set="recentTurns" value="${s.recentTurns}"></div>
                <div><label>${esc(t('set_max_entries'))}</label><input type="number" class="text_pole" min="0" max="10" data-set="maxEntries" value="${s.maxEntries}"></div>
            </div>
            <label>${esc(t('set_sheet_limit'))}</label>
            <input type="number" class="text_pole" min="0" max="10000" step="500" data-set="sheetLimit" value="${s.sheetLimit}">
            <div class="iow-hint">${esc(t('set_sheet_limit_desc'))}</div>

            <h4 data-iow-sec="summary">${esc(t('sec_summary'))}</h4>
            <div class="iow-hint">${esc(t('summary_desc'))}</div>
            <div data-summary-box>${renderSummary()}</div>

            <h4 data-iow-sec="personaNote">${esc(t('sec_pnote'))}</h4>
            <div data-pnote-box>${renderPersonaNote()}</div>

            <h4>${esc(t('sec_notes'))}</h4>
            <div class="iow-hint">${esc(t('notes_desc'))}</div>
            <div data-notes-box>${renderNotes()}</div>

            <h4 data-iow-sec="style">${esc(t('sec_style'))}</h4>
            <label>${esc(t('set_avoid'))}</label>
            <textarea class="text_pole textarea_compact" rows="4" data-set="avoidPhrases">${esc(s.avoidPhrases)}</textarea>
            <label>${esc(t('set_extra'))}</label>
            <textarea class="text_pole textarea_compact" rows="2" data-set="extraInstructions" placeholder="${esc(t('set_extra_ph'))}">${esc(s.extraInstructions)}</textarea>
            <div class="iow-hint">${esc(t('set_extra_desc'))}</div>
            <label>${esc(t('sec_styles'))}</label>
            <div class="iow-hint">${esc(t('styles_desc'))}</div>
            <div data-styles-box>${renderStyles()}</div>

            <h4>${esc(t('sec_screen'))}</h4>
            ${check('showButton', s.showButton, t('set_show_button'))}
            <label>${esc(t('set_button_place'))}</label>
            <select class="text_pole iow-ext-select" data-set="buttonPlace">${opt('float', t('place_float'), s.buttonPlace)}${opt('bar', t('place_bar'), s.buttonPlace)}</select>
            ${s.buttonPlace === 'float' ? `<div class="iow-ext-btns"><div class="menu_button" data-act="resetButton">${esc(t('btn_reset_pos'))}</div></div><div class="iow-hint">${esc(t('reset_pos_hint'))}</div>` : ''}
            <label>${esc(t('set_orig'))}</label>
            <select class="text_pole iow-ext-select" data-set="origShow">${opt('off', t('orig_off'), s.origShow)}${opt('line', t('orig_line'), s.origShow)}${opt('fold', t('orig_fold'), s.origShow)}</select>
            <div class="iow-hint">${esc(t('set_orig_ext_desc'))}</div>
            ${check('origCorrect', s.origCorrect, t('set_orig_correct'))}
            <label>${esc(t('set_language'))}</label>
            <select class="text_pole iow-ext-select" data-set="uiLanguage">${opt('auto', t('lang_auto'), s.uiLanguage)}${opt('en', 'English', s.uiLanguage)}${opt('ko', '한국어', s.uiLanguage)}</select>
            <div class="iow-ext-foot">
                <span class="iow-hint">${esc(t('version', { v: VERSION }))}</span>
                <div class="menu_button" data-act="viewsent">${esc(t('btn_view_last'))}</div>
            </div>
        </div>
    </div>`;
    if (wasOpen) {
        root.querySelector('.inline-drawer-content').style.display = 'block';
        const icon = root.querySelector('.inline-drawer-icon');
        icon.classList.remove('down', 'fa-circle-chevron-down');
        icon.classList.add('up', 'fa-circle-chevron-up');
    }
}

/** Update the profile list in place (keeps focus and scroll elsewhere). */
export function refreshProfileSelects() {
    const sel = root?.querySelector('select[data-set="profileId"]');
    if (!sel) return;
    const s = getSettings();
    sel.innerHTML = profileOptions(s).map(o => opt(o.value, o.label, s.profileId)).join('');
}

/** The persona-note part follows the persona in use. */
export function refreshPersonaNoteBox(force = false) {
    const box = root?.querySelector('[data-pnote-box]');
    if (box && (force || !box.contains(document.activeElement))) box.innerHTML = renderPersonaNote();
}

export function refreshStyles() {
    const box = root?.querySelector('[data-styles-box]');
    if (box) box.innerHTML = renderStyles();
}

/** Only the character-summary part follows the open chat. */
export function refreshSummaryBox() {
    const box = root?.querySelector('[data-summary-box]');
    if (box) box.innerHTML = renderSummary();
}

const NUMBER_KEYS = { maxTokens: [100, 8000], recentTurns: [0, 10], maxEntries: [0, 10] };

function setValue(key, el) {
    const s = getSettings();
    if (key === 'stylePreset') {
        if (!setRoomStyle(el.value, s)) return; // remembered per chat
    } else if (el.type === 'checkbox') s[key] = el.checked;
    else if (key === 'sheetLimit') s[key] = sheetLimitValue(el.value);
    else if (key in NUMBER_KEYS) s[key] = clampInt(el.value, NUMBER_KEYS[key][0], NUMBER_KEYS[key][1], s[key]);
    else s[key] = el.value;
    if (key === 'uiLanguage') setLanguage(el.value);
    saveSettings();
}

function onChange(e) {
    const el = e.target;
    const key = el.dataset?.set;
    if (!key) return;
    setValue(key, el);
    // Structural changes need a re-render here too.
    const rerender = ['targetLanguage', 'uiLanguage', 'buttonPlace', 'mode', 'sheetLimit'].includes(key);
    notifySettingsChanged(rerender ? 'ext-structure' : 'ext');
}

function onInput(e) {
    const el = e.target;
    if (el.dataset?.set && (el.tagName === 'TEXTAREA' || el.type === 'text')) {
        setValue(el.dataset.set, el);
        if (el.dataset.set === 'instructionMark') {
            const warn = root.querySelector('[data-mark-warn]');
            if (warn) warn.textContent = markWarning(el.value);
        }
        notifySettingsChanged('ext');
        return;
    }
    if (el.dataset?.summary !== undefined) {
        const s = getSettings();
        const text = el.value;
        if (text.trim()) s.charSummaries[el.dataset.summary] = { ...s.charSummaries[el.dataset.summary], text, updated: Date.now() };
        else delete s.charSummaries[el.dataset.summary];
        saveSettings();
        return;
    }
    for (const [attr, key] of [['psum', 'personaSummaries'], ['cnote', 'charNotes']]) {
        if (el.dataset?.[attr] === undefined) continue;
        const s = getSettings();
        const text = el.value;
        if (text.trim()) s[key][el.dataset[attr]] = { ...s[key][el.dataset[attr]], text, updated: Date.now() };
        else delete s[key][el.dataset[attr]];
        saveSettings();
        notifySettingsChanged('ext');
        return;
    }
    if (el.dataset?.pnote !== undefined) {
        const s = getSettings();
        const text = el.value;
        if (text.trim()) s.personaNotes[el.dataset.pnote] = { text, updated: Date.now() };
        else delete s.personaNotes[el.dataset.pnote];
        saveSettings();
        notifySettingsChanged('ext');
        return;
    }
    if (el.dataset?.nf === 'keywords') showKeywordWarning(el.closest('[data-note-form]'));
}

function showKeywordWarning(form) {
    if (!form) return;
    const kws = String(form.querySelector('[data-nf="keywords"]').value).split(/[,\n]/).map(x => x.trim()).filter(Boolean);
    const short = kws.find(k => [...k].length <= 1);
    form.querySelector('[data-kw-warn]').textContent = short ? t('note_short_kw', { k: short }) : '';
}

async function onClick(e) {
    const el = e.target.closest('[data-act]');
    if (!el || !root.contains(el)) return;
    const act = el.dataset.act;
    const s = getSettings();
    if (act === 'viewsent') return actions?.viewsent?.();
    if (act === 'makeSummary') return actions?.makeSummary?.(el.dataset);
    if (act === 'loadSheet') return actions?.loadSheet?.(el.dataset);
    if (act === 'resetButton') return actions?.resetButton?.();
    if (act === 'openNotes') return actions?.openNotes?.();
    if (act === 'addStyle') {
        editingStyleId = uid();
        refreshStyles();
        return;
    }
    if (act === 'addStarterStyles') {
        const n = addStarterStyles();
        if (!n) {
            toast('info', t('starter_styles_none'));
            return;
        }
        saveSettings();
        refreshStyles();
        notifySettingsChanged('ext');
        toast('success', t('starter_styles_added', { n }));
        return;
    }
    if (act === 'editStyle') {
        editingStyleId = el.dataset.id;
        refreshStyles();
        return;
    }
    if (act === 'closeStyle') {
        editingStyleId = null;
        refreshStyles();
        return;
    }
    if (act === 'saveStyle') {
        const form = el.closest('[data-style-form]');
        const name = String(form.querySelector('[data-sf="name"]').value || '').trim();
        const text = String(form.querySelector('[data-sf="text"]').value || '').trim();
        if (!name) {
            toast('warning', t('style_need_name'));
            return;
        }
        const i = s.stylePresets.findIndex(p => p.id === form.dataset.styleForm);
        // Keep other fields (such as which starter it came from).
        const item = { ...(i >= 0 ? s.stylePresets[i] : {}), id: form.dataset.styleForm, name, text };
        if (i >= 0) s.stylePresets[i] = item; else s.stylePresets.push(item);
        editingStyleId = null;
        saveSettings();
        refreshStyles();
        notifySettingsChanged('ext');
        return;
    }
    if (act === 'deleteStyle') {
        const p = s.stylePresets.find(x => x.id === el.dataset.id);
        if (!p) return;
        const ok = await confirmPopup(t('style_delete_confirm', { name: p.name || '—' }));
        if (!ok) return;
        s.stylePresets = s.stylePresets.filter(x => x.id !== p.id);
        forgetRoomStyle(p.id, s);
        saveSettings();
        refreshStyles();
        notifySettingsChanged('ext');
        return;
    }
    if (act === 'addNote') {
        editingNoteId = uid();
        refreshNotes();
        return;
    }
    if (act === 'editNote') {
        editingNoteId = el.dataset.id;
        refreshNotes();
        return;
    }
    if (act === 'closeNote') {
        editingNoteId = null;
        refreshNotes();
        return;
    }
    if (act === 'saveNote') {
        const form = el.closest('[data-note-form]');
        const val = k => String(form.querySelector(`[data-nf="${k}"]`).value || '').trim();
        const note = { id: form.dataset.noteForm, name: val('name'), term: val('term'), what: val('what'), how: val('how'), keywords: val('keywords') };
        if (!note.name && !note.term && !note.keywords) {
            toast('warning', t('note_need_name'));
            return;
        }
        const i = s.notes.findIndex(n => n.id === note.id);
        if (i >= 0) s.notes[i] = note; else s.notes.push(note);
        editingNoteId = null;
        saveSettings();
        refreshNotes();
        return;
    }
    if (act === 'deleteNote') {
        const note = s.notes.find(n => n.id === el.dataset.id);
        if (!note) return;
        const ok = await confirmPopup(t('note_delete_confirm', { name: note.name || note.term || '—' }));
        if (!ok) return;
        s.notes = s.notes.filter(n => n.id !== note.id);
        saveSettings();
        refreshNotes();
    }
}

function refreshNotes() {
    const box = root?.querySelector('[data-notes-box]');
    if (box) box.innerHTML = renderNotes();
}

/**
 * Open SillyTavern's Extensions panel, unfold our block and scroll to one section.
 * Only clicks SillyTavern's own toggles; does nothing if they are missing.
 */
export function openExtSettings(section) {
    try {
        const block = document.getElementById('rm_extensions_block');
        const toggle = document.querySelector('#extensions-settings-button .drawer-toggle');
        const isOpen = () => block && (block.classList.contains('openDrawer') || getComputedStyle(block).display !== 'none');
        if (!isOpen() && toggle) toggle.click();
        const go = () => {
            const host = document.getElementById('iow_ext_settings');
            if (!host) return;
            const content = host.querySelector('.inline-drawer-content');
            const shown = content && getComputedStyle(content).display !== 'none';
            if (!shown) host.querySelector('.inline-drawer-toggle')?.click();
            setTimeout(() => {
                const target = host.querySelector(`[data-iow-sec="${section}"]`) || host;
                target.scrollIntoView({ block: 'start', behavior: 'smooth' });
            }, 260);
        };
        setTimeout(go, 220);
    } catch (e) {
        console.warn('[In Other Words] open settings', e);
    }
}
