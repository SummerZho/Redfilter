# RedFilter

> 小红书信息流过滤助手 — Chrome Extension (Manifest V3)

在浏览小红书时，自动屏蔽不想看的内容；同时持续分析你的信息流，帮你看清"平台在向我推什么情绪"。

---

## 功能概览

| 功能 | 说明 |
|---|---|
| **关键词过滤** | 添加屏蔽词，命中的笔记卡片自动模糊遮罩，显示命中原因 |
| **AI 语义过滤** | 关键词未命中时，用 AI 判断语义是否需要屏蔽（可选，默认关闭） |
| **信息流分析** | 自动采集你刷过的帖子，AI 按情绪维度聚类，一键生成推荐屏蔽词包 |
| **推荐词包** | 4 个系统预置主题词包（求职/焦虑/考公/医美），一键导入 |
| **过滤统计** | 累计屏蔽条数 + 命中词频排行 |

---

## 安装（开发模式）

```
1. 下载/克隆本仓库
2. 打开 chrome://extensions → 开启「开发者模式」
3. 点击「加载已解压的扩展程序」→ 选择 redfilter_v1.0.1/ 目录
4. 打开 https://www.xiaohongshu.com 验证效果
```

无需任何构建步骤，代码直接由 Chrome 加载。

---

## 快速上手

### 方式一：直接添加关键词

点击浏览器右上角插件图标（Popup） → 输入关键词 → 回车。
打开小红书，命中词的笔记卡片自动模糊，遮罩上显示命中词。单击遮罩可临时揭示内容。

### 方式二：一键启用推荐词包

Popup → 进入设置（Options） → 推荐词包 → 点击主题词包（如"焦虑/负面"）→ 词条批量导入。

### 方式三：信息流分析（推荐新用户使用）

不知道该屏蔽什么？让插件替你分析：

1. 在小红书正常浏览一段时间（插件在后台静默采集帖子文本）
2. 打开设置页（Options） → **AI 配置** → 选择服务商，填入 API Key，点击"测试连接"
3. 滚动到 **信息流分析** → 点击"分析信息流"
4. AI 返回按情绪分类的聚类结果，例如：

   | 情绪标签 | 话题背景 | 极性 | 关键词 |
   |---|---|---|---|
   | 焦虑/压力 | 求职/秋招 | 负面 | 秋招、内卷、面经… |
   | 攀比炫耀 | 消费/穿搭 | 负面 | 买了、晒单、代购… |
   | 治愈温暖 | 生活方式 | 正面 | 猫、日常、慢生活… |

5. 对想屏蔽的聚类点击"＋ 添加到词库"，一键导入

分析结果持久保存，重新打开设置页时自动恢复。

---

## 设置页（Options）模块说明

| 卡片 | 说明 |
|---|---|
| 插件开关 | 全局开/关，关闭后立即还原所有遮罩 |
| 添加关键词 | 单条输入或批量导入（每行一个） |
| 推荐词包 | 系统预置词包 + 历史输入自动分组 |
| 当前词库 | 搜索、启停、删除，支持清空全部 |
| **AI 配置** | 服务商选择、模型、API Key、测试连接（供语义过滤和信息流分析共用） |
| **AI 语义过滤** | 独立开关；在意图描述框填写"不想看什么"，AI 对关键词未命中的帖子进行语义判断 |
| **信息流分析** | 一键分析，情绪优先聚类，结果可直接导入词库 |
| 过滤统计 | 累计过滤条数 + Top 8 词频 + 清零 |

### 支持的 AI 服务商

| 服务商 | 备注 |
|---|---|
| Gemini（Google） | 推荐，中文情绪识别效果好 |
| Claude（Anthropic） | 推荐，细粒度情绪分类效果好 |
| DeepSeek | 国内可访问，OpenAI 兼容接口 |
| OpenAI | GPT 系列 |
| 自定义 | 任意 OpenAI 兼容端点，填写 Base URL |

> API Key 仅存储在本地（`chrome.storage.local`），不上传任何服务器。

---

## 目录结构

```
redfilter_v1.0.1/
├── manifest.json
├── assets/
│   └── _icons/              # icon16/48/128.png
├── src/
│   ├── background/
│   │   ├── service-worker.js    # MV3 Service Worker，处理所有消息
│   │   └── feed-analyzer.js     # 信息流分析模块（AI 情绪聚类）
│   ├── content/
│   │   ├── content.js           # 内容脚本（单文件 IIFE）
│   │   └── filter.css           # 遮罩样式
│   ├── options/
│   │   ├── options.html/js/css
│   ├── popup/
│   │   ├── popup.html/js/css
│   └── shared/
│       ├── message.js           # 消息类型常量
│       ├── storage.js           # chrome.storage.local 封装
│       └── ai-client.js         # AI API 调用封装（所有服务商）
├── redfilter_prd_v1.md          # 产品需求文档
└── redfilter_tech_init_plan.md  # 工程技术方案
```

---

## 本地存储键

| Key | 内容 |
|---|---|
| `rf_keywords` | 关键词列表 |
| `rf_enabled` | 全局开关 |
| `rf_stats` | 过滤统计 |
| `rf_ai_settings` | AI 配置（provider / key / model / intent） |
| `rf_history` | 关键词输入历史（最近 10 条） |
| `rf_feed_texts` | 浏览过的帖子文本（滚动窗口，最新优先，上限 1000 条） |
| `rf_feed_analysis` | 上次信息流分析结果 |

所有数据均为本地存储，清除扩展数据即可完全移除。

---

## 开发说明

- **无构建步骤**：修改代码后在 `chrome://extensions` 点击刷新图标即可。
- **选择器失效**：小红书 DOM 变更时，修改 `content.js` 顶部的 `CARD_SELECTOR` 和 `TEXT_SELECTOR` 常量。
- **新增 AI 服务商**：在 `src/shared/ai-client.js` 中添加对应的 `_callXxx` 函数并在 `callAIRaw` 的 switch 中注册。
- **调试信息流分析**：在 `chrome://extensions` → Service Worker → Inspect，查看 `[RedFilter FeedAnalyze]` 日志。

---

## 隐私说明

- 所有数据（关键词、API Key、帖子文本）仅存储于本地，不经过任何 RedFilter 服务器。
- API Key 仅在 Service Worker 内使用，Content Script 无法访问。
- 触发"分析信息流"时，帖子文本摘要（每条 ≤120 字）会发送给你选择的 AI 服务商，适用该服务商的隐私政策。
