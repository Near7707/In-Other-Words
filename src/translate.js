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

/** True when the text already looks like it is in the target language (Latin-letter targets only). */
export function looksLikeTarget(text) {
    const lang = targetLanguageName(getSettings());
    return LATIN_TARGETS.has(lang) && !NON_LATIN_LETTER.test(String(text ?? ''));
}

/** Why a text should not be translated, or '' if it should. */
export function precheck(text) {
    const s = getSettings();
    const trimmed = String(text ?? '').trim();
    if (!trimmed) return 't_empty_input';
    if (trimmed.startsWith('/')) return 't_slash';
    if (!ANY_LETTER.test(trimmed)) return 't_no_letters';
    const lang = targetLanguageName(s);
    if (LATIN_TARGETS.has(lang) && !NON_LATIN_LETTER.test(trimmed)) return 't_already_target';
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

function count(text, ch) {
    return text.split(ch).length - 1;
}

/**
 * Check the result. Returns an i18n error key, or '' if it looks fine.
 * @param {string} source
 * @param {string} result
 * @param {string[]} speakerNames names that must not start a line (continuing the chat)
 */
export function validateResult(source, result, speakerNames = []) {
    const s = getSettings();
    if (!result.trim()) return 't_bad_empty';
    if (/<\/?think/i.test(result) || /^(thinking|reasoning)\s*[:：]/im.test(result)) return 't_bad_reasoning';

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
