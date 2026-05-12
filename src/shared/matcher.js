/**
 * matcher.js — 关键词匹配逻辑（纯函数，无副作用）
 */

export function buildPattern(keywords) {
  const enabled = keywords.filter(k => k.enabled).map(k => k.text);
  if (!enabled.length) return null;
  const escaped = enabled.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(escaped.join('|'), 'i');
}

export function matchKeywords(text, keywords) {
  const lower = text.toLowerCase();
  return keywords
    .filter(k => k.enabled && lower.includes(k.text.toLowerCase()))
    .map(k => k.text);
}
