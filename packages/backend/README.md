# Translation Middleware - Backend

基于Koa.js的流式翻译中间件服务后端。

## 功能特性

- **自动语言检测**: 检测中文内容比例，超过30%时启动翻译模式
- **双向翻译代理**: 中文请求→英文→LiteLLM→英文响应→中文流式输出
- **OpenAI兼容API**: 完全兼容OpenAI Chat Completions API格式
- **流式处理**: 使用Server-Sent Events实现实时流式翻译输出
- **智能分段**: 支持单词边界和句子边界检测的智能文本分段

## 技术架构

```
客户端 → Koa中间件 → LiteLLM → AI模型
      ← SSE流式输出 ←        ←
```

### 核心组件

- `src/app.js`: Koa应用主入口，路由配置
- `src/middleware/`: 翻译、流式、错误处理中间件
- `src/services/`: 语言检测、翻译、代理服务
- `src/utils/`: SSE工具、缓冲器、智能分段器、日志工具

### 关键新增文件

- `src/services/proxy.js`: 支持智能重分段的流式代理服务
- `src/utils/smartChunker.js`: 智能分段器，解决英文单词边界问题
- `src/utils/segmentTranslator.js`: 分段翻译队列，支持异步批量处理

## 环境配置

```bash
PORT=9001                                           # 服务端口 (默认9000)
LITELLM_URL=http://dev-hyu.s16z.org:4000            # LiteLLM服务地址
TRANSLATION_MODEL=deepseek-chat                     # 翻译模型
LITELLM_MASTER_KEY=sk-litellm123                    # LiteLLM API密钥
```

## 启动方式

```bash
# 开发模式
pnpm dev

# 生产模式  
pnpm start

# 运行测试
pnpm test
```

## API端点

- `GET /health` - 健康检查
- `POST /v1/chat/completions` - OpenAI兼容的聊天完成API

## 工作流程

1. 接收请求 → 语言检测 → 判断是否需要翻译
2. 中文请求: 翻译为英文 → 发送LiteLLM → 流式响应 → 翻译为中文 → SSE输出
3. 英文请求: 直接代理到LiteLLM → 智能重分段 → SSE输出

## 智能分段技术

### 问题解决
解决了英文内容在前端显示时单词无间隔的问题。原因是LLM返回的token块（如`" build"`, `" a"`, `" mo"`, `"at"`）直接转发导致单词边界断裂。

### 实现原理
使用`SSESmartRechunker`类重新组织LLM原始token流：

1. **优先级算法**: 句子结束 > 标点符号 > 单词边界 > 强制分割
2. **边界检测**: 支持中英文标点符号和单词边界识别
3. **智能缓冲**: 保持语义完整性的同时优化显示效果

### 配置参数
- `chunkSize`: 30 (目标分段长度)
- `minChunkSize`: 15 (最小分段长度)
- `maxChunkSize`: 50 (最大分段长度)