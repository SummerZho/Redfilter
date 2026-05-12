/**
 * index.js — content script 入口
 * 负责：初始化词库、启动 Observer、响应 background 推送
 */

import { getKeywords, getEnabled } from '../shared/storage.js';
import { MSG } from '../shared/message.js';
import { updateKeywords, startObserver, scanExisting } from './observer.js';

async function bootstrap() {
  // 1. 从 storage 读取初始词库和开关
  const [keywords, enabled] = await Promise.all([getKeywords(), getEnabled()]);
  updateKeywords(keywords, enabled);

  // 2. 扫描页面已有内容
  scanExisting();

  // 3. 启动增量 Observer
  startObserver();

  // 4. 监听 background 推送的词库更新
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === MSG.PUSH_KEYWORDS) {
      updateKeywords(msg.keywords ?? [], msg.enabled ?? true);

      // 重新扫描页面（去除旧标记后重扫）
      document.querySelectorAll('[data-rf-filtered]').forEach(el => {
        delete el.dataset.rfFiltered;
      });
      scanExisting();
    }
  });
}

bootstrap().catch(() => {
  // 静默失败，避免影响原网页
});
