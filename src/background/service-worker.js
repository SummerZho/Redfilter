/**
 * service-worker.js — MV3 Background Service Worker
 */

import {
  getKeywords, addKeyword, removeKeyword, toggleKeyword,
  getEnabled, setEnabled, getStats, resetStats, incrementStats,
  getHistory, addToHistory,
  getAISettings, setAISettings,
} from '../shared/storage.js';
import { MSG } from '../shared/message.js';
import { callAI } from '../shared/ai-client.js';
import { analyzeFeed } from './feed-analyzer.js';

// BUG1-FIX：pageHitMap 按 tabId 存储「本页实际屏蔽卡片数」
const pageHitMap = {};

chrome.runtime.onInstalled.addListener(async () => {
  const enabled = await getEnabled();
  await chrome.storage.local.set({ rf_enabled: enabled });
});

// BUG1-FIX：页面刷新时重置该 tab 的命中计数
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading') {
    pageHitMap[tabId] = 0;
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  delete pageHitMap[tabId];
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  handleMessage(msg, sender, sendResponse);
  return true;
});

async function handleMessage(msg, sender, sendResponse) {
  try {
    switch (msg.type) {

      case MSG.GET_KEYWORDS: {
        sendResponse(await getKeywords());
        break;
      }

      case MSG.ADD_KEYWORD: {
        await addKeyword(msg.text, msg.group);
        await addToHistory(msg.text);
        await pushKeywordsToAllXhsTabs();
        sendResponse({ ok: true });
        break;
      }

      case MSG.REMOVE_KEYWORD: {
        await removeKeyword(msg.text);
        await pushKeywordsToAllXhsTabs();
        sendResponse({ ok: true });
        break;
      }

      case MSG.TOGGLE_KEYWORD: {
        await toggleKeyword(msg.text);
        await pushKeywordsToAllXhsTabs();
        sendResponse({ ok: true });
        break;
      }

      case MSG.GET_ENABLED: {
        sendResponse(await getEnabled());
        break;
      }

      case MSG.SET_ENABLED: {
        await setEnabled(msg.value);
        await pushKeywordsToAllXhsTabs();
        sendResponse({ ok: true });
        break;
      }

      case MSG.GET_STATS: {
        sendResponse(await getStats());
        break;
      }

      case MSG.REPORT_PAGE_HIT: {
        const tabId = sender?.tab?.id;
        const cardCount = msg.cardCount ?? 1;
        if (tabId != null) {
          pageHitMap[tabId] = (pageHitMap[tabId] ?? 0) + cardCount;
        }
        await incrementStats(msg.hitWords ?? [], cardCount);
        sendResponse({ ok: true });
        break;
      }

      case MSG.GET_PAGE_HIT: {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        sendResponse({ count: tab?.id != null ? (pageHitMap[tab.id] ?? 0) : 0 });
        break;
      }

      case MSG.GET_HISTORY: {
        sendResponse(await getHistory());
        break;
      }

      case MSG.RESET_STATS: {
        await resetStats();
        sendResponse({ ok: true });
        break;
      }

      case MSG.GET_AI_SETTINGS: {
        sendResponse(await getAISettings());
        break;
      }

      case MSG.SET_AI_SETTINGS: {
        await setAISettings(msg.settings);
        await pushKeywordsToAllXhsTabs();
        sendResponse({ ok: true });
        break;
      }

      case MSG.CLASSIFY_WITH_AI: {
        try {
          const aiSettings = await getAISettings();
          const provider = aiSettings.provider || 'gemini';
          const ps = aiSettings[provider] || {};
          if (!aiSettings.enabled || !ps.apiKey) {
            sendResponse({ filter: false });
            break;
          }
          const { filter, reason } = await callAI(msg.text, aiSettings);
          sendResponse({ filter, reason });
        } catch (e) {
          console.error('[RedFilter AI]', e.message);
          sendResponse({ filter: false });
        }
        break;
      }

      case MSG.TEST_AI_KEY: {
        try {
          const aiSettings = await getAISettings();
          const provider = aiSettings.provider || 'gemini';
          const patched = {
            ...aiSettings,
            [provider]: { ...(aiSettings[provider] || {}), apiKey: msg.apiKey },
          };
          await callAI('测试', patched);
          sendResponse({ ok: true });
        } catch (e) {
          sendResponse({ ok: false, error: e.message });
        }
        break;
      }

      // ── 信息流分析 ────────────────────────────────────────────

      case MSG.ANALYZE_FEED: {
        try {
          // 收集当前 session 文本（content script 内存累积，含虚拟滚动移除的卡片）
          const sessionTexts = await collectFeedTexts();

          // 加载历史沉淀文本（跨 session 持久化）
          const { rf_feed_texts: historical = [] } =
            await chrome.storage.local.get('rf_feed_texts');

          // 合并去重：session 优先（含未 flush 的尾部），历史补充，滚动窗口 1000 条
          const seenSet = new Set();
          const merged  = [];
          for (const t of [...sessionTexts, ...historical]) {
            if (!seenSet.has(t) && merged.length < 1000) {
              seenSet.add(t);
              merged.push(t);
            }
          }

          // 持久化合并结果（含未 flush 的 session 尾部），下次分析可沿用历史
          await chrome.storage.local.set({ rf_feed_texts: merged });

          if (merged.length === 0) {
            sendResponse({ ok: false, error: '暂无信息流数据，请先打开小红书并浏览一些内容' });
            break;
          }

          const aiSettings = await getAISettings();
          const clusters = await analyzeFeed(merged, aiSettings);
          const result = { clusters, count: merged.length, analyzedAt: Date.now() };
          await chrome.storage.local.set({ rf_feed_analysis: result });
          sendResponse({ ok: true, ...result });
        } catch (e) {
          console.error('[RedFilter FeedAnalyze]', e.message);
          sendResponse({ ok: false, error: e.message });
        }
        break;
      }

      case MSG.GET_FEED_ANALYSIS: {
        const { rf_feed_analysis: result = null } =
          await chrome.storage.local.get('rf_feed_analysis');
        sendResponse(result);
        break;
      }

      case MSG.ACCUMULATE_FEED_TEXTS: {
        if (!msg.texts?.length) { sendResponse({ ok: true }); break; }
        const { rf_feed_texts: current = [] } =
          await chrome.storage.local.get('rf_feed_texts');
        // 新文本前置（最新优先），去重，滚动窗口上限 1000 条
        const existingSet = new Set(current);
        const newUnique = msg.texts.filter(t => !existingSet.has(t));
        const updated = [...newUnique, ...current].slice(0, 1000);
        await chrome.storage.local.set({ rf_feed_texts: updated });
        sendResponse({ ok: true });
        break;
      }

      default:
        sendResponse(null);
    }
  } catch (e) {
    console.error('[RedFilter SW]', e);
    sendResponse(null);
  }
}

// ── 工具函数 ──────────────────────────────────────────────────

async function collectFeedTexts() {
  const tabs = await chrome.tabs.query({
    url: ['https://www.xiaohongshu.com/*', 'https://xiaohongshu.com/*'],
  });
  const allTexts = [];
  for (const tab of tabs) {
    if (tab.id == null) continue;
    try {
      const resp = await chrome.tabs.sendMessage(tab.id, { type: MSG.GET_FEED_TEXTS });
      if (resp?.texts?.length) allTexts.push(...resp.texts);
    } catch (_) {}
  }
  return allTexts;
}

async function pushKeywordsToAllXhsTabs() {
  const [keywords, enabled, aiSettings] = await Promise.all([
    getKeywords(), getEnabled(), getAISettings(),
  ]);
  const tabs = await chrome.tabs.query({
    url: ['https://www.xiaohongshu.com/*', 'https://xiaohongshu.com/*'],
  });
  for (const tab of tabs) {
    if (tab.id == null) continue;
    pageHitMap[tab.id] = 0;
    chrome.tabs.sendMessage(tab.id, {
      type: MSG.PUSH_KEYWORDS,
      keywords,
      enabled,
      aiSettings,
    }).catch(() => {});
  }
}
