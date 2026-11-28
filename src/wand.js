import { t } from './i18n.js';

const ITEM_ID = 'iow_wand_item';
let onOpen = () => {};

export function initWand(open) {
    onOpen = open;
    ensureWandItem();
}

/** Add one entry to SillyTavern's wand (extensions) menu. Safe to call again. */
export function ensureWandItem() {
    const menu = document.getElementById('extensionsMenu');
    if (!menu) return;
    let item = document.getElementById(ITEM_ID);
    if (!item) {
        item = document.createElement('div');
        item.id = ITEM_ID;
        item.className = 'list-group-item flex-container flexGap5 interactable';
        item.tabIndex = 0;
        item.addEventListener('click', open);
        item.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
        });
        menu.appendChild(item);
    }
    item.innerHTML = '<div class="fa-solid fa-quote-left extensionsMenuExtensionButton"></div><span></span>';
    item.querySelector('span').textContent = t('wand_item');
    item.title = t('wand_item');
}

function open() {
    try {
        const menu = document.getElementById('extensionsMenu');
        if (menu && window.jQuery) window.jQuery(menu).fadeOut(150);
    } catch { /* menu closes on its own */ }
    onOpen();
}
