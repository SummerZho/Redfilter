# Changelog

All notable changes to this project will be documented in this file.
Format: [Semantic Versioning](https://semver.org/) — Keep a Changelog style.

---

## [Unreleased]

## [1.0.0] — 2026-05-11

### Added
- `manifest.json` — MV3 声明，权限最小化
- `src/shared/storage.js` — chrome.storage.local 统一封装
- `src/shared/matcher.js` — 纯函数关键词匹配，无副作用
- `src/shared/message.js` — 消息类型常量 + 收发工具
- `src/background/service-worker.js` — 消息路由 + 词库推送
- `src/content/selectors.js` — DOM 选择器集中配置
- `src/content/observer.js` — MutationObserver 增量过滤引擎
- `src/content/filter.css` — 被过滤卡片的隐藏样式
- `src/content/index.js` — content script 入口
- `src/popup/popup.html/css/js` — 320px 弹窗 UI
- `src/options/options.html/css/js` — 全页设置（词库管理 + 统计）
- `_design/redfilter-ui-design.html` — 可修改 UI 设计稿
