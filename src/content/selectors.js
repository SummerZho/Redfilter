/**
 * selectors.js — 小红书 DOM 选择器配置
 *
 * ⚠️ 小红书类名混淆且频繁变动，选择器集中在此文件。
 * 当页面结构更新导致过滤失效时，只需更新这里。
 */

export const SELECTORS = {
  /**
   * 笔记卡片容器
   * 小红书首页 section.note-item 是最稳定的卡片根节点
   */
  CARD: [
    'section.note-item',
    '.note-item',
    'section[class*="note"]',
  ].join(', '),

  /**
   * 卡片内文字区域（标题 + 摘要 + 话题标签）
   */
  CARD_TEXT: [
    '.title',
    '.desc',
    '.footer span',
    'a.title',
    'span.title',
    'div.title',
    '[class*="title"]',
    '[class*="desc"]',
    'span[class]',
  ].join(', '),

  /**
   * MutationObserver 监听根节点
   */
  FEED_ROOT: [
    '#app',
    '.feeds-container',
    'main',
    'body',
  ].join(', '),
};

/**
 * 从命中的子元素向上找到真正的卡片根节点
 * @param {Element} el
 * @returns {Element}
 */
export function resolveCard(el) {
  return (
    el.closest('section.note-item') ??
    el.closest('.note-item') ??
    el.closest('section[class]') ??
    el.closest('[data-noteId]') ??
    el.parentElement ??
    el
  );
}

/**
 * 提取卡片的所有可见文字（包含 textContent 全文兜底）
 * @param {Element} card
 * @returns {string}
 */
export function extractCardText(card) {
  // 先尝试精准选择器
  const nodes = card.querySelectorAll(SELECTORS.CARD_TEXT);
  if (nodes.length > 0) {
    return Array.from(nodes).map(n => n.textContent ?? '').join(' ');
  }
  // 兜底：取卡片全部文字
  return card.textContent ?? '';
}
