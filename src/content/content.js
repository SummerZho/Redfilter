/**
 * content.js — RedFilter 内容脚本（单文件 IIFE）
 */

(function () {
  'use strict';

  const STORAGE_KEYS = {
    KEYWORDS:    'rf_keywords',
    ENABLED:     'rf_enabled',
    AI_SETTINGS: 'rf_ai_settings',
  };

  const MSG = {
    PUSH_KEYWORDS:         'PUSH_KEYWORDS',
    REPORT_PAGE_HIT:       'REPORT_PAGE_HIT',
    CLASSIFY_WITH_AI:      'CLASSIFY_WITH_AI',
    GET_FEED_TEXTS:        'GET_FEED_TEXTS',
    ACCUMULATE_FEED_TEXTS: 'ACCUMULATE_FEED_TEXTS',
  };

  const CARD_SELECTOR = [
    'section.note-item',
    '.note-item',
    'div[class*="NoteItem"]',
    'div[class*="note-item"]',
  ].join(', ');

  const TEXT_SELECTOR = [
    '.title', '.desc', 'a.title', 'span.title', 'div.title', 'p.title',
    '[class*="title"]', '[class*="Title"]',
    '[class*="desc"]', '[class*="Desc"]',
    '.footer span', '.tag',
  ].join(', ');

  // ── 关键词过滤状态 ────────────────────────────────────────
  let _keywords = [];
  let _enabled  = true;
  let _observer = null;

  // ── 信息流文本累积（供 feed-analyzer 使用）────────────────
  // session 内所有经过 filterCard 的卡片文本（Set 去重）
  const _seenTextSet  = new Set();
  const _seenTexts    = [];
  // 尚未持久化到 SW 的待发批次
  const _pendingTexts = [];
  var   _feedFlushTimer = null;

  function _flushPendingTexts() {
    if (_feedFlushTimer) { clearTimeout(_feedFlushTimer); _feedFlushTimer = null; }
    if (_pendingTexts.length === 0) return;
    var batch = _pendingTexts.splice(0); // drain
    chrome.runtime.sendMessage(
      { type: MSG.ACCUMULATE_FEED_TEXTS, texts: batch }
    ).catch(function () {});
  }

  // 旁路采集：dedup → session 内存 → 防抖批量持久化到 SW
  function _accumulateText(rawText) {
    var t = rawText.replace(/\s+/g, ' ').trim().slice(0, 300);
    if (t.length <= 5 || _seenTextSet.has(t)) return;
    _seenTextSet.add(t);
    _seenTexts.push(t);
    _pendingTexts.push(t);
    // 每攒满 15 条立即推送，否则 3s 后防抖推送
    if (_pendingTexts.length >= 15) {
      _flushPendingTexts();
    } else {
      if (_feedFlushTimer) clearTimeout(_feedFlushTimer);
      _feedFlushTimer = setTimeout(_flushPendingTexts, 3000);
    }
  }

  const _hitBuffer = [];
  let _cardCount  = 0;
  let _flushTimer = null;

  // ── AI 语义过滤状态 ───────────────────────────────────────
  let _aiEnabled    = false;
  const _aiQueue    = [];   // 待 AI 判断的卡片
  let _aiProcessing = false;

  // ── 工具 ──────────────────────────────────────────────────
  function extractText(card) {
    const nodes = card.querySelectorAll(TEXT_SELECTOR);
    return nodes.length > 0
      ? Array.from(nodes).map(n => n.textContent || '').join(' ')
      : (card.textContent || '');
  }

  function matchKeywords(text) {
    const lower = text.toLowerCase();
    return _keywords.filter(k => k.enabled && lower.includes(k.text.toLowerCase())).map(k => k.text);
  }

  // ── AI 语义过滤 ───────────────────────────────────────────
  // 向 background 发消息，background 负责调用 Gemini API
  function sendMsg(payload) {
    return new Promise(function (resolve) {
      chrome.runtime.sendMessage(payload, function (resp) {
        resolve(chrome.runtime.lastError ? null : resp);
      });
    });
  }

  async function classifyWithAI(card) {
    if (card.dataset.rfFiltered !== 'ai-pending') return;
    var text = extractText(card).slice(0, 600);
    try {
      var resp = await sendMsg({ type: MSG.CLASSIFY_WITH_AI, text: text });
      if (resp && resp.filter) {
        var label = (resp.reason || '').trim() || 'AI 语义识别';
        card.dataset.rfReason   = '已屏蔽\n' + label;
        ensurePositioned(card);
        card.dataset.rfFiltered = 'true';
        scheduleReport([label]);
      } else {
        card.dataset.rfFiltered = 'false';
      }
    } catch (e) {
      card.dataset.rfFiltered = 'false';
    }
  }

  async function drainAIQueue() {
    if (_aiProcessing) return;
    _aiProcessing = true;
    while (_aiQueue.length > 0) {
      var card = _aiQueue.shift();
      if (card.dataset.rfFiltered === 'ai-pending') {
        await classifyWithAI(card);
      }
    }
    _aiProcessing = false;
  }

  function enqueueAI(card) {
    card.dataset.rfFiltered = 'ai-pending';
    _aiQueue.push(card);
    drainAIQueue();
  }

  // ::after overlay 需要父元素为非 static，JS 按需设置，避免破坏瀑布流绝对定位
  function ensurePositioned(el) {
    if (getComputedStyle(el).position === 'static') {
      el.style.position = 'relative';
      el.setAttribute('data-rf-positioned', '');
    }
  }

  // ── 过滤核心 ──────────────────────────────────────────────
  function filterCard(card) {
    if (card.dataset.rfFiltered !== undefined) return;

    const text = extractText(card);
    _accumulateText(text); // 旁路采集，不影响过滤逻辑

    const hits = matchKeywords(text);

    if (hits.length > 0) {
      var label = hits.slice(0, 2).join('、') + (hits.length > 2 ? '…' : '');
      card.dataset.rfReason   = '已屏蔽\n命中词：' + label;
      ensurePositioned(card);
      card.dataset.rfFiltered = 'true';
      scheduleReport(hits);
    } else if (_aiEnabled) {
      enqueueAI(card);
    } else {
      card.dataset.rfFiltered = 'false';
    }
  }

  function processSubtree(root) {
    if (root.matches && root.matches(CARD_SELECTOR)) filterCard(root);
    if (root.querySelectorAll) root.querySelectorAll(CARD_SELECTOR).forEach(filterCard);
  }

  // ── Observer ──────────────────────────────────────────────
  function startObserver() {
    if (_observer) _observer.disconnect();

    const watchRoot =
      document.querySelector('.feeds-container') ||
      document.querySelector('#app')             ||
      document.querySelector('main')             ||
      document.body;

    _observer = new MutationObserver(function (mutations) {
      if (!_enabled) return;
      for (var i = 0; i < mutations.length; i++) {
        var added = mutations[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          if (added[j].nodeType === 1) processSubtree(added[j]);
        }
      }
    });

    _observer.observe(watchRoot, { childList: true, subtree: true });
  }

  function scanExisting() {
    if (!_enabled) return;
    document.querySelectorAll(CARD_SELECTOR).forEach(filterCard);
  }

  // ── 恢复 ──────────────────────────────────────────────────
  function clearCardState(el) {
    el.removeAttribute('data-rf-filtered');
    el.removeAttribute('data-rf-reason');
    el.removeAttribute('data-rf-revealed');
    if (el.hasAttribute('data-rf-positioned')) {
      el.style.position = '';
      el.removeAttribute('data-rf-positioned');
    }
  }

  function restoreAll() {
    document.querySelectorAll('[data-rf-filtered]').forEach(clearCardState);
  }

  function rescan() {
    _aiQueue.length = 0; // 清空 AI 队列，避免过期卡片写入旧 dataset
    document.querySelectorAll('[data-rf-filtered]').forEach(clearCardState);
    if (_enabled) scanExisting();
  }

  // ── 点击遮罩揭示内容 ──────────────────────────────────────
  function setupRevealListener() {
    document.addEventListener('click', function (e) {
      var card = e.target.closest('[data-rf-filtered="true"]:not([data-rf-revealed])');
      if (!card) return;
      e.preventDefault();
      e.stopPropagation();
      card.setAttribute('data-rf-revealed', '');
    }, true); // capture 阶段，先于页面跳转逻辑
  }

  // ── 上报 ──────────────────────────────────────────────────
  function scheduleReport(hits) {
    _hitBuffer.push.apply(_hitBuffer, hits);
    _cardCount += 1;

    if (_flushTimer) return;
    _flushTimer = setTimeout(function () {
      if (_cardCount > 0) {
        chrome.runtime.sendMessage({
          type:      MSG.REPORT_PAGE_HIT,
          cardCount: _cardCount,
          hitWords:  _hitBuffer.slice(),
        }).catch(function () {});
        _cardCount = 0;
        _hitBuffer.length = 0;
      }
      _flushTimer = null;
    }, 800);
  }

  // ── 初始化 ────────────────────────────────────────────────
  function init() {
    setupRevealListener();

    chrome.storage.local.get(
      [STORAGE_KEYS.KEYWORDS, STORAGE_KEYS.ENABLED, STORAGE_KEYS.AI_SETTINGS],
      function (result) {
        _keywords = result[STORAGE_KEYS.KEYWORDS] || [];
        _enabled  = result[STORAGE_KEYS.ENABLED] !== false;
        var ai    = result[STORAGE_KEYS.AI_SETTINGS] || {};
        _aiEnabled = ai.enabled || false;
        scanExisting();
        startObserver();
      }
    );

    chrome.runtime.onMessage.addListener(function (msg) {
      if (msg.type !== MSG.PUSH_KEYWORDS) return;

      const wasEnabled  = _enabled;
      _keywords = msg.keywords || [];
      _enabled  = msg.enabled !== false;

      // 更新 AI 开关
      if (msg.aiSettings) {
        _aiEnabled = msg.aiSettings.enabled || false;
      }

      if (!_enabled && wasEnabled) {
        restoreAll();
        if (_observer) { _observer.disconnect(); _observer = null; }
      } else if (_enabled && !wasEnabled) {
        startObserver();
        scanExisting();
      } else {
        _cardCount = 0;
        _hitBuffer.length = 0;
        if (_flushTimer) { clearTimeout(_flushTimer); _flushTimer = null; }
        rescan();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // ── 信息流文本采集（供 feed-analyzer 使用，不影响过滤逻辑）─────
  // 返回 _seenTexts（session 累积，含虚拟滚动已移除的卡片文本）
  chrome.runtime.onMessage.addListener(function (msg, _sender, sendResponse) {
    if (msg.type !== MSG.GET_FEED_TEXTS) return false;
    sendResponse({ texts: _seenTexts.slice() });
    return false;
  });

})();
