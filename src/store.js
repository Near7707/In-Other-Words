// Which chat and persona we are in, and the last result kept on this device.

const LAST_KEY = 'inOtherWords.lastResult';
const LAST_FORMAT = 1;

function ctx() {
    return SillyTavern.getContext();
}

/**
 * A chat's file name alone is not unique: two characters can each have a chat with the same name.
 * So the key also says whose chat it is (character file or group id). null when no chat is open.
 */
export function currentRoom() {
    try {
        const c = ctx();
        const chat = c.getCurrentChatId?.() ?? c.chatId;
        if (!chat) return null;
        if (c.groupId) {
            const group = c.groups?.find?.(g => String(g.id) === String(c.groupId));
            return { key: `g:${c.groupId}:${chat}`, name: [group?.name, chat].filter(Boolean).join(' · ') };
        }
        const char = c.characters?.[c.characterId];
        if (!char?.avatar) return null;
        // Shown to tell chats apart: two characters can have chats with the same name.
        return { key: `c:${char.avatar}:${chat}`, name: [char.name, chat].filter(Boolean).join(' · ') };
    } catch {
        return null;
    }
}

export function currentRoomKey() {
    return currentRoom()?.key ?? null;
}

// ---------- persona ----------

let personas = null; // SillyTavern's personas module, read-only (its user_avatar is not in getContext)

export async function loadPersonaModule() {
    try {
        personas = await import('../../../../personas.js');
    } catch {
        personas = null;
    }
}

/** Avatar file of the persona in use, or null if it cannot be told for sure. */
export function currentPersonaAvatar() {
    try {
        const avatar = personas?.user_avatar;
        if (typeof avatar === 'string' && avatar) return avatar;
        // Fallback: the one persona whose name is the current user name.
        const c = ctx();
        const all = c.powerUserSettings?.personas || {};
        const hits = Object.keys(all).filter(k => all[k] === c.name1);
        return hits.length === 1 ? hits[0] : null;
    } catch {
        return null;
    }
}

// ---------- last result (this device only) ----------

/** Keep only what the panel shows. Full persona and card text stay out of storage. */
export function slimRefs(refs) {
    return {
        group: Boolean(refs?.group),
        persona: refs?.persona ? { name: refs.persona.name, has: Boolean(refs.persona.text || refs.persona.has), kind: ['summary', 'cut'].includes(refs.persona.kind) ? refs.persona.kind : 'full' } : null,
        character: refs?.character ? { name: refs.character.name, kind: refs.character.kind } : null,
        entries: (refs?.entries || []).map(e => ({ title: e.title, hit: e.hit })),
        recentCount: refs?.recent ? refs.recent.length : Number(refs?.recentCount) || 0,
        personaNote: Boolean(refs?.personaNote),
        charNote: Boolean(refs?.charNote),
    };
}

const KEEP = ['id', 'time', 'source', 'body', 'result', 'refs', 'tokens', 'room', 'roomName', 'mode', 'how', 'instruction',
    'usedInstruction', 'pickedMode', 'instructionFromText', 'styleId', 'styleName', 'profileId',
    'strength', 'strengthHow', 'pickedStrength', 'study', 'fixes', 'explainMissing', 'target', 'noted', 'attached'];

const FIX_TYPES = ['error', 'awkward', 'taste', 'meaning', 'rendered', 'tone'];

/** Fixes of a correction: [{ type, from, to, why }]. Anything else is dropped. */
export function cleanFixes(list) {
    if (!Array.isArray(list)) return null;
    return list.filter(f => f && FIX_TYPES.includes(f.type) && typeof f.from === 'string' && typeof f.to === 'string')
        .slice(0, 60)
        .map(f => ({ type: f.type, from: f.from, to: f.to, why: typeof f.why === 'string' ? f.why : '' }));
}

/** One result now. Each one has an id, time and kind so a list can hold them later. */
export function saveLast(run) {
    try {
        if (!run) {
            localStorage.removeItem(LAST_KEY);
            return;
        }
        const item = {};
        for (const k of KEEP) if (run[k] !== undefined) item[k] = run[k];
        localStorage.setItem(LAST_KEY, JSON.stringify({ v: LAST_FORMAT, items: [item] }));
    } catch (e) {
        console.warn('[In Other Words] could not keep the last result', e);
    }
}

export function loadLast() {
    try {
        const raw = localStorage.getItem(LAST_KEY);
        if (!raw) return null;
        const data = JSON.parse(raw);
        if (data?.v !== LAST_FORMAT || !Array.isArray(data.items)) return null;
        const it = data.items[0];
        if (!it || typeof it.source !== 'string' || typeof it.result !== 'string') return null;
        return { ...it, refs: slimRefs(it.refs), fixes: it.fixes === undefined ? undefined : cleanFixes(it.fixes) };
    } catch {
        return null;
    }
}
