/**
 * storage.js — chrome.storage.local 封装
 * 统一所有读写入口，其他模块不直接调用 chrome.storage
 */

/** @typedef {{ text: string; group: string; enabled: boolean; createdAt: number }} Keyword */

const KEYS = {
  KEYWORDS:    'rf_keywords',
  ENABLED:     'rf_enabled',
  STATS:       'rf_stats',
  AI_SETTINGS: 'rf_ai_settings',
};

/**
 * 读取所有关键词
 * @returns {Promise<Keyword[]>}
 */
export async function getKeywords() {
  const { [KEYS.KEYWORDS]: list = [] } = await chrome.storage.local.get(KEYS.KEYWORDS);
  return list;
}

/**
 * 保存关键词列表（全量覆写）
 * @param {Keyword[]} list
 */
export async function setKeywords(list) {
  await chrome.storage.local.set({ [KEYS.KEYWORDS]: list });
}

/**
 * 追加一个关键词（去重）
 * @param {string} text
 * @param {string} [group='自定义']
 */
export async function addKeyword(text, group = '自定义') {
  const list = await getKeywords();
  const norm = text.trim();
  if (!norm || list.some(k => k.text === norm)) return;
  list.push({ text: norm, group, enabled: true, createdAt: Date.now() });
  await setKeywords(list);
}

/**
 * 删除关键词
 * @param {string} text
 */
export async function removeKeyword(text) {
  const list = await getKeywords();
  await setKeywords(list.filter(k => k.text !== text));
}

/**
 * 切换关键词启用状态
 * @param {string} text
 */
export async function toggleKeyword(text) {
  const list = await getKeywords();
  const item = list.find(k => k.text === text);
  if (item) { item.enabled = !item.enabled; await setKeywords(list); }
}

/**
 * 读取全局开关
 * @returns {Promise<boolean>}
 */
export async function getEnabled() {
  const { [KEYS.ENABLED]: v = true } = await chrome.storage.local.get(KEYS.ENABLED);
  return v;
}

/** @param {boolean} val */
export async function setEnabled(val) {
  await chrome.storage.local.set({ [KEYS.ENABLED]: val });
}

/**
 * 清零统计数据
 */
export async function resetStats() {
  await chrome.storage.local.set({ [KEYS.STATS]: { total: 0, byKeyword: {} } });
}

/**
 * 读取统计数据
 * @returns {Promise<{ total: number; byKeyword: Record<string,number> }>}
 */
export async function getStats() {
  const { [KEYS.STATS]: s = { total: 0, byKeyword: {} } } = await chrome.storage.local.get(KEYS.STATS);
  return s;
}

/**
 * 增量更新统计
 * @param {string[]} hitWords 命中关键词列表（用于词频统计）
 * @param {number} cardCount 实际屏蔽卡片数（用于总计数）
 */
export async function incrementStats(hitWords, cardCount) {
  const stats = await getStats();
  stats.total += (cardCount ?? hitWords.length);
  for (const w of hitWords) stats.byKeyword[w] = (stats.byKeyword[w] ?? 0) + 1;
  await chrome.storage.local.set({ [KEYS.STATS]: stats });
}

const AI_DEFAULTS = {
  enabled:  false,
  intent:   '',
  provider: 'gemini',
  gemini:   { apiKey: '', model: 'gemini-2.0-flash-lite' },
  claude:   { apiKey: '', model: 'claude-haiku-4-5-20251001' },
  deepseek: { apiKey: '', model: 'deepseek-chat' },
  openai:   { apiKey: '', model: 'gpt-4o-mini' },
  custom:   { apiKey: '', model: '', baseUrl: '' },
};

/**
 * 读取 AI 语义过滤设置
 */
export async function getAISettings() {
  const { [KEYS.AI_SETTINGS]: s = {} } =
    await chrome.storage.local.get(KEYS.AI_SETTINGS);
  // Merge with defaults so new per-provider keys are always present
  return {
    ...AI_DEFAULTS,
    ...s,
    gemini:   { ...AI_DEFAULTS.gemini,   ...(s.gemini   || {}) },
    claude:   { ...AI_DEFAULTS.claude,   ...(s.claude   || {}) },
    deepseek: { ...AI_DEFAULTS.deepseek, ...(s.deepseek || {}) },
    openai:   { ...AI_DEFAULTS.openai,   ...(s.openai   || {}) },
    custom:   { ...AI_DEFAULTS.custom,   ...(s.custom   || {}) },
  };
}

/**
 * 保存 AI 语义过滤设置
 * @param {AISettings} settings
 */
export async function setAISettings(settings) {
  await chrome.storage.local.set({ [KEYS.AI_SETTINGS]: settings });
}

/**
 * 读取关键词输入历史
 * @returns {Promise<string[]>}
 */
export async function getHistory() {
  const { rf_history: list = [] } = await chrome.storage.local.get('rf_history');
  return list;
}

/**
 * 将词追加到输入历史（最近10条，去重）
 * @param {string} text
 */
export async function addToHistory(text) {
  const list = await getHistory();
  const updated = [text, ...list.filter(h => h !== text)].slice(0, 10);
  await chrome.storage.local.set({ rf_history: updated });
}
