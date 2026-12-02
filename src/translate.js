import { getSettings, LATIN_TARGETS, targetLanguageName } from './settings.js';
import { messagesToText } from './prompt.js';

export class TranslateError extends Error {
    /** @param {string} code i18n key  @param {Record<string,any>} [vars] */
    constructor(code, vars) {
        super(code);
        this.code = code;
        this.vars = vars;
    }
}

const HANGUL = /[ᄀ-ᇿ㄰-㆏가-힯]/g;
const NON_LATIN_LETTER = /[Ѐ-ӿ֐-ۿ฀-๿ᄀ-ᇿ぀-ヿ㄰-㆏㐀-鿿가-힯]/;
const ANY_LETTER = /\p{L}/u;

/**
 * Split one-time instructions out of the text. From the mark to the end of that line is an instruction
 * (only when something follows the mark). A line that was only an instruction is dropped.
 * @returns {{ body: string, instruction: string }}
 */
export function splitInstruction(text, mark) {
    const notes = [];
    const lines = [];
    for (const line of String(text ?? '').split('\n')) {
        let i = mark ? line.indexOf(mark) : -1;
        // "12::30" and the like are not instructions
        while (i > 0 && /\d/.test(line[i - 1]) && /\d/.test(line[i + mark.length] || '')) i = line.indexOf(mark, i + 1);
        const note = i >= 0 ? line.slice(i + mark.length).trim() : '';
        if (!note) {
            lines.push(line);
            continue;
        }
        notes.push(note);
        const rest = line.slice(0, i).trimEnd();
        if (rest.trim()) lines.push(rest);
    }
    return { body: lines.join('\n').trim(), instruction: notes.join('\n') };
}

// Short, common words that tell Latin-letter languages apart. Shared words count for each language
// that has them; the distinct ones decide.
const COMMON_WORDS = {
    English: 'the and i you he she it it\'s no yes oh okay ok hi hello hey is are was were i\'m don\'t can\'t didn\'t what this that with have has my your not of to in for on just me we they be do did will would there here so but',
    German: 'ich du und nicht ist bin bist der die das ein eine einen mit mich mir dich dir hab habe hast auf zu auch noch was wie wir ihr sie es kein keine nein ja schon aber doch nur sehr hier jetzt',
    Spanish: 'el la los las que yo tú es estoy eres soy no sí pero muy por para con una uno qué cómo aquí hola mi me te lo del al está tengo hay esto eso ya',
    French: 'le la les je tu il elle est suis pas ne et un une des du avec pour que qui c\'est j\'ai mais oui non moi toi très ici ça vous nous',
    Portuguese: 'o os as eu você não é sou está estou um uma com para que mas muito aqui isso meu minha tenho do da em obrigado também já',
    Italian: 'il lo gli io tu è sono sei non che un una con per ma molto qui questo mi ti ho hai della del sì ciao anche già',
};
const WORD_SETS = Object.fromEntries(Object.entries(COMMON_WORDS).map(([k, v]) => [k, new Set(v.split(' '))]));
// Letters that belong to one language only.
const LETTER_HINTS = { German: /[ßäöü]/i, Spanish: /[ñ¿¡]/i, French: /[œçêèëîïûù]/i, Portuguese: /[ãõ]/i };

/** Best guess among the Latin-letter languages, or '' when it is too close or too short to tell. */
export function guessLatinLanguage(text) {
    const words = String(text ?? '').toLowerCase().replace(/[’`]/g, '\'').match(/[\p{L}']+/gu) || [];
    const score = {};
    for (const lang of Object.keys(WORD_SETS)) {
        let n = 0;
        for (const w of words) if (WORD_SETS[lang].has(w)) n++;
        if (LETTER_HINTS[lang]?.test(text)) n += 2;
        score[lang] = n;
    }
    const ranked = Object.entries(score).sort((a, b) => b[1] - a[1]);
    const [best, second] = ranked;
    if (!best || best[1] < 1 || best[1] === second[1]) return '';
    return best[0];
}

/**
 * Is the text in the target language?
 * 'target' = looks like it, 'other' = another language, 'unknown' = cannot tell (short, or too close).
 * Only Latin-letter targets are judged; for other targets the answer is always 'other'.
 */
export function judgeLanguage(text) {
    const lang = targetLanguageName(getSettings());
    if (!LATIN_TARGETS.has(lang) || NON_LATIN_LETTER.test(String(text ?? ''))) return 'other';
    const guess = guessLatinLanguage(text);
    if (!guess) return 'unknown';
    return guess === lang ? 'target' : 'other';
}

/**
 * Correction needs text in the target language. True when fewer than 3 in 10 words are in Latin letters
 * (a Korean line with maybe a name in it) while the target is a Latin-letter language.
 * A few Korean words in an English line stay false: correction puts those in the target language.
 */
export function mostlyOtherLanguage(text) {
    if (!LATIN_TARGETS.has(targetLanguageName(getSettings()))) return false;
    // Counted in words: one Korean word holds as much as one English word, and a name stays one word.
    const words = String(text ?? '').match(/\p{L}+/gu) || [];
    if (!words.length) return false;
    const latin = words.filter(w => /\p{Script=Latin}/u.test(w)).length;
    return latin / words.length < 0.3;
}

/** Why a text should not be sent at all, or '' if it can be. (Text already in the target language is handled by the mode.) */
export function precheck(text) {
    const trimmed = String(text ?? '').trim();
    if (!trimmed) return 't_empty_input';
    if (trimmed.startsWith('/')) return 't_slash';
    if (!ANY_LETTER.test(trimmed)) return 't_no_letters';
    return '';
}

/**
 * Send messages to the chosen connection profile, without the RP preset or instruct template.
 * @param {{role:string,content:string}[]} messages
 * @param {AbortSignal} signal
 * @param {number} [maxTokens]
 */
export async function requestCompletion(messages, signal, maxTokens) {
    const ctx = SillyTavern.getContext();
    const s = getSettings();
    const svc = ctx.ConnectionManagerRequestService;
    if (!svc) throw new TranslateError('t_feature_missing', { name: 'ConnectionManagerRequestService' });
    if (ctx.extensionSettings?.disabledExtensions?.includes('connection-manager')) throw new TranslateError('t_cm_off');
    if (!s.profileId) throw new TranslateError('t_no_profile');

    let profile;
    try { profile = svc.getProfile(s.profileId); } catch { throw new TranslateError('t_profile_missing'); }

    const isText = profile?.mode === 'tc';
    const prompt = isText ? messagesToText(messages) : messages;

    let res;
    try {
        res = await svc.sendRequest(s.profileId, prompt, maxTokens ?? s.maxTokens, {
            stream: false,
            signal,
            extractData: true,
            includePreset: false,
            includeInstruct: false,
        });
    } catch (e) {
        if (signal?.aborted || e?.name === 'AbortError') throw e;
        const msg = e?.cause?.message || e?.message || String(e);
        throw new TranslateError('t_request_failed', { msg: msg.slice(0, 200) });
    }
    const content = typeof res === 'string' ? res : (res?.content ?? '');
    return String(content);
}

/** Remove wrappers models sometimes add around the answer. */
export function cleanResult(raw) {
    let out = String(raw ?? '');
    out = out.replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '');
    out = out.trim();
    // whole answer wrapped in a code fence
    const fence = /^```[\w-]*\n([\s\S]*?)\n```$/.exec(out);
    if (fence) out = fence[1].trim();
    // whole answer wrapped in <source>/<translation>/<output>
    const wrap = /^<(source|translation|output|result)>\s*([\s\S]*?)\s*<\/\1>$/i.exec(out);
    if (wrap) out = wrap[2].trim();
    // leading label line
    out = out.replace(/^(translation|translated text|output|result|번역)\s*[:：]\s*\n?/i, '');
    return out.trim();
}

/**
 * Keep the source's ellipsis style. When the source writes every ellipsis the same way
 * (e.g. always ".." or always "..."), use that same form in the result.
 * Mixed or absent styles are left alone.
 * @param {string} source
 * @param {string} result
 */
export function matchEllipses(source, result) {
    const runs = String(source ?? '').match(/\.{2,}|…+/g);
    if (!runs) return result;
    const style = runs[0];
    if (!runs.every(r => r === style)) return result;
    return String(result ?? '').replace(/\.{2,}|…+/g, style);
}

const QUOTE_PAIRS = { '"': '"', '“': '”', '「': '」', '『': '』', '«': '»' };
const ANY_QUOTE = /["“”「」『』«»]/;

/**
 * Quotes around a translated line, by the user's choice.
 * keep = as the model wrote it; source = drop one pair wrapping the whole result when the source has no quotes;
 * always = wrap a plain one-line result that has no quotes or *actions* in "...".
 * @param {string} source
 * @param {string} result
 * @param {'keep'|'source'|'always'} how
 */
export function applyQuotes(source, result, how) {
    const out = String(result ?? '');
    if (how === 'source') {
        if (ANY_QUOTE.test(source)) return out;
        const m = /^\s*(["“「『«])([\s\S]*)(["”」』»])\s*$/.exec(out);
        if (!m || QUOTE_PAIRS[m[1]] !== m[3]) return out;
        const inner = m[2];
        // Only one pair around everything: inner text must not hold another quote of the same kind.
        if (inner.includes(m[1]) || inner.includes(m[3]) || !inner.trim()) return out;
        return inner.trim();
    }
    if (how === 'always') {
        const text = out.trim();
        if (!text || ANY_QUOTE.test(text) || text.includes('*') || text.includes('\n')) return out;
        return `"${text}"`;
    }
    return out;
}

function count(text, ch) {
    return text.split(ch).length - 1;
}

/**
 * Check the result. Returns an i18n error key, or '' if it looks fine.
 * @param {string} source
 * @param {string} result
 * @param {string[]} speakerNames names that must not start a line (continuing the chat)
 */
// Notes about the task ("The source is…", "Keep it one line…", "Wait, that adds…") that some models
// write in their own paragraph next to the line. Only checked when the source is one paragraph
// and the result is several, so normal multi-paragraph lines are left alone.
// Only phrases that talk about the task itself: everyday words (wait, let me, translate, instructions)
// show up in real lines too, e.g. when a model puts an *action* and the line in separate paragraphs.
const NOTE_WORDS = /(\bthe source (is|was|says|text|line)\b|<\/?source>|\bsource (text|line)\b|\bstyle[_ ]preset\b|\bkeep it (one line|on one line|to one line|short)\b|\boutput only\b|\bthe (original|user'?s?) (line|text)\b|\b(that|this) adds (a |an )?(new|extra)\b)/i;

function leakedNotes(source, result) {
    const paragraphs = text => text.split(/\n\s*\n/).map(x => x.trim()).filter(Boolean);
    if (paragraphs(source).length > 1) return false;
    const parts = paragraphs(result);
    if (parts.length < 2 || NOTE_WORDS.test(source)) return false;
    return parts.some(x => NOTE_WORDS.test(x));
}

export function validateResult(source, result, speakerNames = []) {
    const s = getSettings();
    if (!result.trim()) return 't_bad_empty';
    if (/<\/?think/i.test(result) || /^(thinking|reasoning)\s*[:：]/im.test(result)) return 't_bad_reasoning';
    if (leakedNotes(source, result)) return 't_bad_reasoning';

    const lang = targetLanguageName(s);
    if (lang !== 'Korean') {
        const hangul = (result.match(HANGUL) || []).length;
        const letters = (result.match(/\p{L}/gu) || []).length || 1;
        const sourceHangul = (source.match(HANGUL) || []).length;
        if (sourceHangul && hangul / letters > 0.15) return 't_bad_source_left';
    }

    for (const name of speakerNames) {
        if (!name) continue;
        const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp(`^\\s*${esc}\\s*[:：]`, 'm').test(result) && !new RegExp(`^\\s*${esc}\\s*[:：]`, 'm').test(source)) {
            return 't_bad_continued';
        }
    }
    if (result.length > Math.max(600, source.length * 6)) return 't_bad_continued';

    // Straight double quotes and asterisks come in pairs; an odd count the source does not have means a cut-off.
    for (const ch of ['"', '*']) {
        if (count(result, ch) % 2 === 1 && count(source, ch) % 2 === 0 && count(source, ch) > 0) return 't_bad_cut';
    }
    const curlyOpen = count(result, '“');
    const curlyClose = count(result, '”');
    if (curlyOpen > curlyClose) return 't_bad_cut';
    return '';
}
