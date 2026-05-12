/**
 * message.js — 消息类型常量 + 收发工具
 * 所有跨层通信 (popup ↔ bg ↔ content) 必须通过此模块定义类型
 */

export const MSG = Object.freeze({
  /** popup → background: 发送新关键词 */
  ADD_KEYWORD:      'ADD_KEYWORD',
  /** popup → background: 删除关键词 */
  REMOVE_KEYWORD:   'REMOVE_KEYWORD',
  /** popup → background: 切换启用状态 */
  TOGGLE_KEYWORD:   'TOGGLE_KEYWORD',
  /** popup / options → background: 获取关键词列表 */
  GET_KEYWORDS:     'GET_KEYWORDS',
  /** popup / options → background: 获取统计 */
  GET_STATS:        'GET_STATS',
  /** popup → background: 切换全局开关 */
  SET_ENABLED:      'SET_ENABLED',
  /** popup → background: 获取全局开关状态 */
  GET_ENABLED:      'GET_ENABLED',
  /** background → content: 推送最新词库 */
  PUSH_KEYWORDS:    'PUSH_KEYWORDS',
  /** content → background: 上报当前页命中数 */
  REPORT_PAGE_HIT:  'REPORT_PAGE_HIT',
  /** popup → background: 获取当前页命中数 */
  GET_PAGE_HIT:     'GET_PAGE_HIT',
  /** popup → background: 获取关键词输入历史 */
  GET_HISTORY:      'GET_HISTORY',
  /** options → background: 清零过滤统计 */
  RESET_STATS:      'RESET_STATS',
  /** options → background: 读取 AI 设置 */
  GET_AI_SETTINGS:  'GET_AI_SETTINGS',
  /** options → background: 保存 AI 设置 */
  SET_AI_SETTINGS:  'SET_AI_SETTINGS',
  /** content → background: 用 Gemini API 判断是否过滤 */
  CLASSIFY_WITH_AI: 'CLASSIFY_WITH_AI',
  /** options → background: 测试 API Key 连通性 */
  TEST_AI_KEY:      'TEST_AI_KEY',
  /** options → background: 触发信息流内容分析 */
  ANALYZE_FEED:     'ANALYZE_FEED',
  /** background → content: 收集当前页面可见卡片文本 */
  GET_FEED_TEXTS:   'GET_FEED_TEXTS',
  /** options → background: 获取上次信息流分析结果 */
  GET_FEED_ANALYSIS: 'GET_FEED_ANALYSIS',
  /** content → background: 持续追加新卡片文本到历史 storage */
  ACCUMULATE_FEED_TEXTS: 'ACCUMULATE_FEED_TEXTS',
});

/**
 * 向 background 发送消息并获取响应
 * @param {string} type
 * @param {Record<string,unknown>} [payload]
 */
export function sendToBackground(type, payload = {}) {
  return chrome.runtime.sendMessage({ type, ...payload });
}

/**
 * 向当前激活 tab 的 content script 发送消息
 * @param {string} type
 * @param {Record<string,unknown>} [payload]
 */
export async function sendToActiveTab(type, payload = {}) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  return chrome.tabs.sendMessage(tab.id, { type, ...payload });
}
