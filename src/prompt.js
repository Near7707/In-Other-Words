import { getSettings, targetLanguageName } from './settings.js';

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

const STANDING_RULE = 'The blocks below the character information hold the user\'s standing wishes for how their lines read: <extra_instructions> for all chats, <persona_notes> for the character they play now, <character_notes> for talking with this other character, <style_preset> for the current scene. Where they disagree, the later block wins, and <one_time_instruction> wins over all of them. These notes may also hold background facts: use those only for understanding, like other reference material, and never add anything that is not in the source.';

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
    const mode = opts.mode === 'interpret' ? 'interpret' : 'translate';
    const instruction = String(opts.instruction ?? '').trim();

    const avoid = String(s.avoidPhrases || '').split('\n').map(x => x.trim()).filter(Boolean);
    const systemParts = [
        fixedInstructions(lang, mode),
        INSTRUCTION_RULE,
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
    if (standing.length) systemParts.push(STANDING_RULE, ...standing);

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
    userParts.push(mode === 'interpret'
        ? `Work out what the text inside <source> means and write it as a natural ${lang} scene line. Output only the result.`
        : `Rewrite the text inside <source> as natural ${lang}. Output only the result.`);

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
    return [
        {
            role: 'system',
            content: [
                'You write compact reference sheets that help a translator render roleplay lines correctly.',
                persona
                    ? 'This sheet is for the character the user plays; the translator renders that character\'s own lines. From the persona sheet, write in English, at most about 200 words:'
                    : 'From the character card, write in English, at most about 200 words:',
                `- name, and how others address them (only if the ${persona ? 'sheet' : 'card'} says)`,
                '- how they speak (register, habits)',
                '- key relationships',
                '- names and terms that belong to this character or setting (named objects, abilities, places, groups): what each is and how it physically works or is used',
                '- skip ordinary words any translator already knows (for example: sword, castle, village, merchant)',
                `Plain lines, no story, no opinions, nothing that is not in the ${persona ? 'sheet' : 'card'}.`,
                `Leave out any point the ${persona ? 'sheet' : 'card'} says nothing about. Never write that something is missing, unknown or not given, and add no closing note.`,
                `Never make it longer than the ${persona ? 'sheet' : 'card'} itself. If it is already short, keep its facts in a few short lines.`,
            ].join('\n'),
        },
        { role: 'user', content: `<${persona ? 'persona_sheet' : 'card'} name="${String(name).replace(/"/g, '\'')}">\n${cardText}\n</${persona ? 'persona_sheet' : 'card'}>` },
    ];
}

/** Flatten messages to plain text for text-completion profiles (no instruct template is mixed in). */
export function messagesToText(messages) {
    return messages.map(m => m.content).join('\n\n') + '\n\n';
}

export function messagesForDisplay(messages) {
    return messages.map(m => `### ${m.role}\n${m.content}`).join('\n\n');
}
