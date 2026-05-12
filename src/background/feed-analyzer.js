/**
 * feed-analyzer.js — 信息流内容分析模块
 * 使用 AI 对累积的卡片文本进行情绪优先的主题聚类，生成推荐过滤词包
 * 独立模块，不耦合现有关键词过滤逻辑
 */

import { callAIRaw } from '../shared/ai-client.js';

// 情绪优先：先识别情绪维度，内容话题作为次级标注
const ANALYZE_PROMPT = `你是信息流情感分析助手。
分析以下小红书帖子摘要，从情绪维度进行内容聚类（3到7个聚类）。

核心要求：
- 以情绪为主要聚类维度，内容话题仅作辅助参考
- 情绪标签要具体，区分细粒度情绪，例如：
  负面类：焦虑、攀比压力、内卷疲惫、恐惧担忧、失落迷茫、愤怒批判、自我否定
  正面类：成就激励、治愈温暖、向往憧憬、轻松娱乐、满足快乐
  其他类：信息干货、猎奇探索

每个聚类输出以下字段：
- emotion：具体情绪标签，不超过6字（如"焦虑压力"、"攀比炫耀"、"治愈温暖"）
- label：内容话题背景，不超过8字（如"求职/秋招"、"身材外貌"，可为空串）
- polarity：情感极性，固定取值"负面"、"正面"或"中性"
- keywords：代表该聚类的过滤关键词，3到6个词

只返回纯 JSON，不包含任何其他文字：
{"clusters":[{"emotion":"...","label":"...","polarity":"...","keywords":["..."]}]}`;

/**
 * 分析信息流内容，返回情绪优先的主题聚类列表
 * @param {string[]} texts 累积的卡片文本列表（含历史沉淀）
 * @param {object} aiSettings AI 配置（来自 storage）
 * @returns {Promise<{ emotion: string, label: string, polarity: string, keywords: string[] }[]>}
 */
export async function analyzeFeed(texts, aiSettings) {
  const provider = aiSettings.provider || 'gemini';
  const ps = aiSettings[provider] || {};
  if (!ps.apiKey) {
    throw new Error('未配置 API Key，请先在 AI 配置中填入 API Key');
  }

  // 采样最多 50 条，每条截取前 120 字
  const sample = texts.slice(0, 50);
  const userContent = sample
    .map((t, i) => `[${i + 1}] ${t.replace(/\s+/g, ' ').slice(0, 120)}`)
    .join('\n');

  const raw = await callAIRaw(userContent, aiSettings, ANALYZE_PROMPT, 1000);

  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) {
    throw new Error('AI 返回格式不符合预期，请重试');
  }

  let result;
  try {
    result = JSON.parse(match[0]);
  } catch (_) {
    throw new Error('AI 返回的 JSON 解析失败，请重试');
  }

  if (!Array.isArray(result.clusters) || result.clusters.length === 0) {
    throw new Error('AI 未返回有效聚类结果，请重试');
  }

  return result.clusters.map(c => ({
    emotion:  String(c.emotion  || '未知情绪').slice(0, 10),
    label:    String(c.label    || '').slice(0, 12),
    polarity: ['正面', '负面', '中性'].includes(c.polarity) ? c.polarity : '中性',
    keywords: Array.isArray(c.keywords)
      ? c.keywords.filter(k => typeof k === 'string' && k.trim()).slice(0, 6)
      : [],
  }));
}
