import { getSettings, saveSettings } from './settings.js';
import { getLanguage } from './i18n.js';
import { uid } from './util.js';

// Starter speaking styles. Each one only changes how lines sound, never what they say.
// `def` marks which starter a preset came from, so "Add starter styles" adds only the missing ones.
const STARTERS = [
    {
        def: 'calm',
        en: ['Calm', 'Quiet and even. Few exclamation marks.'],
        ko: ['차분하게', '조용하고 담담하게. 느낌표는 적게.'],
    },
    {
        def: 'playful',
        en: ['Playful', 'Light and teasing, with a bouncy rhythm.'],
        ko: ['장난스럽게', '가볍고 장난기 있게. 살짝 놀리는 느낌, 리듬감 있는 말.'],
    },
    {
        def: 'warm',
        en: ['Warm', 'Kind and caring toward the listener. Soften sharp words.'],
        ko: ['다정하게', '따뜻하고 상대를 아끼는 느낌. 날카로운 말은 부드럽게.'],
    },
    {
        def: 'blunt',
        en: ['Blunt', 'Short and dry. Cut extra words and exclamations; say only what is needed.'],
        ko: ['무뚝뚝하게', '짧고 건조하게. 꾸밈말과 감탄은 줄이고 할 말만.'],
    },
    {
        def: 'cold',
        en: ['Cold', 'Cold and cutting. Sarcasm is fine. Swear words only where the source has them.'],
        ko: ['날카롭게', '차갑고 날이 선 말투. 비꼬는 느낌은 괜찮지만, 욕은 원문에 있을 때만.'],
    },
    {
        def: 'polite',
        en: ['Polite', 'Courteous and formal. Avoid slang and abbreviations.'],
        ko: ['정중하게', '예의 바르고 격식 있게. 줄임말과 속어는 피함.'],
    },
    {
        def: 'cocky',
        en: ['Cocky', 'Swaggering and cocky, like a street punk. Drawl and talk down to the listener: lazy fillers natural in the target language (in English, things like huh or man), smug or mocking endings, bragging. Most lines need no filler; use one only now and then, without repeating the same one, only where it sounds natural, and never one that changes the meaning (such as a word for "no" on a line that agrees). Swear freely where it fits the attitude, strong words too, but do not fill every sentence with swearing, and keep the meaning.'],
        ko: ['불량하게', '껄렁하고 건방지게, 양아치처럼. 늘어지는 말(대상 언어에서 자연스러운 것으로, 영어라면 huh·man 같은), 상대를 깔보는 말끝, 허세와 비아냥. 대부분의 문장에는 말버릇이 필요 없다. 가끔만, 같은 것을 반복하지 말고, 자연스러운 자리에만 쓰고, 뜻을 바꾸는 말버릇은 쓰지 말 것(동의하는 말에 "아니"라는 뜻의 말을 붙이는 것 등). 태도에 맞으면 센 욕도 자유롭게 섞되, 모든 문장을 욕으로 채우지는 말고 뜻은 그대로.'],
    },
];

// Older starter texts. A starter still holding one of these (never edited) gets the new text.
const OLD_TEXTS = {
    cocky: {
        en: ['Swaggering and cocky, like a street punk. Drawl and talk down to the listener: lazy fillers natural in the target language (in English, things like huh or man), smug or mocking endings, bragging. Put a filler only where it sounds natural, and never one that changes the meaning (such as a word for "no" on a line that agrees). Swear freely where it fits the attitude, strong words too, but do not fill every sentence with swearing, and keep the meaning.', 'Swaggering and cocky, like a street punk. Drawl and talk down to the listener: lazy fillers natural in the target language (in English, things like nah or huh), smug or mocking endings, bragging. Swear freely where it fits the attitude, strong words too, but do not fill every sentence with swearing, and keep the meaning.', 'Swaggering and cocky, like a street punk. Drawl and talk down to the listener: lazy fillers (nah, huh), smug or mocking endings, bragging. Swear freely where it fits the attitude, strong words too, but do not fill every sentence with swearing, and keep the meaning.', 'Swaggering and rude, like a punk. Brush the listener off, mix in bragging and mockery. Slang is fine; swear words only where the source has them.'],
        ko: ['껄렁하고 건방지게, 양아치처럼. 늘어지는 말(대상 언어에서 자연스러운 것으로, 영어라면 huh·man 같은), 상대를 깔보는 말끝, 허세와 비아냥. 말버릇은 자연스러운 자리에만, 뜻을 바꾸는 말버릇은 쓰지 말 것(동의하는 말에 "아니"라는 뜻의 말을 붙이는 것 등). 태도에 맞으면 센 욕도 자유롭게 섞되, 모든 문장을 욕으로 채우지는 말고 뜻은 그대로.', '껄렁하고 건방지게, 양아치처럼. 늘어지는 말(대상 언어에 맞는 것으로, 영어라면 nah·huh 같은), 상대를 깔보는 말끝, 허세와 비아냥. 태도에 맞으면 센 욕도 자유롭게 섞되, 모든 문장을 욕으로 채우지는 말고 뜻은 그대로.', '껄렁하고 건방지게, 양아치처럼. 늘어지는 말(nah, huh 같은), 상대를 깔보는 말끝, 허세와 비아냥. 태도에 맞으면 센 욕도 자유롭게 섞되, 모든 문장을 욕으로 채우지는 말고 뜻은 그대로.', '껄렁하고 예의 없게. 상대를 대충 대하고 허세와 비아냥을 섞어 막 던지는 말투. 속어는 괜찮고, 욕은 원문에 있을 때만.'],
    },
};

// Older starter names. A starter still holding one of these (never renamed) gets the new name.
const OLD_NAMES = {
    cocky: { en: [], ko: ['건들건들하게'] },
};

const sameName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

/** Add the starter styles that are not in the list yet, in the current screen language. Returns how many were added. */
export function addStarterStyles() {
    const s = getSettings();
    const lang = getLanguage() === 'ko' ? 'ko' : 'en';
    let added = 0;
    for (const st of STARTERS) {
        const names = [st.en[0], st.ko[0], ...(OLD_NAMES[st.def]?.en || []), ...(OLD_NAMES[st.def]?.ko || [])];
        const have = s.stylePresets.some(p => p.def === st.def || names.some(n => sameName(p.name, n)));
        if (have) continue;
        const [name, text] = st[lang];
        s.stylePresets.push({ id: uid(), name, text, def: st.def });
        added++;
    }
    return added;
}

/** First run: an empty list gets the starters once. Someone who later deletes them all does not get them back. */
export function seedStylesOnce() {
    const s = getSettings();
    if (s.stylesSeeded) return false;
    if (!s.stylePresets.length) addStarterStyles();
    s.stylesSeeded = true;
    saveSettings();
    return true;
}

/** Starters nobody edited move to the newer text and name, in the language they were added in. Returns true if anything changed. */
export function updateStarterTexts() {
    const s = getSettings();
    let changed = false;
    for (const p of s.stylePresets) {
        const st = STARTERS.find(x => x.def === p.def);
        if (!st) continue;
        const oldNames = OLD_NAMES[p.def];
        if (oldNames) {
            for (const lang of ['en', 'ko']) {
                if (oldNames[lang].includes(p.name)) {
                    p.name = st[lang][0];
                    changed = true;
                }
            }
        }
        const old = OLD_TEXTS[p.def];
        if (!old) continue;
        for (const lang of ['en', 'ko']) {
            if (old[lang].includes(p.text)) {
                p.text = st[lang][1];
                changed = true;
            }
        }
    }
    if (changed) saveSettings();
    return changed;
}
