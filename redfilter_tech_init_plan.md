# RedFilter 工程技术方案（当前版本）

> 本文档描述 RedFilter v1.0.1 的实际工程架构，与代码库保持同步。

---

## 1. 技术选型

| 维度 | 选择 |
|---|---|
| 语言 | 原生 JavaScript（ES2022 模块 + IIFE） |
| 构建 | 无构建步骤，代码直接被 Chrome 加载 |
| UI | 原生 HTML + CSS |
| 存储 | `chrome.storage.local`，通过 `shared/storage.js` 统一封装（信息流文本等新 key 在 SW 内联操作） |
| 消息通信 | `chrome.runtime.sendMessage / onMessage`，类型集中在 `shared/message.js` |
| 扩展规范 | Manifest V3，Service Worker 后台 |

**不引入**：React/Vue、TypeScript、Tailwind、云端服务、账号体系。

---

## 2. 目录结构

```text
redfilter_v1.0.1/
├── manifest.json
├── assets/
│   └── _icons/
│       ├── icon16.png
│       ├── icon48.png
│       └── icon128.png
├── src/
│   ├── background/
│   │   ├── service-worker.js    # MV3 Service Worker，处理所有消息
│   │   └── feed-analyzer.js     # 信息流分析模块（情绪聚类，独立于过滤逻辑）
│   ├── content/
│   │   ├── content.js           # 内容脚本，单文件 IIFE
│   │   └── filter.css           # 遮罩样式，随 content_scripts 注入
│   ├── options/
│   │   ├── options.html
│   │   ├── options.js
│   │   └── options.css
│   ├── popup/
│   │   ├── popup.html
│   │   ├── popup.js
│   │   └── popup.css
│   └── shared/
│       ├── message.js           # 消息类型常量（MSG 对象）
│       ├── storage.js           # chrome.storage.local 封装
│       └── ai-client.js         # AI API 调用封装（所有服务商实现）
```

---

## 3. Manifest 配置

```json
{
  "manifest_version": 3,
  "name": "RedFilter",
  "version": "0.1.1",
  "permissions": ["storage", "tabs"],
  "host_permissions": [
    "https://www.xiaohongshu.com/*",
    "https://xiaohongshu.com/*",
    "https://generativelanguage.googleapis.com/*",
    "https://api.anthropic.com/*",
    "https://api.deepseek.com/*",
    "https://api.openai.com/*",
    "https://*/*"
  ],
  "background": {
    "service_worker": "src/background/service-worker.js",
    "type": "module"
  },
  "action": { "default_popup": "src/popup/popup.html" },
  "options_page": "src/options/options.html",
  "content_scripts": [
    {
      "matches": ["https://www.xiaohongshu.com/*", "https://xiaohongshu.com/*"],
      "js": ["src/content/content.js"],
      "css": ["src/content/filter.css"],
      "run_at": "document_idle"
    }
  ]
}
```

说明：
- `host_permissions` 除小红书域名外，还包含各 AI 服务商 API 域名及自定义端点通配符，供 Service Worker 发起 fetch 请求。
- `content_scripts` 同时注入 JS 和 CSS，两者协作实现遮罩效果。

---

## 4. 存储模型

过滤相关的核心 key 通过 `src/shared/storage.js` 封装；信息流分析相关的 key 由 Service Worker 直接操作（不经过 storage.js，避免引入不必要的耦合）。

### 4.1 存储键全览

| Key | 类型 | 封装层 | 说明 |
|---|---|---|---|
| `rf_keywords` | `Keyword[]` | storage.js | 关键词列表 |
| `rf_enabled` | `boolean` | storage.js | 全局过滤开关 |
| `rf_stats` | `StatsObj` | storage.js | 累计过滤统计 |
| `rf_ai_settings` | `AISettings` | storage.js | AI 配置（provider/key/model/intent） |
| `rf_history` | `string[]` | storage.js | 关键词输入历史（最近 10 条） |
| `rf_feed_texts` | `string[]` | SW 直接操作 | 用户浏览过的帖子文本（滚动窗口，最新优先，上限 1000 条） |
| `rf_feed_analysis` | `FeedAnalysis` | SW 直接操作 | 上次信息流分析结果（持久化，重开 Options 时恢复） |

### 4.2 数据结构

```js
// Keyword
{ text: string, group: string, enabled: boolean, createdAt: number }

// StatsObj
{ total: number, byKeyword: { [word: string]: number } }

// AISettings
{
  enabled: boolean,          // AI 语义过滤开关（不影响信息流分析）
  intent: string,            // 用户描述"不想看什么"（语义过滤 prompt）
  provider: 'gemini' | 'claude' | 'deepseek' | 'openai' | 'custom',
  gemini:   { apiKey: string, model: string },
  claude:   { apiKey: string, model: string },
  deepseek: { apiKey: string, model: string },
  openai:   { apiKey: string, model: string },
  custom:   { apiKey: string, model: string, baseUrl: string },
}

// Cluster（信息流分析聚类单元）
{
  emotion:  string,   // 具体情绪标签，≤6字，如"焦虑/压力"
  label:    string,   // 内容话题背景，≤8字，可为空串
  polarity: '正面' | '负面' | '中性',   // 用于 UI 着色
  keywords: string[], // 代表性过滤关键词，3–6个
}

// FeedAnalysis
{ clusters: Cluster[], count: number, analyzedAt: number }
```

### 4.3 storage.js 主要 API

```js
getKeywords()           // → Keyword[]
addKeyword(text, group) // 去重追加
removeKeyword(text)
toggleKeyword(text)
getEnabled() / setEnabled(val)
getStats() / resetStats() / incrementStats(hitWords, cardCount)
getAISettings() / setAISettings(settings)  // getAISettings 自动 merge 默认值
getHistory() / addToHistory(text)          // 最近 10 条，去重
```

---

## 5. 消息协议

消息类型常量集中在 `src/shared/message.js`（`MSG` 对象），所有跨上下文通信使用这些类型。

### 5.1 Popup / Options → Service Worker

| 消息类型 | 说明 |
|---|---|
| `GET_KEYWORDS` | 获取完整关键词列表 |
| `ADD_KEYWORD` | 新增关键词（`{ text, group }`） |
| `REMOVE_KEYWORD` | 删除关键词（`{ text }`） |
| `TOGGLE_KEYWORD` | 切换启用状态（`{ text }`） |
| `GET_ENABLED` / `SET_ENABLED` | 全局开关读/写（`{ value }`） |
| `GET_STATS` / `RESET_STATS` | 统计读取 / 清零 |
| `GET_PAGE_HIT` | 获取当前页过滤条数 → `{ count }` |
| `GET_HISTORY` | 获取输入历史 |
| `GET_AI_SETTINGS` / `SET_AI_SETTINGS` | AI 配置读/写（`{ settings }`） |
| `TEST_AI_KEY` | 测试当前 provider 连通性（`{ apiKey }`） → `{ ok, error }` |
| `ANALYZE_FEED` | 触发信息流分析 → `{ ok, clusters, count, analyzedAt }` |
| `GET_FEED_ANALYSIS` | 获取上次分析结果 → `FeedAnalysis \| null` |

### 5.2 Service Worker → Content Script（推送）

| 消息类型 | 说明 |
|---|---|
| `PUSH_KEYWORDS` | 关键词/开关/AI 配置变更时广播给所有小红书标签页 |
| `GET_FEED_TEXTS` | 请求 content script 返回当前 session 累积的帖子文本 → `{ texts: string[] }` |

### 5.3 Content Script → Service Worker

| 消息类型 | 说明 |
|---|---|
| `REPORT_PAGE_HIT` | 批量上报命中卡片数和命中词（`{ cardCount, hitWords }`） |
| `CLASSIFY_WITH_AI` | 请求 AI 语义判断（`{ text }`）→ `{ filter, reason }` |
| `ACCUMULATE_FEED_TEXTS` | 批量追加新采集的帖子文本（`{ texts: string[] }`），由 content 主动推送，无需响应 |

---

## 6. 模块职责

### 6.1 `src/shared/ai-client.js`

所有 AI 服务商的 HTTP 调用均封装在此模块，其他模块不直接调用第三方 AI API。

```js
// 构建内容过滤 system prompt
buildFilterPrompt(intent: string) → string

// 解析过滤 AI 响应
parseAIAnswer(raw: string) → { filter: boolean, reason: string }

// 底层：调用 AI，返回原始文本（可指定 system prompt 和 max tokens）
callAIRaw(userText, aiSettings, systemPrompt, maxTokens?) → Promise<string>

// 高层：内容过滤判断（maxTokens=20，使用过滤 prompt）
callAI(text, aiSettings) → Promise<{ filter: boolean, reason: string }>
```

底层路由逻辑：
```
callAIRaw
  ├── provider=gemini   → _callGemini(...)      Gemini API
  ├── provider=claude   → _callClaude(...)      Anthropic API
  ├── provider=deepseek → _callOpenAICompat(... 'https://api.deepseek.com')
  ├── provider=openai   → _callOpenAICompat(... 'https://api.openai.com')
  └── provider=custom   → _callOpenAICompat(... ps.baseUrl)
```

### 6.2 `src/background/feed-analyzer.js`

信息流分析的业务逻辑，独立于关键词过滤。

```js
analyzeFeed(texts: string[], aiSettings: AISettings)
  → Promise<Cluster[]>
```

- 采样最多 50 条，每条截取前 120 字，避免超出 token 限制。
- 调用 `callAIRaw(userContent, aiSettings, ANALYZE_PROMPT, 1000)`。
- 从响应中提取 JSON（防止 AI 在 JSON 外附加说明文字）。
- 校验并修正每个聚类的字段（emotion / label / polarity / keywords）。
- Prompt 要求以情绪为主维度：焦虑压力、攀比炫耀、内卷疲惫、成就激励、治愈温暖等。

### 6.3 `src/background/service-worker.js`

MV3 唯一后台入口，职责：

1. **消息处理**：统一响应来自 Popup / Options / Content 的所有消息。
2. **推送更新**：关键词或 AI 设置变更后，`pushKeywordsToAllXhsTabs()` 广播 `PUSH_KEYWORDS`。
3. **计数管理**：`pageHitMap` 按 tabId 存储本页过滤数；`tabs.onUpdated(loading)` 重置，`tabs.onRemoved` 清理。
4. **AI 过滤代理**：代理 `CLASSIFY_WITH_AI`，调用 `callAI()`（from ai-client.js）。
5. **信息流文本持久化**：处理 `ACCUMULATE_FEED_TEXTS`，维护 `rf_feed_texts` 滚动窗口。
6. **信息流分析**：处理 `ANALYZE_FEED`，合并 session + 历史，调用 `analyzeFeed()`（from feed-analyzer.js），持久化结果。

`ANALYZE_FEED` 完整流程：

```
ANALYZE_FEED
 ├── collectFeedTexts()       向所有活跃 XHS tab 发 GET_FEED_TEXTS，收集 session 累积文本
 ├── chrome.storage.local.get('rf_feed_texts')   加载历史
 ├── 合并去重（session 优先，上限 1000）
 ├── chrome.storage.local.set('rf_feed_texts', merged)   持久化
 ├── analyzeFeed(merged, aiSettings)
 └── chrome.storage.local.set('rf_feed_analysis', result)
```

---

## 7. 内容脚本

`src/content/content.js` 是单文件 IIFE，不依赖任何构建工具。

### 7.1 初始化流程

```
init()
 ├── setupRevealListener()   注册 capture 阶段点击监听（遮罩揭示）
 └── chrome.storage.local.get([keywords, enabled, ai_settings])
      ├── scanExisting()      对当前已存在的卡片执行过滤
      └── startObserver()     启动 MutationObserver 监听新卡片
```

两个独立的 `onMessage` 监听器分别处理推送更新（`PUSH_KEYWORDS`）和文本采集请求（`GET_FEED_TEXTS`），互不干扰。

### 7.2 卡片识别

```js
// 卡片选择器（多选一，覆盖小红书不同页面结构）
const CARD_SELECTOR = 'section.note-item, .note-item, div[class*="NoteItem"], div[class*="note-item"]';

// 文本提取：优先抓取标题、描述、标签等语义节点
const TEXT_SELECTOR = '.title, .desc, [class*="title"], [class*="desc"], .footer span, .tag, ...';
```

### 7.3 过滤主链路

```
filterCard(card)
 ├── 若已处理（dataset.rfFiltered !== undefined）→ 跳过
 ├── extractText(card) → 提取文本
 ├── _accumulateText(text)  ← 旁路采集，不影响过滤逻辑
 ├── matchKeywords(text) → 关键词匹配（大小写不敏感）
 │    ├── 命中 → ensurePositioned(card) + 设置 rfReason/rfFiltered='true'
 │    └── 未命中 + AI 语义过滤开启 → enqueueAI(card)
 └── 未命中 + AI 关闭 → rfFiltered='false'
```

### 7.4 信息流文本采集

```
_accumulateText(rawText)
 ├── trim + slice(0, 300)
 ├── _seenTextSet.has(t) → 已见过则跳过（session 内去重）
 ├── _seenTexts.push(t)     // session 内存历史（GET_FEED_TEXTS 使用）
 ├── _pendingTexts.push(t)  // 待持久化批次
 └── _pendingTexts.length >= 15 → 立即 flush
     否则 → 重置 3s 防抖定时器

_flushPendingTexts()
 └── chrome.runtime.sendMessage(ACCUMULATE_FEED_TEXTS, { texts: batch })
     fire-and-forget，不阻塞过滤流程
```

`GET_FEED_TEXTS` 处理器返回 `_seenTexts.slice()`（session 内存累积，含虚拟滚动已移除的卡片），而非查询当前 DOM。

### 7.5 AI 队列（语义过滤）

```js
_aiQueue: 待处理卡片数组
drainAIQueue()    // 串行处理，防止并发 API 请求
classifyWithAI()  // 发 CLASSIFY_WITH_AI 给 SW，拿回 { filter, reason }，写入 card.dataset
```

### 7.6 定位处理

```js
ensurePositioned(el)
// 仅当 el 为 position:static 时才添加 position:relative（inline style）
// 同时标记 data-rf-positioned，供 clearCardState 还原
// absolute/relative 的卡片（瀑布流绝对定位）不修改，::after 仍能正确锚定
```

### 7.7 遮罩揭示

```js
setupRevealListener()
// capture 阶段全局 click 监听
// 点击 [data-rf-filtered="true"]:not([data-rf-revealed]) 时：
//   e.preventDefault(); e.stopPropagation();
//   card.setAttribute('data-rf-revealed', '');
// 揭示后点击恢复正常导航行为
```

### 7.8 状态属性

| 属性 | 值 | 含义 |
|---|---|---|
| `data-rf-filtered` | `"true"` | 已过滤，显示遮罩 |
| `data-rf-filtered` | `"false"` | 已扫描，未命中 |
| `data-rf-filtered` | `"ai-pending"` | 等待 AI 判断 |
| `data-rf-reason` | 文本 | 遮罩上显示的原因 |
| `data-rf-revealed` | 存在即生效 | 用户已点击揭示 |
| `data-rf-positioned` | 存在即生效 | 由插件添加了 position:relative |

---

## 8. 遮罩 CSS

`src/content/filter.css` 随 `content_scripts` 注入，核心逻辑：

```css
/* 卡片本身：保留原有 position，仅设最小高度（懒加载兜底） */
[data-rf-filtered="true"] {
  min-height: 60px;
}

/* 子元素模糊并屏蔽交互 */
[data-rf-filtered="true"] > * {
  filter: blur(5px) !important;
  user-select: none !important;
  pointer-events: none !important;
}

/* 遮罩层：text 来自 data-rf-reason，覆盖整个卡片 */
[data-rf-filtered="true"]::after {
  content: attr(data-rf-reason);
  position: absolute; inset: 0; z-index: 100;
  background: rgba(0,0,0,0.22);
  display: grid; place-items: center;
  color: rgba(255,255,255,0.95);
  cursor: pointer; white-space: pre-wrap;
}

/* 揭示后恢复 */
[data-rf-filtered="true"][data-rf-revealed] > * { filter: none !important; ... }
[data-rf-filtered="true"][data-rf-revealed]::after { display: none !important; }
```

**设计要点**：
- `filter:blur` 施加在 `> *` 子元素上，而非卡片本身，使 `::after` 文字保持清晰。
- 不使用 `display:none`，保留卡片占位，避免小红书虚拟滚动重注入同一 slot。
- `position` 不在 CSS 中强制覆盖，由 JS `ensurePositioned()` 按需处理，防止破坏瀑布流的绝对定位布局。

---

## 9. Popup

`src/popup/popup.js` 功能：
- 全局开关（立即生效，通过 `SET_ENABLED` + 推送）
- 快速添加关键词（含 `<datalist>` 历史提示）
- 显示「已启用词条数」和「本页已过滤条数」
- 每 1.5 秒轮询 `GET_PAGE_HIT` 实时刷新本页计数
- 跳转 Options 设置页

---

## 10. Options

`src/options/options.js` 功能（按页面卡片顺序）：

| 卡片 | 功能 |
|---|---|
| 插件开关 | 全局 Toggle，立即生效 |
| 添加关键词 | 单条输入 + 批量导入 |
| 推荐词包 | 4 个系统预置词包 + 历史输入词包（自动分组） |
| 当前词库 | 搜索、启停、删除、清空全部 |
| **AI 配置** | 服务商 Tabs、模型选择、API Key 输入、测试连接（常驻显示，供语义过滤和信息流分析共用） |
| **AI 语义过滤** | 独立开关 + 意图描述文本框（描述"不想看什么"，传入过滤 prompt） |
| **信息流分析** | "分析信息流"按钮、进度/错误状态、聚类卡片网格（情绪标签 + 话题背景 + 极性徽章 + 关键词 + 添加按钮） |
| 过滤统计 | 累计总数 + Top 8 词频 Chip + 清零 |

**AI 配置 vs AI 语义过滤的拆分原则**：
- "AI 配置"卡：配置 provider / key / model，所有 AI 功能共用，不受任何开关控制，始终可见。
- "AI 语义过滤"卡：控制是否对过滤未命中的卡片调用 AI 判断，有独立开关；intent 描述仅影响语义过滤 prompt，不影响信息流分析。

**信息流分析结果渲染**：

```
init()
  └── GET_FEED_ANALYSIS → 若有历史结果 → renderAnalysisResult(result)

renderAnalysisResult(result)
  └── 渲染 cluster-grid
      └── 每个 Cluster → cluster-card
            ├── cluster-emotion（大标题，emotion 字段）
            ├── sentiment-badge（polarity 着色：负面=红, 正面=绿, 中性=灰）
            ├── cluster-label-sub（label 字段，小 pill，可为空）
            ├── cluster-keywords（keywords[] chip 列表）
            └── btn-add-cluster（点击 → ADD_KEYWORD × keywords.length）
```

---

## 11. 关键设计决策

### 11.1 内容脚本为单文件 IIFE

避免引入构建工具。所有逻辑封装在立即执行函数中，全局不产生任何变量污染。

### 11.2 AI 调用在 Service Worker 侧

API Key 不离开后台环境，Content Script 只发请求文本，不接触密钥。Service Worker 也不受 MV3 的 CSP 限制，可以直接 `fetch` 第三方 API。

### 11.3 AI 功能封装到独立模块

所有 AI 服务商的 HTTP 调用集中在 `src/shared/ai-client.js`，service-worker.js 和 feed-analyzer.js 均通过 import 使用，不在各处散写 fetch 逻辑。`callAIRaw` 为底层原始文本接口，`callAI` 为过滤场景的高层封装，两者通过 `maxTokens` 参数区分（过滤=20，分析=1000）。

### 11.4 信息流分析与过滤逻辑完全解耦

`feed-analyzer.js` 是独立模块，不 import 任何过滤相关代码。content.js 中的采集逻辑（`_accumulateText`）以旁路方式插入 `filterCard`，不修改其过滤判断路径——即使采集出错，过滤也不受影响。

### 11.5 信息流文本：session 内存 + 跨 session 持久化双层缓冲

- **内存层**（`_seenTexts` + `_seenTextSet`）：session 级去重累积，`GET_FEED_TEXTS` 直接返回，避免重查 DOM（虚拟滚动已移除的卡片仍可被分析）。
- **持久化层**（`rf_feed_texts`）：由 content 主动推送（15条/3s 防抖），在 SW 侧滚动窗口合并（上限 1000，最新优先），`ANALYZE_FEED` 时再与 session 尾部合并，确保零遗漏。

### 11.6 遮罩不改变卡片占位

小红书瀑布流用 JS 计算每列高度，`display:none` 会导致卡片高度变 0，触发同 slot 重注入（出现重复卡片）。模糊遮罩保留卡片完整尺寸，彻底回避该问题。

### 11.7 不覆盖卡片 position

早期方案使用 CSS `position:relative !important`，会覆盖小红书绝对定位的瀑布流卡片，导致卡片错位或消失。当前方案：CSS 不设 position，JS 仅在 `computed position === 'static'` 时才追加，绝对定位卡片保持原状。

### 11.8 串行 AI 队列（语义过滤）

避免并发 API 调用导致 rate limit 或卡片顺序错乱。`drainAIQueue` 一次处理一张，完成后继续下一张。

---

## 12. 自测流程

1. 在 Chrome 打开 `chrome://extensions`，开启开发者模式，加载 `redfilter_v1.0.1/` 目录（无需构建）。
2. 打开 `https://www.xiaohongshu.com/`，确认 content script 无报错注入，filter.css 生效。
3. Popup 添加关键词 → 页面刷新确认过滤生效、遮罩显示正确原因。
4. 点击遮罩验证揭示功能（overlay 消失，可正常点击跳转）。
5. Options → AI 配置 → 填入 API Key，点击「测试连接」验证。
6. Options → AI 语义过滤 → 开启，填写意图描述，确认未命中关键词的帖子被 AI 遮罩。
7. 在小红书浏览一段时间（滚动刷新多次），观察 chrome.storage 中 `rf_feed_texts` 已持续累积。
8. Options → 信息流分析 → 点击"分析信息流"，确认聚类卡片正常渲染，情绪标签和话题背景显示正确。
9. 点击某聚类的"添加到词库"，确认关键词出现在词库列表中，group 为该聚类的 emotion 标签。
10. 关闭并重新打开 Options，确认上次分析结果自动恢复显示。
11. 确认词包历史分组、统计累计、统计清零功能正常。
12. 开/关全局开关，验证页面实时响应。
