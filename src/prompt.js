import { getSettings, targetLanguageName } from './settings.js';

const STRENGTH_RULES = {
    minimal: 'Strength: minimal. Fix only clear errors: grammar, spelling, wrong word forms, and words that do not exist or do not mean what the user wants. Leave everything that is already correct exactly as it is, even where a native speaker might put it differently.',
    normal: 'Strength: normal. Fix clear errors, and also wording a native speaker would clearly find wrong, confusing or odd. Leave wording that is fine but only different from how you would write it.',
    natural: 'Strength: natural. Fix errors and reword anything that sounds non-native, so the whole message reads as if a fluent native speaker wrote it. The meaning and the speaker\'s voice still stay.',
};

function correctInstructions(lang, strength, explain, whyLang) {
    return [
        `You correct one roleplay message that the user wrote in ${lang} for their own character. ${lang} is not their first language.`,
        '',
        'Rules:',
        `1. ${STRENGTH_RULES[strength] || STRENGTH_RULES.normal}`,
        '2. Keep the meaning, intent and emotional intensity exactly as written. Keep the speaker\'s own voice and register: casual stays casual, rough stays rough; do not turn it into literary prose.',
        `3. Parts written in another language (for example Korean) are not in ${lang} yet. Write them as the natural ${lang} the user means, fitting the rest of the message. Mark each such part as rendered, never as error or awkward: it is not a mistake.`,
        '4. Never add actions, results, feelings, sounds, descriptions or dialogue that are not in the source. If something is unclear, choose the narrower reading. (Rule 11 is the one exception.)',
        '5. Reference material is only for understanding: who is who, how they relate, and what objects, abilities and names are and how they physically work. Do not copy details from it into the output.',
        '6. When an object or ability is involved and its verb is wrong, choose the verb that fits how it actually moves.',
        '7. Match the point of view (first/third person) and tense of the user\'s earlier messages in <recent_conversation>.',
        '8. Keep paragraph breaks, quotation mark style, asterisks and other markup exactly as in the source. Write ellipses exactly as the source does: ".." stays "..", "..." stays "...".',
        '9. Use the spellings of names and terms given in the reference material. If a name in the source is an obvious misspelling of a name in the reference material, use the reference spelling. Never swap in a different person.',
        '10. Do not bring in stock AI phrasing or the phrases listed under <avoid_phrases>.',
        '11. If <one_time_instruction> says what the user means or wants the line to do (for example "asking them to wait"), that is the intended meaning, and the source may be only a rough try at it. Rewrite the line so it clearly says that in natural ' + lang + ', adding the words it needs, at any strength. This is not adding content. Mark the change as error or awkward, whichever fits, so the user learns how to say it.',
        ...(explain ? ['12. Tone notes: also look at words you left as they are. If some clearly sound ruder, colder, stiffer, more childish or cruder than the user likely means here, or are rarely used, old-fashioned or textbook-like, add a tone note. Do not change those words for it. At most 2 tone notes, and none when nothing clearly stands out. Wording that fits a voice the user chose (<style_preset>, the notes, or how <user_character> talks) is intended: never add a tone note for it.'] : []),
        '',
        'Answer in exactly this shape and nothing else:',
        '<corrected>',
        'the whole corrected message',
        '</corrected>',
        '<changes>',
        explain
            ? '<fix type="error"><from>exact original words</from><to>new words</to><why>reason</why></fix>'
            : '<fix type="error"><from>exact original words</from><to>new words</to></fix>',
        '</changes>',
        'One <fix> per change, in the order they appear. type is one of: error (clearly wrong), awkward (correct but a native speaker would find it odd), taste (optional, a matter of preference), meaning (the change may shift what the user meant; use it when you are not sure what they meant), rendered (a part written in another language that you put into the target language)' + (explain ? ', tone (a tone note from rule 12: <from> and <to> are both the exact words as they stand in the corrected message, unchanged; <why> says how they come across and a more neutral way to say it).' : '.'),
        explain
            ? `<why> is one short, plain sentence in ${whyLang} for a learner: what was wrong and why the new words fit. No grammar jargon where plain words work.`
            : 'Do not explain the changes.',
        'If nothing needs changing, give the message unchanged and an empty <changes></changes>.',
    ].join('\n');
}

function fixedInstructions(lang, mode) {
    if (mode === 'interpret') {
        return [
            `You turn one roleplay message that the user wrote for their own character into natural ${lang}.`,
            'The user writes fast and loosely: typos, abbreviations, missing spaces, broken grammar, slang, half-sentences and notes to you about how it should feel. Work out what they mean and write it as the line they would have written if they were a fluent native writer.',
            '',
            'Rules:',
            '1. Rebuild the message as a finished scene line in the target language. Reorder and rephrase freely so it reads naturally.',
            '2. Words that direct the writing rather than happen in the scene (for example "more dramatic", "kind of awkward", "slowly") are not translated. Show them through verb choice, rhythm and wording instead.',
            '3. Never add actions, results, feelings, sounds, descriptions or dialogue that are not in the source. If something is unclear, choose the narrower reading.',
            '4. Reference material is only for understanding: who is who, how they relate, and what objects, abilities and names are and how they physically work. Do not copy details from it into the output.',
            '5. When an object or ability is involved, think about how it actually moves and choose the verb that fits that motion.',
            '6. When words run together without spaces, or a phrase can be split or read more than one way, take the reading that is most common and fits this scene best (for example Korean "나물좀줘" is usually "나 물 좀 줘", not "나물 좀 줘", unless the scene is about food). Korean and similar languages often leave out who or what a line is about. Do not fill that gap with \"you\" by default; work it out from the scene, since a reaction can be about the situation rather than the listener. If the scene does not settle it, choose wording that stays just as open.',
            '7. Keep the emotional intensity and the speaker\'s voice and register. Casual stays casual; do not turn it into literary prose.',
            '8. Avoid stock AI phrasing and the phrases listed under <avoid_phrases>.',
            '9. Match the point of view (first/third person) and tense of the user\'s earlier messages in <recent_conversation>.',
            '10. Keep paragraph breaks and the quotation mark and asterisk style of the source. Write ellipses exactly as the source does: ".." stays "..", "..." stays "...", and never turn dots into the single "…" character unless the source uses it.',
            '11. Use the spellings of names and terms given in the reference material. If a name in the source is an obvious misspelling of a name in the reference material (off by a letter or two, and that person fits the scene), use the reference spelling. Never swap in a different person. Any other name stays as written, in its usual English spelling.',
            `12. Output only the ${lang} text. No notes, no explanations, no surrounding quotes, no labels. Do not continue the conversation.`,
        ].join('\n');
    }
    return [
        `You turn one roleplay message that the user wrote for their own character into natural ${lang}.`,
        `You are not a translation engine. Write what this person, in this scene, would actually say and do if they were a native ${lang} speaker.`,
        '',
        'Rules:',
        '1. Keep the meaning, intent and emotional intensity exactly as written. Do not soften it, do not make it more dramatic.',
        '2. Paraphrase freely wherever word-for-word wording would sound unnatural. Idioms become natural idioms.',
        '3. Never add actions, results, feelings, sounds, descriptions or dialogue that are not in the source. If something is unclear, choose the narrower reading. Korean and similar languages often leave out who or what a line is about. Do not fill that gap with \"you\" by default; work it out from the scene, since a reaction can be about the situation rather than the listener. If the scene does not settle it, choose wording that stays just as open.',
        '4. Reference material is only for understanding: who is who, how they relate, and what objects, abilities and names are and how they physically work. Do not copy details from it into the output.',
        '5. When an object or ability is involved, think about how it actually moves and choose the verb that fits that motion.',
        '6. Keep the speaker\'s own voice and register. Rough, casual or clumsy speech stays that way; do not polish it into literary prose.',
        '7. Avoid stock AI phrasing and the phrases listed under <avoid_phrases>. If the same expression repeats in the source, vary it only when the meaning is truly the same.',
        '8. Match the point of view (first/third person) and tense of the user\'s earlier messages in <recent_conversation>.',
        '9. Keep paragraph breaks, quotation mark style, asterisks and other markup exactly as in the source. Write ellipses exactly as the source does: ".." stays "..", "..." stays "...", and never turn dots into the single "…" character unless the source uses it.',
        '10. Use the spellings of names and terms given in the reference material. Never replace a name, nickname or form of address written in the source with a different character\'s name. A name that is not in the reference material stays the name the source wrote, in its usual English spelling.',
        '11. Parts already written in the target language stay as they are.',
        `12. Output only the ${lang} text. No notes, no explanations, no surrounding quotes, no labels. Do not continue the conversation.`,
    ].join('\n');
}

const STANDING_RULE = 'The blocks below the character information hold the user\'s standing wishes for how their lines read: <extra_instructions> for all chats, <persona_notes> for the character they play now, <character_notes> for talking with this other character, <style_preset> for the current scene. Where they disagree, the later block wins, and <one_time_instruction> wins over all of them. These notes may also hold background facts: use those only for understanding, like other reference material, and never add facts, actions, events or details that are not in the source. Wording a wish asks for (slang, swearing, fillers, speech habits, attitude) is voice, not added content: use it as the wish says.';

// In correction the strength sets how much may change; standing wishes shape wording only inside that.
const CORRECT_STANDING_RULE = {
    minimal: 'In this correction the strength above decides how much may change. Apply these wishes only to the words you fix; do not change correct sentences for them.',
    normal: 'In this correction the strength above decides how much may change. Apply these wishes to the words you change; do not rewrite correct sentences just for them.',
    natural: 'In this correction apply these wishes throughout, while keeping the meaning.',
};

// Japanese and Chinese lines came back without sentence marks when the source had none (or had "."),
// because the "keep the source's markup" rule was read as covering punctuation too.
const CJK_TARGET = /japanese|chinese|cantonese|mandarin|日本|中文|中国|粤|廣東|广东/i;

function punctuationRule(lang) {
    if (!CJK_TARGET.test(lang)) return '';
    return `Punctuation: punctuate the ${lang} text the way native ${lang} writing does, with its own full-width sentence marks (。、！？ and so on), even where the source has no punctuation or uses ".". Keeping the source's markup is about paragraph breaks, quotation marks and asterisks: keep straight double quotes "..." for dialogue as the source has them, and put the ${lang} sentence marks inside them. Ellipses still follow the source.`;
}

// The sheet's way of talking is the weakest wish: the user's own wording and every chosen wish come first.
const VOICE_RULE = 'Voice: if <user_character> says how that character talks (register, politeness, speech habits), write their lines in that voice. It is the weakest wish: where the source clearly uses another register, the source wins, and the standing wishes below (<extra_instructions>, notes, <style_preset>) and <one_time_instruction> win over it. The voice only shapes wording; never add pet phrases, details or lines that are not in the source.';
const VOICE_RULE_CORRECT = ' In this correction it only shapes the words you change.';

const INSTRUCTION_RULE = 'If <one_time_instruction> is given, it is the user\'s own request for this message only. Follow it, even where it changes the rules above. Never write the instruction itself into the output.';

function block(tag, text, attrs = '') {
    const body = String(text ?? '').trim();
    if (!body) return '';
    return `<${tag}${attrs ? ' ' + attrs : ''}>\n${body}\n</${tag}>`;
}

function attr(name, value) {
    return `${name}="${String(value ?? '').replace(/"/g, '\'')}"`;
}

/**
 * Build chat messages in a cache-friendly order:
 * fixed rules (per mode) → wording rules → persona → character → standing wishes (extra, persona note, style)
 * → lorebook/notes → recent turns → source → one-time instruction.
 * @param {string} source
 * @param {Awaited<ReturnType<import('./refs.js').gatherReferences>>} refs
 */
export function buildMessages(source, refs, opts = {}) {
    const s = getSettings();
    const lang = targetLanguageName(s);
    const mode = ['interpret', 'correct'].includes(opts.mode) ? opts.mode : 'translate';
    const strength = opts.strength || s.correctStrength;
    const instruction = String(opts.instruction ?? '').trim();

    const avoid = String(s.avoidPhrases || '').split('\n').map(x => x.trim()).filter(Boolean);
    const systemParts = [
        mode === 'correct' ? correctInstructions(lang, strength, Boolean(opts.explain), opts.whyLang || 'English') : fixedInstructions(lang, mode),
        punctuationRule(lang),
        INSTRUCTION_RULE,
        mode === 'correct' ? VOICE_RULE + VOICE_RULE_CORRECT : VOICE_RULE,
        block('avoid_phrases', avoid.map(x => `- ${x}`).join('\n')),
    ];
    if (refs.persona) {
        systemParts.push(block('user_character', refs.persona.text || '(no description)', attr('name', refs.persona.name)));
    }
    if (refs.character) {
        systemParts.push(block('other_character', refs.character.text, attr('name', refs.character.name)));
    }
    // Standing wishes go last in the system part: switching the style preset then keeps
    // everything above it (rules, characters) the same, so it stays cached.
    const standing = [
        block('extra_instructions', s.extraInstructions),
        refs.personaNote ? block('persona_notes', refs.personaNote.text, attr('name', refs.personaNote.name)) : '',
        refs.charNote ? block('character_notes', refs.charNote.text, attr('name', refs.charNote.name)) : '',
        refs.style ? block('style_preset', refs.style.text, attr('name', refs.style.name)) : '',
    ].filter(Boolean);
    if (standing.length) {
        systemParts.push(mode === 'correct' ? `${STANDING_RULE} ${CORRECT_STANDING_RULE[strength] || CORRECT_STANDING_RULE.normal}` : STANDING_RULE, ...standing);
    }

    const userParts = [];
    if (refs.entries.length) {
        const body = refs.entries.map(e => block('entry', e.text, attr('title', e.title))).join('\n');
        userParts.push(block('reference_notes', body));
    }
    if (refs.recent.length) {
        const body = refs.recent.map(r => `${r.name}${r.isUser ? ' (user)' : ''}: ${r.text}`).join('\n\n');
        userParts.push(block('recent_conversation', body));
    }
    userParts.push(`<source>\n${source}\n</source>`);
    // Changes every time, so it comes last (keeps the part before it cacheable).
    if (instruction) userParts.push(block('one_time_instruction', instruction));
    // A chosen style goes at the very end, where models pay most attention; correction keeps it inside the strength.
    const styleNudge = refs.style && (mode !== 'correct' || strength === 'natural')
        ? ` Make the <style_preset> "${String(refs.style.name).replace(/"/g, "")}" clearly heard in the wording of the lines that are there, while keeping the meaning. Do not add new sentences or remarks for it; change the wording inside each line instead. A filler word is not needed on most lines.`
        : '';
    userParts.push(mode === 'interpret'
        ? `Work out what the text inside <source> means and write it as a natural ${lang} scene line.${styleNudge} Output only the result.`
        : mode === 'correct'
            ? `Correct the text inside <source> as described.${styleNudge} Answer only in the <corrected> and <changes> shape.`
            : `Rewrite the text inside <source> as natural ${lang}.${styleNudge} Output only the result.`);

    return [
        { role: 'system', content: systemParts.filter(Boolean).join('\n\n') },
        { role: 'user', content: userParts.filter(Boolean).join('\n\n') },
    ];
}

/**
 * @param {string} name
 * @param {string} cardText
 * @param {'char'|'persona'} [kind] persona = the sheet of the character the user plays
 */
export function buildSummaryMessages(name, cardText, kind = 'char') {
    const persona = kind === 'persona';
    const src = persona ? 'sheet' : 'card';
    const tag = persona ? 'persona_sheet' : 'card';
    return [
        {
            role: 'system',
            content: [
                'You write compact reference sheets that help a translator render roleplay lines correctly.',
                persona
                    ? 'The sheet is for the character the user plays; the translator renders that character\'s own lines.'
                    : 'The card describes the other character in the scene.',
                `Write in English, at most about 200 words, using only facts the ${src} states. Where the ${src} covers them, these matter most:`,
                '- name, and how others address them',
                '- how they speak (register, habits)',
                '- key relationships',
                '- names and terms that belong to this character or setting (named objects, abilities, places, groups): what each is and how it physically works or is used',
                'Skip ordinary words any translator already knows (for example: sword, castle, magic, spell, mage, village, merchant).',
                `Write a line only when the ${src} gives something for it. If the ${src} says nothing about a point, write nothing about it.`,
                'Never write lines like these: "The sheet names no relationships." "No other form of address is given." "Speaks with no stated habits."',
                'Keep {{user}}, {{char}} and any other {{...}} marker exactly as written. Do not replace them with names.',
                `Plain lines, no story, no opinions, no closing note. Never longer than the ${src} itself.`,
            ].join('\n'),
        },
        { role: 'user', content: `<${tag} name="${String(name).replace(/"/g, '\'')}">\n${cardText}\n</${tag}>` },
    ];
}

// A sentence that only says the sheet lacks something ("the card gives no other form of address").
const ABOUT_SOURCE = /\b(sheet|card|source|profile)\b/i;
const NEGATIVE = /\b(no|not|none|nothing|never|without)\b/i;
const ONLY_HAS = /\b(sheet|card|source|profile)\s+(only\s+)?(contains|gives|lists|has|includes|provides|mentions|says)\s+only\b/i;
const NOT_STATED = /\b(no|not|none|nothing)\b[^.;]*\b(stated|given|specified|listed|mentioned|recorded|provided|described)\b/i;

function saysNothing(sentence) {
    return (ABOUT_SOURCE.test(sentence) && NEGATIVE.test(sentence)) || NOT_STATED.test(sentence) || ONLY_HAS.test(sentence);
}

/**
 * Drop sentences that only say something is missing. Lines left empty go too.
 * Returns '' when nothing real is left.
 */
export function tidySummary(text) {
    const out = [];
    for (const line of String(text ?? '').split('\n')) {
        const parts = line.split(/(?<=[.;!?])\s+/);
        const kept = parts.filter(p => !saysNothing(p));
        if (kept.length === parts.length) { out.push(line); continue; }
        let rest = kept.join(' ').trimEnd().replace(/;$/, '.');
        // Only a bullet, a label or markup left: drop the line.
        const bare = rest.replace(/[-*#>•_`]/g, '').replace(/^[^:]{0,40}:\s*$/, '').trim();
        if (bare.length < 2) continue;
        out.push(rest);
    }
    // A heading line ("Terms:") whose items were all dropped.
    const lines = out.filter((l, i) => !(/:\s*$/.test(l.trim()) && !/\S/.test(out[i + 1] ?? '')));
    const joined = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    const real = joined.replace(/[-*#>•_`:]/g, '').trim();
    return real.length < 3 ? '' : joined;
}

function unwrapTag(text, tag) {
    const m = new RegExp(`<${tag}>\\s*([\\s\\S]*?)\\s*</${tag}>`, 'i').exec(text);
    return m ? m[1] : null;
}

/**
 * Read a correction answer. text: the corrected message. fixes: list, or null when the list could not be read.
 * Without <corrected>, whatever is left outside <changes> is taken as the message.
 */
export function parseCorrection(raw) {
    const out = String(raw ?? '');
    let text = unwrapTag(out, 'corrected');
    const changes = unwrapTag(out, 'changes');
    const tagged = text !== null;
    if (!tagged) text = out.replace(/<changes>[\s\S]*?(<\/changes>|$)/i, '').replace(/<\/?corrected>/gi, '');
    let fixes = null;
    if (changes !== null) {
        fixes = [];
        const re = /<fix\b([^>]*)>([\s\S]*?)<\/fix>/gi;
        let m;
        while ((m = re.exec(changes))) {
            const type = (/type\s*=\s*["']?([a-z]+)/i.exec(m[1])?.[1] || '').toLowerCase();
            const from = unwrapTag(m[2], 'from');
            const to = unwrapTag(m[2], 'to');
            if (from === null || to === null) continue;
            fixes.push({
                type: ['error', 'awkward', 'taste', 'meaning', 'rendered', 'tone'].includes(type) ? type : 'awkward',
                from: from.trim(), to: to.trim(), why: (unwrapTag(m[2], 'why') || '').trim(),
            });
        }
        // A list with text in it but no readable fix is broken, not empty.
        if (!fixes.length && /<fix\b/i.test(changes)) fixes = null;
    }
    return { text: text.trim(), fixes, tagged };
}

/** Flatten messages to plain text for text-completion profiles (no instruct template is mixed in). */
export function messagesToText(messages) {
    return messages.map(m => m.content).join('\n\n') + '\n\n';
}

export function messagesForDisplay(messages) {
    return messages.map(m => `### ${m.role}\n${m.content}`).join('\n\n');
}
