// Review notes: 🔴 🟡 fixes and 💬 tone notes from corrections that were sent, kept on the server so phone and PC see the same list.
//
// They live in their own file under the user's files (not in the extension settings):
// - the settings file is sent whole on every save, so a long list would slow every save down;
// - a device that was left open with an old copy of the settings would overwrite notes added elsewhere.
// Every change reads the file first, changes it, and writes it back, so changes from other devices are kept.

const FILE = 'inOtherWords-review-notes.json';
const FORMAT = 1;
export const NOTE_LIMIT = 200;
export const NOTE_TYPES = ['error', 'awkward', 'tone'];
// Kinds a later version may add are kept in the file (not shown), so an older copy open on another device
// does not drop them when it writes.
const KIND = /^[a-z]{1,16}$/;
// Curly quotes the phone types for you, written as straight ones, to tell a quote-only change.
const plainQuotes = v => String(v ?? '').replace(/[“”„‟″]/g, '"').replace(/[‘’‚‛′]/g, '\'');
const HANGUL = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/;
const CONTEXT_LEN = 80; // characters of the corrected sentence kept around the fix

let cache = null; // { v, updated, items }
let queue = Promise.resolve();
let pending = []; // changes not written yet (the server could not be reached)

function empty() {
    return { v: FORMAT, updated: 0, items: [] };
}

function headers() {
    try {
        return SillyTavern.getContext().getRequestHeaders();
    } catch {
        return { 'Content-Type': 'application/json' };
    }
}

function cleanItem(it) {
    if (!it || typeof it !== 'object' || typeof it.type !== 'string' || !KIND.test(it.type)) return null;
    if (typeof it.from !== 'string' || typeof it.to !== 'string') return null;
    const str = v => (typeof v === 'string' ? v : '');
    return {
        id: str(it.id) || Math.random().toString(36).slice(2, 10),
        type: it.type,
        from: it.from.slice(0, 300),
        to: it.to.slice(0, 300),
        why: str(it.why).slice(0, 400),
        before: str(it.before).slice(0, CONTEXT_LEN + 2),
        after: str(it.after).slice(0, CONTEXT_LEN + 2),
        lang: str(it.lang).slice(0, 60),
        char: str(it.char).slice(0, 80),
        time: Number(it.time) || 0,
        count: Math.max(1, Math.min(9999, Number.parseInt(it.count, 10) || 1)),
    };
}

function cleanData(d) {
    if (!d || typeof d !== 'object' || d.v !== FORMAT || !Array.isArray(d.items)) return null;
    return { v: FORMAT, updated: Number(d.updated) || 0, items: d.items.map(cleanItem).filter(Boolean) };
}

/** The list on the server. Throws when it cannot be read (so nothing is written over it). */
async function readServer() {
    const res = await fetch(`/user/files/${FILE}?t=${Date.now()}`, { cache: 'no-store' });
    if (res.status === 404) return empty();
    if (!res.ok) throw new Error(`read ${res.status}`);
    const data = cleanData(await res.json());
    if (!data) throw new Error('unknown format');
    return data;
}

function toBase64(text) {
    const bytes = new TextEncoder().encode(text);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
}

async function writeServer(data) {
    const res = await fetch('/api/files/upload', {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ name: FILE, data: toBase64(JSON.stringify(data)) }),
    });
    if (!res.ok) throw new Error(`write ${res.status}`);
}

/** What is on screen now (may be a little old). null until read once. */
export function cachedNotes() {
    return cache;
}

/** Read the server list again. Returns it, or the old copy when the server cannot be reached. */
export function refreshNotes() {
    queue = queue.then(async () => {
        try {
            cache = await readServer();
            if (pending.length) await flush();
        } catch (e) {
            console.warn('[In Other Words] review notes: could not read', e);
        }
        return cache;
    });
    return queue;
}

async function flush() {
    const data = await readServer();
    const todo = pending;
    for (const change of todo) change(data);
    data.updated = Date.now();
    await writeServer(data);
    pending = pending.filter(c => !todo.includes(c));
    cache = data;
}

/**
 * Change the list: read, change, write — one change at a time.
 * Resolves to true when written. When the server cannot be reached the change waits and goes with the next one.
 */
function change(fn, { retry = true } = {}) {
    pending.push(fn);
    queue = queue.then(async () => {
        try {
            await flush();
            return true;
        } catch (e) {
            console.warn('[In Other Words] review notes: could not save', e);
            // Clearing is not tried again later: it would also remove notes added in between.
            if (!retry) pending = pending.filter(c => c !== fn);
            return false;
        }
    });
    return queue;
}

function keyOf(it) {
    return [it.lang, it.type, it.from.trim().toLowerCase(), it.to.trim().toLowerCase()].join('\u0001');
}

/** Add fixes. The same fix again (same language, from and to) adds to its count instead of a new line. */
export function addNotes(list) {
    const items = list.map(cleanItem).filter(Boolean);
    if (!items.length) return Promise.resolve(true);
    return change(data => {
        for (const it of items) {
            const same = data.items.find(x => keyOf(x) === keyOf(it));
            if (same) {
                same.count += 1;
                same.time = it.time;
                if (it.why) same.why = it.why;
                if (it.before || it.after) { same.before = it.before; same.after = it.after; }
                if (it.char) same.char = it.char;
            } else {
                data.items.push(it);
            }
        }
        // Full: the oldest go first.
        data.items.sort((a, b) => b.time - a.time);
        if (data.items.length > NOTE_LIMIT) data.items.length = NOTE_LIMIT;
    });
}

/** Remove every note (of one language when given). */
export function clearNotes(lang = '') {
    return change(data => {
        data.items = lang ? data.items.filter(it => it.lang !== lang) : [];
    }, { retry: false });
}

/**
 * The part of the corrected text around a fix, so a note reads in context.
 * Stays inside the sentence, about CONTEXT_LEN characters in all; "…" where it was cut.
 */
export function contextAround(text, to) {
    const src = String(text ?? '');
    const at = to ? src.indexOf(to) : -1;
    if (at < 0 || to.length >= CONTEXT_LEN) return { before: '', after: '' };
    const ends = /[.!?。！？\n]/;
    let start = at;
    while (start > 0 && !ends.test(src[start - 1])) start--;
    let end = at + to.length;
    while (end < src.length && !ends.test(src[end])) end++;
    if (end < src.length && src[end] !== '\n') end++; // keep the sentence's own mark
    const room = CONTEXT_LEN - to.length;
    let left = Math.min(at - start, Math.floor(room / 2));
    let right = Math.min(end - (at + to.length), room - left);
    left = Math.min(at - start, room - right);
    let before = src.slice(at - left, at);
    let after = src.slice(at + to.length, at + to.length + right);
    if (at - left > start) before = `…${before.trimStart()}`;
    else before = before.trimStart();
    if (at + to.length + right < end) after = `${after.trimEnd()}…`;
    else after = after.trimEnd();
    if (!before && !after) return { before: '', after: '' };
    return { before, after };
}

/**
 * Notes from a correction that was just sent. Only 🔴 and 🟡, and only fixes that are really in what was sent
 * (the text may have been edited before sending).
 */
export function notesFromRun(run, sent) {
    if (!run || run.mode !== 'correct' || !Array.isArray(run.fixes)) return [];
    const text = String(sent ?? '');
    const same = text.trim() === String(run.result ?? '').trim();
    const time = Date.now();
    return run.fixes
        .filter(f => NOTE_TYPES.includes(f.type) && (f.to ? text.includes(f.to) : same) && (f.from || f.to))
        // A part written in another language and put into the target one is translation, not a mistake.
        .filter(f => !(HANGUL.test(f.from) && !HANGUL.test(f.to)))
        // Only the quote marks changed (the phone's curly quotes): nothing to learn.
        .filter(f => f.type === 'tone' || plainQuotes(f.from) !== plainQuotes(f.to))
        .map((f, i) => ({
            id: `${time.toString(36)}${i}${Math.random().toString(36).slice(2, 6)}`,
            type: f.type, from: f.from, to: f.to, why: f.why || '',
            ...contextAround(run.result, f.to),
            lang: run.target || '', char: run.refs?.character?.name || '', time, count: 1,
        }));
}

/** Plain text of the notes shown, to save as a file. */
export function notesAsText(items, { title, dateOf, noReason }) {
    const marks = { error: '🔴', awkward: '🟡', tone: '💬' };
    const lines = [title, ''];
    for (const it of items) {
        const what = it.type === 'tone' ? (it.to || it.from || '—') : `${it.from || '—'} → ${it.to || '—'}`;
        lines.push(`${marks[it.type] || '•'} ${what}${it.count > 1 ? `  ×${it.count}` : ''}`);
        if (it.before || it.after) lines.push(`   ${it.before}[${it.to}]${it.after}`);
        lines.push(`   ${it.why || noReason}`);
        lines.push(`   ${[dateOf(it.time), it.char].filter(Boolean).join(' · ')}`);
        lines.push('');
    }
    return lines.join('\n');
}
