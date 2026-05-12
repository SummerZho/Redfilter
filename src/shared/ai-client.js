/**
 * ai-client.js — AI API 调用封装模块
 * 所有 AI 服务商的接口调用均通过此模块，不在其他模块中直接调用第三方 AI API
 */

/**
 * 构建内容过滤用的 system prompt
 * @param {string} intent 用户自定义"不想看什么"描述
 */
export function buildFilterPrompt(intent) {
  const topic = (intent || '').trim() || '令人焦虑或不想看的内容';
  return `你是内容过滤助手。判断帖子是否属于用户不想看的类型。\n` +
    `如果命中，只回答命中原因的简短标签（10字以内，如"消极内容"或"求职焦虑"）；` +
    `如果未命中，只回答"保留"。不做任何其他解释。\n` +
    `用户不想看：${topic}`;
}

/**
 * 解析 AI 过滤响应为结构化结果
 * @param {string} raw AI 返回的原始文本
 * @returns {{ filter: boolean, reason: string }}
 */
export function parseAIAnswer(raw) {
  const answer = (raw || '').trim();
  const filter = answer !== '' && answer !== '保留' && !answer.startsWith('保留');
  return { filter, reason: filter ? answer : '' };
}

/**
 * 调用 AI，返回原始文本（不做任何解析）
 * @param {string} userText 发送给 AI 的用户内容
 * @param {object} aiSettings AI 配置
 * @param {string} systemPrompt system prompt
 * @param {number} [maxTokens=512] 最大输出 token 数
 * @returns {Promise<string>} AI 返回的原始文本
 */
export async function callAIRaw(userText, aiSettings, systemPrompt, maxTokens = 512) {
  const provider = aiSettings.provider || 'gemini';
  const ps = aiSettings[provider] || {};
  const { apiKey, model } = ps;

  switch (provider) {
    case 'gemini':
      return _callGemini(userText, apiKey, model, systemPrompt, maxTokens);
    case 'claude':
      return _callClaude(userText, apiKey, model, systemPrompt, maxTokens);
    case 'deepseek':
      return _callOpenAICompat(userText, apiKey, model, 'https://api.deepseek.com', systemPrompt, maxTokens);
    case 'openai':
      return _callOpenAICompat(userText, apiKey, model, 'https://api.openai.com', systemPrompt, maxTokens);
    case 'custom':
      return _callOpenAICompat(userText, apiKey, model, ps.baseUrl, systemPrompt, maxTokens);
    default:
      throw new Error('未知 provider: ' + provider);
  }
}

/**
 * 调用 AI 进行内容过滤判断（filter prompt + parseAIAnswer 封装）
 * @param {string} text 帖子文本
 * @param {object} aiSettings AI 配置
 * @returns {Promise<{ filter: boolean, reason: string }>}
 */
export async function callAI(text, aiSettings) {
  const sysprompt = buildFilterPrompt(aiSettings.intent);
  const raw = await callAIRaw(text, aiSettings, sysprompt, 20);
  return parseAIAnswer(raw);
}

// ── 各服务商底层实现 ──────────────────────────────────────────

async function _callGemini(text, apiKey, model, sysprompt, maxTokens) {
  model = model || 'gemini-2.0-flash-lite';
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: sysprompt }] },
        contents: [{ role: 'user', parts: [{ text }] }],
        generationConfig: { maxOutputTokens: maxTokens, temperature: 0 },
      }),
    }
  );
  if (!res.ok) {
    const b = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${b.slice(0, 120)}`);
  }
  const data = await res.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
}

async function _callClaude(text, apiKey, model, sysprompt, maxTokens) {
  model = model || 'claude-haiku-4-5-20251001';
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      system: sysprompt,
      messages: [{ role: 'user', content: text }],
    }),
  });
  if (!res.ok) {
    const b = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${b.slice(0, 120)}`);
  }
  const data = await res.json();
  return data.content?.[0]?.text ?? '';
}

async function _callOpenAICompat(text, apiKey, model, baseUrl, sysprompt, maxTokens) {
  const url = (baseUrl || 'https://api.openai.com').replace(/\/$/, '') + '/v1/chat/completions';
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: model || 'gpt-4o-mini',
      max_tokens: maxTokens,
      temperature: 0,
      messages: [
        { role: 'system', content: sysprompt },
        { role: 'user',   content: text },
      ],
    }),
  });
  if (!res.ok) {
    const b = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${b.slice(0, 120)}`);
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? '';
}
