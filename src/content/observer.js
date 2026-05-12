/**
 * observer.js — MutationObserver 增量过滤引擎
 *
 * 核心原则：
 * 1. 仅处理新增节点（增量），严禁频繁全量遍历
 * 2. 用 data-rf-filtered 标记已处理节点，避免重复扫描
 * 3. 过滤行为静默，不抛错、不中断原页面交互
 */

import { resolveCard, extractCardText, SELECTORS } from './selectors.js';
import { matchKeywords } from '../shared/matcher.js';

/** @type {Array<{text:string, enabled:boolean}>} */
let _keywords = [];
let _enabled = true;
const _hitBuffer = [];
let _flushTimer = null;

/**
 * 更新词库（来自 background 推送 或 index.js 初始化）
 */
export function updateKeywords(keywords, enabled) {
  _keywords = keywords;
  _enabled = enabled;
}

/**
 * 启动 MutationObserver，监听瀑布流容器
 */
export function startObserver() {
  // 优先找到具体容器，找不到就监听 body
  const root =
    document.querySelector('.feeds-container') ??
    document.querySelector('#app') ??
    document.querySelector('main') ??
    document.body;

  const observer = new MutationObserver(mutations => {
    if (!_enabled) return;
    for (const mut of mutations) {
      for (const node of mut.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        processSubtree(/** @type {Element} */ (node));
      }
    }
  });

  observer.observe(root, { childList: true, subtree: true });
}

/**
 * 对页面已有内容执行一次性全量扫描（首次注入时调用）
 */
export function scanExisting() {
  if (!_enabled) return;
  document.querySelectorAll(SELECTORS.CARD).forEach(el => {
    filterCard(el);
  });
}

/** @param {Element} subtree */
function processSubtree(subtree) {
  // 如果自身就是卡片
  if (subtree.matches && subtree.matches(SELECTORS.CARD)) {
    filterCard(subtree);
    return;
  }
  // 否则向下查找所有卡片
  const cards = subtree.querySelectorAll ? subtree.querySelectorAll(SELECTORS.CARD) : [];
  for (const el of cards) {
    filterCard(el);
  }
}

/** @param {Element} card */
function filterCard(card) {
  if (!card || card.dataset.rfFiltered !== undefined) return; // 已处理，跳过

  const text = extractCardText(card);
  const hits = matchKeywords(text, _keywords);

  if (hits.length > 0) {
    card.dataset.rfFiltered = 'true'; // CSS 会将其隐藏
    scheduleReport(hits);
  } else {
    card.dataset.rfFiltered = 'false'; // 标记为已扫描但未命中
  }
}

/** 批量上报命中，减少消息频次 */
function scheduleReport(hits) {
  _hitBuffer.push(...hits);
  if (_flushTimer) return;
  _flushTimer = setTimeout(() => {
    if (_hitBuffer.length) {
      chrome.runtime.sendMessage({
        type: 'REPORT_PAGE_HIT',
        count: _hitBuffer.length,
        hitWords: [..._hitBuffer],
      }).catch(() => {});
      _hitBuffer.length = 0;
    }
    _flushTimer = null;
  }, 800);
}
