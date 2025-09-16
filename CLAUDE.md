## Claude

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Plan & Review

### Before starting work
- Always in plan mode to make a plan
- After get the plan, make sure you Write the plan to CWD with directories: .claude/tasks/TASK_NAME.md.
- The plan should be a detailed implementation plan and the reasoning behind them, as well as tasks broken down.
- If the task require external knowledge or certain package, also research to get latest knowledge (Use Task tool for research)
- Don't over plan it, always think MVP.
- Once you write the plan, firstly ask me to review it. Do not continue until I approve the plan.

### While implementing
- You should update the plan as you work.
- After you complete tasks in the plan, you should update and append detailed descriptions of the changes you made, so following tasks can be easily hand over to other engineers.

## Project Understanding

### 项目概述 (Project Overview)
这是一个基于Koa.js的流式翻译中间件服务，主要功能是：
- **自动语言检测**: 检测中文内容比例，超过30%时启动翻译模式
- **双向翻译代理**: 中文请求→英文→LiteLLM→英文响应→中文流式输出
- **OpenAI兼容API**: 完全兼容OpenAI Chat Completions API格式
- **流式处理**: 使用Server-Sent Events实现实时流式翻译输出

### 技术架构 (Technical Architecture)
```
客户端 → Koa中间件 → LiteLLM → AI模型
      ← SSE流式输出 ←        ←

核心组件:
- app.js: Koa应用主入口，路由配置
- middleware/: 翻译、流式、错误处理中间件
- services/: 语言检测、翻译、代理服务
- utils/: SSE工具、缓冲器、日志工具
```

### 关键文件说明 (Key Files)
- `app.js`: 主应用入口，端口9001，注册/health和/v1/chat/completions路由
- `services/detector.js`: 中文字符比例检测器，阈值30%
- `services/translator.js`: 翻译服务，使用LiteLLM进行中英互译
- `services/proxy.js`: 代理服务，支持智能重分段的直接流式代理
- `middleware/translation.js`: 翻译中间件，处理请求翻译逻辑
- `middleware/streaming.js`: 流式响应中间件，处理SSE输出
- `utils/buffer.js`: 流式翻译缓冲器，智能分段翻译
- `utils/smartChunker.js`: 智能分段器，支持单词边界和句子边界检测
- `utils/segmentTranslator.js`: 分段翻译队列，支持异步批量翻译

### 环境配置 (Environment)
- PORT: 9001 (默认9000)
- LITELLM_URL: http://dev-hyu.s16z.org:4000
- TRANSLATION_MODEL: deepseek-chat (默认gpt-4o-mini)
- LITELLM_MASTER_KEY: sk-litellm123

### 工作流程 (Workflow)
1. 接收请求 → 语言检测 → 判断是否需要翻译
2. 中文请求: 翻译为英文 → 发送LiteLLM → 流式响应 → 翻译为中文 → SSE输出
3. 英文请求: 直接代理到LiteLLM → 智能重分段 → SSE输出

### 智能分段技术 (Smart Chunking)
- **问题解决**: 解决了英文单词边界断裂导致前端显示无间隔的问题
- **算法优先级**: 句子结束 > 标点符号 > 单词边界 > 强制分割
- **支持语言**: 中英文双语智能分段，保持语义完整性
- **实现方式**: SSESmartRechunker类重新组织LLM原始token流

