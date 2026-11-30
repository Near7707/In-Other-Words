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
        en: ['Cocky', 'Swaggering and rude, like a punk. Brush the listener off, mix in bragging and mockery. Slang is fine; swear words only where the source has them.'],
        ko: ['건들건들하게', '껄렁하고 예의 없게. 상대를 대충 대하고 허세와 비아냥을 섞어 막 던지는 말투. 속어는 괜찮고, 욕은 원문에 있을 때만.'],
    },
];

const sameName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

/** Add the starter styles that are not in the list yet, in the current screen language. Returns how many were added. */
export function addStarterStyles() {
    const s = getSettings();
    const lang = getLanguage() === 'ko' ? 'ko' : 'en';
    let added = 0;
    for (const st of STARTERS) {
        const have = s.stylePresets.some(p => p.def === st.def || sameName(p.name, st.en[0]) || sameName(p.name, st.ko[0]));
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
