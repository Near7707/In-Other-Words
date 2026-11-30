// Original under my translated messages: what I wrote before it was translated (or corrected).
//
// Kept inside the message itself, in our own key (message.extra.inOtherWords), so it is in the chat file,
// the same on phone and PC, and goes away or along with the message (delete, branch, copy).
// We never save the chat ourselves: SillyTavern saves the message before it tells us it was sent, and the
// next save it makes (usually after the reply) carries the original along. Leaving the chat before that
// save only loses the original of that one message; the chat itself is never touched by us.
// Nothing here is sent to the AI: it is drawn on screen only.

import { getSettings } from './settings.js';
import { t } from './i18n.js';
import { esc } from './util.js';

const KEY = 'inOtherWords';
const FORMAT = 1;
const MIN_ALIKE = 0.5; // share of words two texts must have in common to count as the same line, edited

const openIds = new Set(); // folded originals opened while the page is open
let scheduled = false;
let observer = null;

function ctx() {
    return SillyTavern.getContext();
}

function norm(text) {
    return String(text ?? '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
}

/** Short fingerprint of a text, to tell later whether the message was edited. */
function print(text) {
    const s = norm(text);
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return `${s.length}:${h.toString(36)}`;
}

function words(text) {
    return String(text ?? '').toLowerCase().match(/[\p{L}\p{N}']+/gu) || [];
}

/** How much two texts share, 0..1 (Dice over their words). */
function alike(a, b) {
    const wa = words(a);
    const wb = words(b);
    if (!wa.length || !wb.length) return 0;
    const left = new Map();
    for (const w of wa) left.set(w, (left.get(w) || 0) + 1);
    let both = 0;
    for (const w of wb) {
        const n = left.get(w);
        if (n) { both++; left.set(w, n - 1); }
    }
    return (2 * both) / (wa.length + wb.length);
}

function substitute(text) {
    try { return ctx().substituteParams?.(text) ?? text; } catch { return text; }
}

/** The original kept in a message, or null. */
export function originalOf(msg) {
    const d = msg?.extra?.[KEY];
    if (!d || typeof d !== 'object' || d.v !== FORMAT || typeof d.src !== 'string' || !d.src.trim()) return null;
    return d;
}

/**
 * Right after a message was sent: keep the original in it when it is the last result sent as is or a bit edited.
 * Returns true when something was kept (the result is then not used again).
 * @param {number|string} id message index from MESSAGE_SENT
 * @param {object} run the last result
 */
export function attachOriginal(id, run) {
    const s = getSettings();
    if (s.origShow === 'off' || !run || run.attached) return false;
    if (run.mode === 'correct' && !s.origCorrect) return false;
    const msg = ctx().chat?.[Number(id)];
    if (!msg?.is_user || typeof msg.mes !== 'string' || originalOf(msg)) return false;
    const sent = norm(msg.mes);
    const result = norm(run.result);
    // SillyTavern fills in macros before keeping the message.
    const same = sent === result || sent === norm(substitute(run.result));
    if (!same && alike(sent, result) < MIN_ALIKE) return false; // something else was sent
    if (!msg.extra || typeof msg.extra !== 'object') msg.extra = {};
    msg.extra[KEY] = {
        v: FORMAT,
        id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        src: String(run.body ?? '').slice(0, 8000),
        note: String(run.usedInstruction ?? '').trim().slice(0, 1000),
        mode: run.mode,
        lang: run.target || '',
        tweaked: !same,
        sent: print(msg.mes),
        at: Date.now(),
    };
    scheduleRender();
    return true;
}

function quoteIcon() {
    return '<svg class="iow-orig-icon" width="11" height="11" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13c0-4 2-7 6-8v3c-2 1-3 2-3 4h3v6H4zM14 13c0-4 2-7 6-8v3c-2 1-3 2-3 4h3v6h-6z" fill="currentColor"></path></svg>';
}

function tagOf(msg, d) {
    if (print(msg.mes) !== d.sent) return t('orig_edited');
    if (d.tweaked) return t('orig_tweaked');
    return '';
}

function blockHtml(msg, d, how) {
    const tag = tagOf(msg, d);
    const tagHtml = tag ? ` <span class="iow-orig-tag">· ${esc(tag)}</span>` : '';
    const body = `<div class="iow-orig-text">${esc(d.src)}${tagHtml}</div>${d.note ? `<div class="iow-orig-note">${esc(t('orig_note', { note: d.note }))}</div>` : ''}`;
    const label = d.mode === 'correct' ? 'orig_before' : 'orig_label';
    if (how === 'fold') {
        const open = openIds.has(d.id);
        return `<button type="button" class="iow-orig-toggle" data-iow-orig-id="${esc(d.id)}" aria-expanded="${open}">${quoteIcon()}<span>${esc(t(open ? 'orig_hide' : 'orig_show', { what: t(label) }))} ${open ? '▾' : '▸'}</span></button>${open ? `<div class="iow-orig-body">${body}</div>` : ''}`;
    }
    return `<div class="iow-orig-line" title="${esc(t(label))}">${quoteIcon()}<div class="iow-orig-main">${body}</div></div>`;
}

/** Draw (or remove) the original under one message element. */
function renderOne(el) {
    const id = Number(el.getAttribute('mesid'));
    const msg = Number.isInteger(id) ? ctx().chat?.[id] : null;
    const old = el.querySelector(':scope .iow-orig');
    const how = getSettings().origShow;
    const d = msg?.is_user ? originalOf(msg) : null;
    if (!d || how === 'off') {
        old?.remove();
        return;
    }
    const html = blockHtml(msg, d, how);
    if (old && old.dataset.html === html) return;
    const box = old || document.createElement('div');
    box.className = `iow-orig${how === 'fold' ? ' iow-orig-fold' : ''}`;
    box.dataset.html = html;
    box.innerHTML = html;
    if (!old) {
        const text = el.querySelector('.mes_text');
        if (text) text.after(box);
        else (el.querySelector('.mes_block') || el).appendChild(box);
    }
}

/** Every user message on screen (only the ones drawn, so long chats stay light). */
export function renderOriginals() {
    try {
        const chat = document.getElementById('chat');
        if (!chat) return;
        for (const el of chat.querySelectorAll('.mes[is_user="true"]')) renderOne(el);
    } catch (e) {
        console.warn('[In Other Words] original', e);
    }
}

function scheduleRender() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
        scheduled = false;
        renderOriginals();
    });
}

function onClick(e) {
    const btn = e.target.closest?.('.iow-orig-toggle');
    if (!btn) return;
    // Our button only: SillyTavern listens for taps on messages too.
    e.preventDefault();
    e.stopPropagation();
    const id = btn.dataset.iowOrigId;
    if (openIds.has(id)) openIds.delete(id);
    else openIds.add(id);
    const mes = btn.closest('.mes');
    if (mes) renderOne(mes);
}

function watchChat() {
    if (observer) return;
    const chat = document.getElementById('chat');
    if (!chat) return;
    // Messages are added, re-added (delete, reload) and loaded in batches as direct children of #chat.
    observer = new MutationObserver(list => {
        if (list.some(m => [...m.addedNodes].some(n => n.nodeType === 1 && n.classList?.contains('mes')))) scheduleRender();
    });
    observer.observe(chat, { childList: true });
}

export function initOriginals() {
    const c = ctx();
    const ev = c.eventTypes;
    const on = (name, fn) => { if (name) c.eventSource.on(name, fn); };
    for (const name of [ev.CHAT_CHANGED, ev.USER_MESSAGE_RENDERED, ev.MORE_MESSAGES_LOADED, ev.MESSAGE_EDITED, ev.MESSAGE_UPDATED, ev.MESSAGE_DELETED]) {
        on(name, () => { watchChat(); scheduleRender(); });
    }
    on(ev.APP_READY, () => { watchChat(); scheduleRender(); });
    document.addEventListener('click', onClick, true);
    watchChat();
}
