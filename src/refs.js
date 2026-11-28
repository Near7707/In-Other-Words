import { getSettings, activeStyle } from './settings.js';
import { currentPersonaAvatar } from './store.js';

const ENTRY_CHARS = 900;
const MESSAGE_CHARS = 1500;

// Formatting tags that carry RP text and should be kept (their content stays).
const KEEP_TAGS = new Set(['b', 'i', 'em', 'strong', 'u', 's', 'q', 'span', 'font', 'br', 'p', 'small', 'big', 'sub', 'sup', 'del', 'ins', 'mark']);

/**
 * Remove status blocks / info blocks from a chat message so only the RP text remains.
 * Code blocks and non-formatting tag blocks (e.g. <status>…</status>, <details>…</details>) are dropped.
 */
export function cleanMessageText(text) {
    let out = String(text ?? '');
    out = out.replace(/```[\s\S]*?```/g, ' ');
    // Remove paired non-formatting tags with their content. Repeat for nesting.
    for (let i = 0; i < 4; i++) {
        const before = out;
        out = out.replace(/<([a-zA-Z][\w:-]*)\b[^>]*>[\s\S]*?<\/\1\s*>/g, (m, tag) => (KEEP_TAGS.has(tag.toLowerCase()) ? m : ' '));
        if (out === before) break;
    }
    out = out.replace(/<[^>]+>/g, ''); // leftover single tags
    out = out.replace(/\n{3,}/g, '\n\n').replace(/[ \t]+\n/g, '\n').trim();
    if (out.length > MESSAGE_CHARS) out = out.slice(0, MESSAGE_CHARS) + ' …';
    return out;
}

function sub(text) {
    try {
        return SillyTavern.getContext().substituteParams(String(text ?? ''));
    } catch {
        return String(text ?? '');
    }
}

export function isGroupChat() {
    return Boolean(SillyTavern.getContext().groupId);
}

export function getCurrentCharacter() {
    const ctx = SillyTavern.getContext();
    if (ctx.groupId) return null;
    const id = ctx.characterId;
    if (id === undefined || id === null || id === '') return null;
    return ctx.characters?.[id] ?? null;
}

/** The persona sheet as written (macros not filled in), for loading into the summary box and spotting edits. */
export function getRawPersonaSheet() {
    const ctx = SillyTavern.getContext();
    return String(ctx.powerUserSettings?.persona_description || '').trim();
}

/** The full persona sheet of the persona in use. */
export function getPersonaSheet() {
    return sub(getRawPersonaSheet()).trim();
}

/** Cut a sheet to the length limit. */
function limitSheet(text) {
    const limit = getSettings().sheetLimit;
    if (limit > 0 && text.length > limit) return { text: text.slice(0, limit) + ' …', cut: true };
    return { text, cut: false };
}

/** Persona reference: its saved summary if there is one, else the sheet (up to the length limit). */
export function getPersona() {
    const ctx = SillyTavern.getContext();
    const name = ctx.name1 || 'User';
    const avatar = currentPersonaAvatar();
    const saved = avatar ? String(getSettings().personaSummaries[avatar]?.text || '').trim() : '';
    if (saved) return { name, text: sub(saved), kind: 'summary' };
    const { text, cut } = limitSheet(getPersonaSheet());
    return { name, text, kind: cut ? 'cut' : 'full' };
}

/** The card parts used for translation. raw = macros not filled in. */
export function buildCardText(char, raw = false) {
    const f = raw ? (x => String(x ?? '')) : sub;
    const parts = [];
    if (char.description) parts.push(f(char.description).trim());
    if (char.personality) parts.push('Personality: ' + f(char.personality).trim());
    if (char.scenario) parts.push('Scenario: ' + f(char.scenario).trim());
    return parts.filter(Boolean).join('\n\n');
}

/** A short fingerprint of a sheet, saved with a summary to notice later edits. */
export function sheetPrint(text) {
    const str = String(text ?? '');
    let h = 5381;
    for (let i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
    return `${str.length}:${h.toString(36)}`;
}

/**
 * What the notes screens show about a sheet: its length, whether it gets cut,
 * and whether the sheet changed after the summary was made or loaded.
 * @param {'persona'|'char'} kind
 */
export function sheetState(kind) {
    const s = getSettings();
    let raw = '', saved = null;
    if (kind === 'persona') {
        const avatar = currentPersonaAvatar();
        if (!avatar) return null;
        raw = getRawPersonaSheet();
        saved = s.personaSummaries[avatar];
    } else {
        const char = getCurrentCharacter();
        if (!char?.avatar) return null;
        raw = buildCardText(char, true);
        saved = s.charSummaries[char.avatar];
    }
    const hasSummary = Boolean(String(saved?.text || '').trim());
    const sent = kind === 'persona' ? getPersonaSheet() : buildCardText(getCurrentCharacter());
    const limit = s.sheetLimit;
    return {
        raw,
        length: sent.length,
        limit,
        hasSummary,
        cut: !hasSummary && limit > 0 && sent.length > limit,
        stale: hasSummary && typeof saved?.src === 'string' && saved.src !== sheetPrint(raw),
    };
}

/** The note kept for the persona in use (sent even when the persona description is off). */
export function getPersonaNote() {
    const avatar = currentPersonaAvatar();
    if (!avatar) return null;
    const text = String(getSettings().personaNotes[avatar]?.text || '').trim();
    if (!text) return null;
    const ctx = SillyTavern.getContext();
    return { avatar, name: ctx.name1 || 'User', text: sub(text) };
}

/** The note kept for the character in this one-on-one chat (sent even when the summary is off). */
export function getCharNote() {
    const char = getCurrentCharacter();
    if (!char?.avatar) return null;
    const text = String(getSettings().charNotes[char.avatar]?.text || '').trim();
    if (!text) return null;
    return { avatar: char.avatar, name: char.name, text: sub(text) };
}

/** Character reference: saved summary, or the card (up to the length limit) if none. */
export function getCharacterRef() {
    const s = getSettings();
    const char = getCurrentCharacter();
    if (!char) return null;
    const saved = s.charSummaries[char.avatar]?.text?.trim();
    if (saved) return { name: char.name, text: sub(saved), kind: 'summary' };
    const card = buildCardText(char);
    if (!card) return null;
    const { text, cut } = limitSheet(card);
    return { name: char.name, text, kind: cut ? 'cut' : 'full' };
}

/** Last N turns (N user+AI pairs → up to 2N messages), cleaned. */
export function getRecentTurns(turns) {
    const ctx = SillyTavern.getContext();
    if (!turns) return [];
    const chat = Array.isArray(ctx.chat) ? ctx.chat : [];
    const out = [];
    for (let i = chat.length - 1; i >= 0 && out.length < turns * 2; i--) {
        const m = chat[i];
        if (!m || m.is_system) continue;
        const text = cleanMessageText(m.mes);
        if (!text) continue;
        out.push({ name: m.name || (m.is_user ? ctx.name1 : ctx.name2), isUser: Boolean(m.is_user), text });
    }
    return out.reverse();
}

// ---------- lorebook & notes ----------

function splitKeywords(raw) {
    return String(raw ?? '')
        .split(/[,\n]/)
        .map(x => x.trim())
        .filter(Boolean);
}

function makeMatcher(key) {
    const re = /^\/(.+)\/([gimsuy]*)$/.exec(key);
    if (re) {
        try {
            const rx = new RegExp(re[1], re[2].replace('g', ''));
            return text => rx.test(text);
        } catch { /* fall through to plain text */ }
    }
    const k = key.toLowerCase();
    return text => text.toLowerCase().includes(k);
}

function scoreKeys(keys, source, recent) {
    let score = 0;
    let hit = '';
    for (const key of keys) {
        const match = makeMatcher(key);
        if (match(source)) { score += 3; hit ||= key; }
        else if (recent && match(recent)) { score += 1; hit ||= key; }
    }
    return { score, hit };
}

async function loadBookNames() {
    const ctx = SillyTavern.getContext();
    const names = new Set();
    const chatBook = ctx.chatMetadata?.world_info;
    if (chatBook) names.add(chatBook);
    const char = getCurrentCharacter();
    const charBook = char?.data?.extensions?.world;
    if (charBook) names.add(charBook);
    try {
        // Not exposed through getContext; read-only, and skipped if the file layout changes.
        const wi = await import('../../../../world-info.js');
        for (const n of wi.selected_world_info || []) names.add(n);
        if (char?.avatar) {
            const file = char.avatar.replace(/\.[^/.]+$/, '');
            const extra = wi.world_info?.charLore?.find(e => e.name === file);
            for (const n of extra?.extraBooks || []) names.add(n);
        }
    } catch { /* global and extra books are optional */ }
    return [...names];
}

async function getLoreCandidates(source, recent) {
    const ctx = SillyTavern.getContext();
    const out = [];
    if (typeof ctx.loadWorldInfo !== 'function') return out;
    const names = await loadBookNames();
    for (const name of names) {
        let data;
        try { data = await ctx.loadWorldInfo(name); } catch { continue; }
        const entries = data?.entries ? Object.values(data.entries) : [];
        for (const e of entries) {
            if (!e || e.disable) continue;
            const keys = (Array.isArray(e.key) ? e.key : splitKeywords(e.key)).filter(Boolean);
            if (!keys.length || !e.content) continue;
            const { score, hit } = scoreKeys(keys, source, recent);
            if (!score) continue;
            let content = sub(e.content).trim();
            if (content.length > ENTRY_CHARS) content = content.slice(0, ENTRY_CHARS) + ' …';
            out.push({ kind: 'lore', title: e.comment || keys[0], text: content, score, hit });
        }
    }
    return out;
}

function noteKeys(note) {
    return [note.name, note.term, ...splitKeywords(note.keywords)].map(x => String(x ?? '').trim()).filter(Boolean);
}

function getNoteCandidates(source, recent) {
    const s = getSettings();
    const out = [];
    for (const note of s.notes) {
        const keys = noteKeys(note);
        if (!keys.length) continue;
        const { score, hit } = scoreKeys(keys, source, recent);
        if (!score) continue;
        const lines = [];
        if (note.term) lines.push(`Target-language term: ${note.term}`);
        if (note.what) lines.push(`What it is: ${note.what}`);
        if (note.how) lines.push(`How it is used / moves: ${note.how}`);
        out.push({ kind: 'note', title: note.name || note.term || keys[0], text: lines.join('\n'), score: score + 100, hit });
    }
    return out;
}

/**
 * Collect everything the translation may use.
 * @param {string} source
 */
export async function gatherReferences(source) {
    const s = getSettings();
    const group = isGroupChat();
    const persona = s.usePersona ? getPersona() : null;
    const character = !group && s.useCharSummary ? getCharacterRef() : null;
    const recent = getRecentTurns(s.recentTurns);
    const recentText = recent.map(r => r.text).join('\n');

    let entries = [];
    if (!group && s.maxEntries > 0) {
        if (s.useNotes) entries.push(...getNoteCandidates(source, recentText));
        if (s.useLorebook) {
            try { entries.push(...await getLoreCandidates(source, recentText)); } catch (e) { console.warn('[In Other Words] lorebook', e); }
        }
        // Stable order: score, then title — so the same input gives the same prompt.
        entries.sort((a, b) => b.score - a.score || String(a.title).localeCompare(String(b.title)));
        entries = entries.slice(0, s.maxEntries);
    }

    const personaNote = getPersonaNote();
    const charNote = group ? null : getCharNote();
    const style = activeStyle(s);
    return { group, persona, character, entries, recent, personaNote, charNote, style: style && String(style.text || '').trim() ? style : null };
}
