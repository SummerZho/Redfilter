/**
 * popup.js — popup 页面逻辑
 * 通过 message.js 与 background 通信，不直接操作 storage
 */

import { MSG, sendToBackground } from '../shared/message.js';

const globalToggle  = /** @type {HTMLInputElement} */ (document.getElementById('globalToggle'));
const addInput      = /** @type {HTMLInputElement} */ (document.getElementById('addInput'));
const addBtn        = document.getElementById('addBtn');
const tagList       = document.getElementById('tagList');
const emptyState    = document.getElementById('emptyState');
const pageHitEl     = document.getElementById('pageHit');
const totalHitEl    = document.getElementById('totalHit');
const historyList   = document.getElementById('historyList');

document.getElementById('openOptions')?.addEventListener('click', e => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});
document.getElementById('openPacks')?.addEventListener('click', e => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

async function init() {
  const [keywords, enabled, { count: pageHit }, stats, history] = await Promise.all([
    sendToBackground(MSG.GET_KEYWORDS),
    sendToBackground(MSG.GET_ENABLED),
    sendToBackground(MSG.GET_PAGE_HIT),
    sendToBackground(MSG.GET_STATS),
    sendToBackground(MSG.GET_HISTORY),
  ]);

  globalToggle.checked = enabled ?? true;
  pageHitEl.textContent = String(pageHit ?? 0);
  totalHitEl.textContent = String(stats?.total ?? 0);
  renderTags(keywords ?? []);
  renderHistory(history ?? []);
}

function renderHistory(items) {
  if (!historyList) return;
  historyList.innerHTML = items
    .map(h => `<option value="${h.replace(/"/g, '&quot;')}"></option>`)
    .join('');
}

function renderTags(keywords) {
  tagList.innerHTML = '';
  const hasItems = keywords.length > 0;
  emptyState.hidden = hasItems;

  for (const kw of keywords) {
    const tag = document.createElement('span');
    tag.className = 'tag' + (kw.enabled ? '' : ' off');
    tag.setAttribute('role', 'listitem');
    tag.textContent = kw.text;

    const btn = document.createElement('button');
    btn.className = 'tag-x';
    btn.setAttribute('aria-label', `删除 ${kw.text}`);
    btn.textContent = '✕';
    btn.addEventListener('click', async () => {
      await sendToBackground(MSG.REMOVE_KEYWORD, { text: kw.text });
      await init();
    });
    tag.appendChild(btn);
    tagList.appendChild(tag);
  }
}

async function addKeyword() {
  const text = addInput.value.trim();
  if (!text) return;
  await sendToBackground(MSG.ADD_KEYWORD, { text });
  addInput.value = '';
  await init();
}

addBtn?.addEventListener('click', addKeyword);
addInput?.addEventListener('keydown', e => { if (e.key === 'Enter') addKeyword(); });

globalToggle?.addEventListener('change', async () => {
  await sendToBackground(MSG.SET_ENABLED, { value: globalToggle.checked });
});

// 实时刷新计数（覆盖 content 800ms flush 延迟）
async function refreshCounts() {
  const [{ count: pageHit }, stats] = await Promise.all([
    sendToBackground(MSG.GET_PAGE_HIT),
    sendToBackground(MSG.GET_STATS),
  ]);
  pageHitEl.textContent  = String(pageHit ?? 0);
  totalHitEl.textContent = String(stats?.total ?? 0);
}
const pollTimer = setInterval(refreshCounts, 1500);
window.addEventListener('unload', () => clearInterval(pollTimer));

init();
