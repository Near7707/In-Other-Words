import { currentRoomKey } from './store.js';

export const EXT_KEY = 'inOtherWords';
export const VERSION = '0.5.14';
const SETTINGS_FORMAT = 1;

export const TARGET_LANGUAGES = [
    'English',
    'Japanese',
    'Chinese (Simplified)',
    'Chinese (Traditional)',
    'Spanish',
    'French',
    'German',
    'Portuguese',
    'Italian',
    'Russian',
    'Korean',
];

// Languages written mostly in Latin letters: used to tell "already in the target language".
export const LATIN_TARGETS = new Set(['English', 'Spanish', 'French', 'German', 'Portuguese', 'Italian']);

export const MODES = ['auto', 'translate', 'interpret', 'correct'];
export const STRENGTHS = ['minimal', 'normal', 'natural'];
export const ORIG_SHOW = ['off', 'line', 'fold'];
export const QUOTE_MODES = ['keep', 'source', 'always'];

// Marks that already mean something in roleplay text, macros or markdown.
const BLOCKED_MARKS = ['//', ';;', '!!', '~~', '{{', '}}', '#', '...', '..', '--', '**', '__', '``'];

/** Why an instruction mark cannot be used, or '' if it is fine. */
export function badMark(mark) {
    const m = String(mark ?? '');
    if ([...m].length < 2) return 'mark_short';
    if (/\s/.test(m)) return 'mark_space';
    if (m.startsWith('/') || m.startsWith('#') || /[*"`<>{}\p{L}\p{N}]/u.test(m) || BLOCKED_MARKS.some(b => m.includes(b))) return 'mark_taken';
    return '';
}

/** The mark in use: the saved one, or "::" when the saved one cannot be used. */
export function instructionMark(s = getSettings()) {
    return badMark(s.instructionMark) ? '::' : s.instructionMark;
}

const DEFAULT_AVOID = [
    'a testament to',
    'barely above a whisper',
    'can\'t help but',
    'sends shivers down',
    'a mix of',
].join('\n');

export const defaults = Object.freeze({
    format: SETTINGS_FORMAT,
    showButton: true,
    buttonPlace: 'float', // 'float' | 'bar'
    floatPos: null, // { v: 2, narrow: spot|null, wide: spot|null }, spot = { x (share of width), top | above | barTop (px) }; older spots { x, y, bar?, barB? } are upgraded when drawn
    targetLanguage: 'English',
    customTarget: '',
    profileId: '',
    afterTranslate: 'input', // 'input' | 'send'
    quoteMode: 'keep', // quotes around a translated line: 'keep' (as the model wrote) | 'source' (like the source) | 'always' (v0.5.4)
    mode: 'auto', // 'auto' | 'translate' | 'interpret' | 'correct' (people who used 0.1.x keep 'translate')
    autoMode: 'interpret', // what Auto uses for text that is not in the target language (text in it is corrected)
    correctStrength: 'normal', // 'minimal' | 'normal' | 'natural'
    studyMode: false, // explain each fix; the panel opens when a correction is done
    origShow: 'off', // original under my translated messages: 'off' | 'line' | 'fold'
    origCorrect: false, // also keep the text before a correction
    instructionMark: '::',
    usePersona: true,
    useCharSummary: true,
    useLorebook: true,
    useNotes: true,
    recentTurns: 3,
    maxEntries: 3,
    maxTokens: 1500,
    sheetLimit: 3000, // characters of a persona sheet or card sent when there is no summary (0 = no limit)
    avoidPhrases: DEFAULT_AVOID,
    extraInstructions: '',
    uiLanguage: 'auto', // 'auto' | 'en' | 'ko'
    charSummaries: {}, // avatar file -> { text, updated }
    notes: [], // { id, name, term, what, how, keywords }
    personaNotes: {}, // persona avatar file -> { text, updated }
    personaSummaries: {}, // persona avatar file -> { text, updated } (sent instead of the full persona sheet)
    charNotes: {}, // character avatar file -> { text, updated }
    stylePresets: [], // { id, name, text }
    styleByRoom: {}, // chat key -> { id, at }: the style picked in that chat (0.5.14); a chat not here uses none
    stylesSeeded: false, // starter styles were offered once (v0.5.1)
});

export function getSettings() {
    const all = SillyTavern.getContext().extensionSettings;
    if (!all[EXT_KEY] || typeof all[EXT_KEY] !== 'object') {
        all[EXT_KEY] = structuredClone(defaults);
    }
    const s = all[EXT_KEY];
    // Settings from before modes existed: keep translating the way they did.
    if (!('mode' in s)) s.mode = 'translate';
    for (const [k, v] of Object.entries(defaults)) {
        if (!(k in s)) s[k] = structuredClone(v);
    }
    if (!s.charSummaries || typeof s.charSummaries !== 'object') s.charSummaries = {};
    if (!Array.isArray(s.notes)) s.notes = [];
    if (!s.personaNotes || typeof s.personaNotes !== 'object' || Array.isArray(s.personaNotes)) s.personaNotes = {};
    for (const k of ['personaSummaries', 'charNotes']) {
        if (!s[k] || typeof s[k] !== 'object' || Array.isArray(s[k])) s[k] = {};
    }
    if (!Array.isArray(s.stylePresets)) s.stylePresets = [];
    s.stylePresets = s.stylePresets.filter(p => p && typeof p.id === 'string');
    s.stylesSeeded = s.stylesSeeded === true;
    if (!s.styleByRoom || typeof s.styleByRoom !== 'object' || Array.isArray(s.styleByRoom)) s.styleByRoom = {};
    // Before 0.5.14 one style was shared by every chat. Each chat now starts with none.
    if ('stylePreset' in s) delete s.stylePreset;
    if (s.buttonPlace !== 'bar') s.buttonPlace = 'float';
    s.floatPos = migrateFloatPos(s.floatPos);
    if (!MODES.includes(s.mode)) s.mode = 'auto';
    if (s.autoMode !== 'translate') s.autoMode = 'interpret';
    if (!STRENGTHS.includes(s.correctStrength)) s.correctStrength = 'normal';
    s.studyMode = s.studyMode === true;
    if (!ORIG_SHOW.includes(s.origShow)) s.origShow = 'off';
    if (!QUOTE_MODES.includes(s.quoteMode)) s.quoteMode = 'keep';
    s.origCorrect = s.origCorrect === true;
    if (typeof s.instructionMark !== 'string') s.instructionMark = defaults.instructionMark;
    s.recentTurns = clampInt(s.recentTurns, 0, 10, defaults.recentTurns);
    s.maxEntries = clampInt(s.maxEntries, 0, 10, defaults.maxEntries);
    s.maxTokens = clampInt(s.maxTokens, 100, 8000, defaults.maxTokens);
    s.sheetLimit = sheetLimitValue(s.sheetLimit);
    s.format = SETTINGS_FORMAT;
    return s;
}

/** Phone and PC keep their own button spot. The old single spot (v1) is copied to both. */
function migrateFloatPos(p) {
    const ok = q => q && Number.isFinite(q.x) && (Number.isFinite(q.y) || Number.isFinite(q.top) || Number.isFinite(q.above) || Number.isFinite(q.inBar) || Number.isFinite(q.barTop));
    if (!p || typeof p !== 'object') return null;
    if (p.v === 1) return ok(p) ? { v: 2, narrow: { x: p.x, y: p.y }, wide: { x: p.x, y: p.y } } : null;
    if (p.v === 2) return { v: 2, narrow: ok(p.narrow) ? p.narrow : null, wide: ok(p.wide) ? p.wide : null };
    return null;
}

export function saveSettings() {
    SillyTavern.getContext().saveSettingsDebounced();
}

/** 0 means no limit; anything else is kept between 500 and 10000. */
export function sheetLimitValue(v) {
    const n = clampInt(v, 0, 10000, defaults.sheetLimit);
    return n === 0 ? 0 : Math.max(500, n);
}

export function clampInt(v, min, max, fallback) {
    const n = Number.parseInt(v, 10);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
}

export function targetLanguageName(s = getSettings()) {
    if (s.targetLanguage === '__custom') return (s.customTarget || '').trim() || 'English';
    return s.targetLanguage || 'English';
}

/** Supported connection profiles, or null if the Connection Manager is unavailable. */
export function getProfiles() {
    const ctx = SillyTavern.getContext();
    try {
        return ctx.ConnectionManagerRequestService.getSupportedProfiles();
    } catch {
        return null;
    }
}

/** The chosen speaking-style preset, or null. */
export function activeStyle(s = getSettings()) {
    const id = roomStyleId(s);
    return id ? s.stylePresets.find(p => p.id === id) || null : null;
}

const ROOM_STYLE_LIMIT = 200; // chats remembered; the ones not used for the longest are dropped

/** Id of the style picked in the open chat, '' = none (also when no chat is open). */
export function roomStyleId(s = getSettings()) {
    const key = currentRoomKey();
    const id = key ? s.styleByRoom[key]?.id : '';
    return typeof id === 'string' && id && s.stylePresets.some(p => p.id === id) ? id : '';
}

/** Remember a style for the open chat ('' = none). Does not save. false when no chat is open. */
export function setRoomStyle(id, s = getSettings()) {
    const key = currentRoomKey();
    if (!key) return false;
    if (id && s.stylePresets.some(p => p.id === id)) s.styleByRoom[key] = { id, at: Date.now() };
    else delete s.styleByRoom[key];
    const keys = Object.keys(s.styleByRoom);
    if (keys.length > ROOM_STYLE_LIMIT) {
        keys.sort((a, b) => (Number(s.styleByRoom[a]?.at) || 0) - (Number(s.styleByRoom[b]?.at) || 0));
        for (const k of keys.slice(0, keys.length - ROOM_STYLE_LIMIT)) delete s.styleByRoom[k];
    }
    return true;
}

/** A deleted style: chats that used it go back to none. Does not save. */
export function forgetRoomStyle(id, s = getSettings()) {
    for (const [k, v] of Object.entries(s.styleByRoom)) {
        if (v?.id === id) delete s.styleByRoom[k];
    }
}

let listeners = [];
export function onSettingsChanged(fn) {
    listeners.push(fn);
}
export function notifySettingsChanged(source) {
    for (const fn of listeners) {
        try { fn(source); } catch (e) { console.error('[In Other Words]', e); }
    }
}
