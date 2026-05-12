/**
 * options.js — 设置页逻辑
 */

import { MSG, sendToBackground } from '../shared/message.js';

// ---- 预置词包 ----
const PRESETS = [
  { id: 'job',     label: '求职/秋招', words: ['秋招','春招','求职','面试','简历','offer','内推','笔试','面经','投递','校招','社招','实习'] },
  { id: 'anxiety', label: '焦虑/负面', words: ['焦虑','内耗','emo','崩溃','躺平','摆烂','35岁','中年危机','失业','裁员','内卷'] },
  { id: 'exam',    label: '考公/考编', words: ['考公','考编','国考','省考','公务员','事业编','上岸','行测','申论'] },
  { id: 'medical', label: '医美/减肥', words: ['医美','整容','双眼皮','瘦脸针','减肥','断食','热量','卡路里','体重','塑形'] },
];

// ---- DOM 引用 ----
const globalToggle   = document.getElementById('globalToggle');
const keywordInput   = document.getElementById('keywordInput');
const addBtn         = document.getElementById('addBtn');
const batchInput     = document.getElementById('batchInput');
const batchBtn       = document.getElementById('batchBtn');
const presetList     = document.getElementById('presetList');
const kwCount        = document.getElementById('kwCount');
const clearAllBtn    = document.getElementById('clearAllBtn');
const resetStatsBtn  = document.getElementById('resetStatsBtn');
const searchInput    = document.getElementById('searchInput');
const keywordList    = document.getElementById('keywordList');
const statsArea      = document.getElementById('statsArea');

// AI 配置区（常显，供语义过滤和信息流分析共用）
const providerTabs   = document.getElementById('providerTabs');
const aiModel        = document.getElementById('aiModel');
const aiModelCustom  = document.getElementById('aiModelCustom');
const baseUrlRow     = document.getElementById('baseUrlRow');
const aiBaseUrl      = document.getElementById('aiBaseUrl');
const aiApiKey       = document.getElementById('aiApiKey');
const showKeyBtn     = document.getElementById('showKeyBtn');
const testAiBtn      = document.getElementById('testAiBtn');
const aiKeyStatus    = document.getElementById('aiKeyStatus');

// AI 语义过滤区（独立 toggle + 意图描述）
const aiToggle       = document.getElementById('aiToggle');
const aiFilterConfig = document.getElementById('aiFilterConfig');
const aiIntent       = document.getElementById('aiIntent');

// 信息流分析区
const analyzeFeedBtn = document.getElementById('analyzeFeedBtn');
const analyzeStatus  = document.getElementById('analyzeStatus');
const analyzeResult  = document.getElementById('analyzeResult');

const PROVIDER_CONFIG = {
  gemini:   { label: 'Gemini',   models: ['gemini-2.0-flash-lite', 'gemini-2.0-flash', 'gemini-1.5-pro'] },
  claude:   { label: 'Claude',   models: ['claude-haiku-4-5-20251001', 'claude-sonnet-4-6', 'claude-opus-4-7'] },
  deepseek: { label: 'DeepSeek', models: ['deepseek-chat', 'deepseek-reasoner'] },
  openai:   { label: 'OpenAI',   models: ['gpt-4o-mini', 'gpt-4o', 'gpt-3.5-turbo'] },
  custom:   { label: '自定义',   models: [] },
};

let allKeywords  = [];
let historyWords = [];
let aiSettings   = {
  enabled: false, intent: '', provider: 'gemini',
  gemini:   { apiKey: '', model: 'gemini-2.0-flash-lite' },
  claude:   { apiKey: '', model: 'claude-haiku-4-5-20251001' },
  deepseek: { apiKey: '', model: 'deepseek-chat' },
  openai:   { apiKey: '', model: 'gpt-4o-mini' },
  custom:   { apiKey: '', model: '', baseUrl: '' },
};

// 上次分析结果中的聚类数据（用于"添加到词库"按钮）
let _lastClusters = [];

// ---- 初始化 ----
async function init() {
  const [keywords, enabled, stats, history, ai, lastAnalysis] = await Promise.all([
    sendToBackground(MSG.GET_KEYWORDS),
    sendToBackground(MSG.GET_ENABLED),
    sendToBackground(MSG.GET_STATS),
    sendToBackground(MSG.GET_HISTORY),
    sendToBackground(MSG.GET_AI_SETTINGS),
    sendToBackground(MSG.GET_FEED_ANALYSIS),
  ]);

  globalToggle.checked = enabled ?? true;
  allKeywords  = keywords ?? [];
  historyWords = history  ?? [];
  aiSettings   = ai ?? { enabled: false, intent: '' };

  renderKeywords(allKeywords);
  renderPresets();
  renderStats(stats);
  renderAISettings();

  if (lastAnalysis?.clusters?.length) {
    renderAnalysisResult(lastAnalysis);
  }
}

// ---- AI 配置渲染 ----
function renderAISettings() {
  aiToggle.checked    = aiSettings.enabled;
  aiIntent.value      = aiSettings.intent || '';
  aiFilterConfig.hidden = !aiSettings.enabled;
  renderProvider(aiSettings.provider || 'gemini');
}

function renderProvider(provider) {
  providerTabs.querySelectorAll('.provider-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.provider === provider);
  });

  const cfg = PROVIDER_CONFIG[provider] || PROVIDER_CONFIG.gemini;
  const ps  = aiSettings[provider] || {};

  if (provider === 'custom') {
    aiModel.style.display      = 'none';
    aiModelCustom.style.display = '';
    aiModelCustom.value = ps.model || '';
  } else {
    aiModel.style.display      = '';
    aiModelCustom.style.display = 'none';
    aiModel.innerHTML = cfg.models.map(m =>
      `<option value="${escHtml(m)}"${m === (ps.model || cfg.models[0]) ? ' selected' : ''}>${escHtml(m)}</option>`
    ).join('');
  }

  baseUrlRow.style.display = provider === 'custom' ? '' : 'none';
  aiBaseUrl.value = (aiSettings.custom || {}).baseUrl || '';

  aiApiKey.value      = ps.apiKey || '';
  aiKeyStatus.textContent = '';
  aiKeyStatus.className   = 'ai-status-text';
}

async function saveAISettings() {
  await sendToBackground(MSG.SET_AI_SETTINGS, { settings: aiSettings });
}

function syncCurrentProviderFromUI() {
  const provider = aiSettings.provider || 'gemini';
  const ps = aiSettings[provider] || {};
  ps.apiKey = aiApiKey.value.trim();
  if (provider === 'custom') {
    ps.model   = aiModelCustom.value.trim();
    ps.baseUrl = aiBaseUrl.value.trim();
  } else {
    ps.model = aiModel.value;
  }
  aiSettings[provider] = ps;
}

// ---- AI 配置事件 ----
providerTabs.addEventListener('click', async e => {
  const btn = e.target.closest('.provider-tab');
  if (!btn) return;
  syncCurrentProviderFromUI();
  aiSettings.provider = btn.dataset.provider;
  renderProvider(aiSettings.provider);
  await saveAISettings();
});

aiModel.addEventListener('change', async () => {
  const provider = aiSettings.provider || 'gemini';
  (aiSettings[provider] = aiSettings[provider] || {}).model = aiModel.value;
  await saveAISettings();
});

aiModelCustom.addEventListener('blur', async () => {
  syncCurrentProviderFromUI();
  await saveAISettings();
});

aiBaseUrl.addEventListener('blur', async () => {
  syncCurrentProviderFromUI();
  await saveAISettings();
});

aiApiKey.addEventListener('blur', async () => {
  syncCurrentProviderFromUI();
  await saveAISettings();
});

showKeyBtn.addEventListener('click', () => {
  aiApiKey.type = aiApiKey.type === 'password' ? 'text' : 'password';
});

testAiBtn.addEventListener('click', async () => {
  const key = aiApiKey.value.trim();
  if (!key) {
    aiKeyStatus.textContent = '请先输入 API Key';
    aiKeyStatus.className   = 'ai-status-text ai-error';
    return;
  }
  testAiBtn.disabled    = true;
  testAiBtn.textContent = '测试中…';
  aiKeyStatus.textContent = '';
  aiKeyStatus.className   = 'ai-status-text';

  syncCurrentProviderFromUI();
  await saveAISettings();

  const result = await sendToBackground(MSG.TEST_AI_KEY, { apiKey: key });
  testAiBtn.disabled    = false;
  testAiBtn.textContent = '测试连接';

  if (result?.ok) {
    aiKeyStatus.textContent = '✓ 连接成功，模型响应正常';
    aiKeyStatus.className   = 'ai-status-text ai-ok';
  } else {
    aiKeyStatus.textContent = '✗ 连接失败：' + (result?.error || '未知错误');
    aiKeyStatus.className   = 'ai-status-text ai-error';
  }
});

// ---- AI 语义过滤事件 ----
aiToggle.addEventListener('change', async () => {
  aiSettings.enabled    = aiToggle.checked;
  aiFilterConfig.hidden = !aiSettings.enabled;
  await saveAISettings();
});

aiIntent.addEventListener('change', async () => {
  aiSettings.intent = aiIntent.value.trim();
  await saveAISettings();
});

// ---- 信息流分析 ----
analyzeFeedBtn.addEventListener('click', async () => {
  syncCurrentProviderFromUI();
  await saveAISettings();

  analyzeFeedBtn.disabled    = true;
  analyzeFeedBtn.textContent = '分析中…';
  analyzeStatus.textContent  = '正在收集信息流内容并调用 AI 分析…';
  analyzeStatus.className    = 'analyze-status';
  analyzeStatus.hidden       = false;
  analyzeResult.hidden       = true;

  try {
    const result = await sendToBackground(MSG.ANALYZE_FEED);
    if (!result?.ok) {
      analyzeStatus.textContent = '✗ ' + (result?.error || '分析失败，请重试');
      analyzeStatus.className   = 'analyze-status analyze-error';
    } else {
      analyzeStatus.hidden = true;
      renderAnalysisResult(result);
    }
  } catch (e) {
    analyzeStatus.textContent = '✗ 分析失败：' + e.message;
    analyzeStatus.className   = 'analyze-status analyze-error';
  } finally {
    analyzeFeedBtn.disabled    = false;
    analyzeFeedBtn.textContent = '分析信息流';
  }
});

function renderAnalysisResult(result) {
  _lastClusters = result.clusters || [];

  if (!_lastClusters.length) {
    analyzeResult.innerHTML = '<p class="ai-hint">暂无分析结果</p>';
    analyzeResult.hidden = false;
    return;
  }

  const ts = result.analyzedAt
    ? new Date(result.analyzedAt).toLocaleString('zh-CN', {
        month: 'numeric', day: 'numeric',
        hour: '2-digit', minute: '2-digit',
      })
    : '';

  const clusterHtml = _lastClusters.map((c, i) => {
    const polarClass = c.polarity === '负面' ? 'neg'
                     : c.polarity === '正面' ? 'pos'
                     : 'neu';
    const kwHtml = (c.keywords || [])
      .map(k => `<span class="cluster-kw">${escHtml(k)}</span>`).join('');
    const labelSub = c.label
      ? `<div class="cluster-label-sub">${escHtml(c.label)}</div>` : '';
    return `
      <div class="cluster-card">
        <div class="cluster-header">
          <span class="cluster-emotion">${escHtml(c.emotion || '')}</span>
          <span class="sentiment-badge sentiment-${polarClass}">${escHtml(c.polarity || '')}</span>
        </div>
        ${labelSub}
        <div class="cluster-keywords">${kwHtml}</div>
        <button class="btn-add-cluster btn-secondary" data-cluster-idx="${i}">＋ 添加到词库</button>
      </div>
    `;
  }).join('');

  analyzeResult.innerHTML = `
    ${ts ? `<p class="analyze-meta">共扫描 ${result.count} 条内容 · ${escHtml(ts)}</p>` : ''}
    <div class="cluster-grid">${clusterHtml}</div>
  `;
  analyzeResult.hidden = false;
}

// 处理"添加到词库"按钮点击
analyzeResult.addEventListener('click', async e => {
  const btn = e.target.closest('.btn-add-cluster');
  if (!btn) return;
  const idx = parseInt(btn.dataset.clusterIdx, 10);
  const cluster = _lastClusters[idx];
  if (!cluster) return;

  btn.disabled    = true;
  btn.textContent = '添加中…';
  for (const kw of (cluster.keywords || [])) {
    await sendToBackground(MSG.ADD_KEYWORD, { text: kw, group: cluster.label });
  }
  btn.textContent = '✓ 已添加';
  await refresh();
});

// ---- 渲染关键词 ----
function renderKeywords(list) {
  const query = searchInput.value.trim().toLowerCase();
  const filtered = query ? list.filter(k => k.text.includes(query)) : list;

  kwCount.textContent = list.filter(k => k.enabled).length;
  keywordList.innerHTML = '';

  filtered.forEach(k => {
    const li = document.createElement('li');
    li.className = 'keyword-item' + (k.enabled ? '' : ' disabled');
    li.innerHTML = `
      <span class="kw-group">${escHtml(k.group ?? '自定义')}</span>
      <span class="kw-text" title="${escHtml(k.text)}">${escHtml(k.text)}</span>
      <span class="kw-actions">
        <button class="btn-toggle" data-text="${escHtml(k.text)}" title="${k.enabled ? '停用' : '启用'}">${k.enabled ? '⏸' : '▶'}</button>
        <button class="btn-delete" data-text="${escHtml(k.text)}" title="删除">✕</button>
      </span>
    `;
    keywordList.appendChild(li);
  });
}

function classifyHistory(words) {
  const groups = {};
  for (const word of words) {
    let matched = false;
    for (const preset of PRESETS) {
      if (preset.words.includes(word)) {
        (groups[preset.label] = groups[preset.label] || []).push(word);
        matched = true;
        break;
      }
    }
    if (!matched) {
      (groups['自定义'] = groups['自定义'] || []).push(word);
    }
  }
  return groups;
}

// ---- 渲染词包 ----
function renderPresets() {
  presetList.innerHTML = '';

  if (historyWords.length > 0) {
    const groups = classifyHistory(historyWords);
    for (const [label, words] of Object.entries(groups)) {
      const chip = document.createElement('button');
      const alreadyAdded = words.every(w => allKeywords.some(k => k.text === w));
      chip.className = 'preset-chip history-chip' + (alreadyAdded ? ' active' : '');
      chip.textContent = (alreadyAdded ? '✓ ' : '') + `历史·${label}`;
      chip.title = words.join('、');
      chip.addEventListener('click', async () => {
        for (const word of words) {
          await sendToBackground(MSG.ADD_KEYWORD, { text: word });
        }
        await refresh();
      });
      presetList.appendChild(chip);
    }
  }

  PRESETS.forEach(preset => {
    const chip = document.createElement('button');
    const alreadyAdded = preset.words.every(w => allKeywords.some(k => k.text === w));
    chip.className = 'preset-chip' + (alreadyAdded ? ' active' : '');
    chip.textContent = (alreadyAdded ? '✓ ' : '') + preset.label;
    chip.addEventListener('click', async () => {
      for (const word of preset.words) {
        await sendToBackground(MSG.ADD_KEYWORD, { text: word, group: preset.label });
      }
      await refresh();
    });
    presetList.appendChild(chip);
  });
}

// ---- 渲染统计 ----
function renderStats(stats) {
  if (!stats) { statsArea.textContent = '暂无统计数据'; return; }
  const top = Object.entries(stats.byKeyword ?? {})
    .sort((a, b) => b[1] - a[1]).slice(0, 8);
  statsArea.innerHTML = `
    <div style="margin-bottom:8px">累计过滤 <strong style="color:#fe2c55">${stats.total}</strong> 条内容</div>
    <div class="stat-row">
      ${top.map(([w, n]) => `<span class="stat-chip">${escHtml(w)} <span>×${n}</span></span>`).join('')}
    </div>
  `;
}

async function refresh() {
  allKeywords = (await sendToBackground(MSG.GET_KEYWORDS)) ?? [];
  renderKeywords(allKeywords);
  renderPresets();
}

// ---- 事件绑定 ----
globalToggle.addEventListener('change', () => {
  sendToBackground(MSG.SET_ENABLED, { value: globalToggle.checked });
});

async function addSingle() {
  const text = keywordInput.value.trim();
  if (!text) return;
  await sendToBackground(MSG.ADD_KEYWORD, { text });
  keywordInput.value = '';
  await refresh();
}
addBtn.addEventListener('click', addSingle);
keywordInput.addEventListener('keydown', e => { if (e.key === 'Enter') addSingle(); });

batchBtn.addEventListener('click', async () => {
  const lines = batchInput.value.split('\n').map(l => l.trim()).filter(Boolean);
  for (const line of lines) {
    await sendToBackground(MSG.ADD_KEYWORD, { text: line });
  }
  batchInput.value = '';
  await refresh();
});

clearAllBtn.addEventListener('click', async () => {
  if (!confirm('确认清空全部关键词？')) return;
  const { setKeywords } = await import('../shared/storage.js');
  await setKeywords([]);
  await refresh();
});

resetStatsBtn.addEventListener('click', async () => {
  if (!confirm('确认清零全部过滤统计？')) return;
  await sendToBackground(MSG.RESET_STATS);
  renderStats({ total: 0, byKeyword: {} });
});

keywordList.addEventListener('click', async e => {
  const btn = e.target.closest('button');
  if (!btn) return;
  const text = btn.dataset.text;
  if (btn.classList.contains('btn-toggle')) {
    await sendToBackground(MSG.TOGGLE_KEYWORD, { text });
  } else if (btn.classList.contains('btn-delete')) {
    await sendToBackground(MSG.REMOVE_KEYWORD, { text });
  }
  await refresh();
});

searchInput.addEventListener('input', () => renderKeywords(allKeywords));

function escHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

init();
