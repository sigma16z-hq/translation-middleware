# Utils 工具模块详细说明

本目录包含了翻译中间件服务的核心工具模块，提供流式处理、日志记录、SSE通信、智能分段、分段翻译等基础功能支持。

## 文件概览

| 文件名 | 主要职责 | 核心功能 | 依赖模块 | 使用状态 |
|--------|----------|----------|----------|----------|
| `logger.js` | 分类日志记录 | 文件日志、控制台输出 | fs, path | ✅ 核心模块 |
| `sse.js` | Server-Sent Events 工具 | SSE协议处理、数据解析 | 无 | ✅ 广泛使用 |
| `segmentTranslator.js` | 分段翻译队列 | 异步分段翻译、队列管理 | translator, logger | ✅ 活跃使用 |
| `smartChunker.js` | 智能文本分段 | 语义边界分段、SSE流重分段 | sse, logger | ✅ 特定场景 |
| `buffer.js` | ~~智能流式翻译缓冲~~ | 已弃用，功能迁移至segmentTranslator | - | ❌ 已废弃 |

## 详细功能说明

### 1. logger.js - 分类日志系统

**使用场景**:
- 记录应用运行状态、错误信息、LLM交互、翻译过程
- 提供文件持久化和控制台实时输出
- 支持按日期和类型分类存储日志
- 在项目的7个核心文件中被广泛使用

**核心类: Logger (单例模式)**

#### 日志文件结构:
```
logs/
├── app-2024-09-12.log           # 应用通用日志
├── error-2024-09-12.log         # 错误日志
├── llm-requests-2024-09-12.log  # LLM请求日志
├── llm-responses-2024-09-12.log # LLM响应日志
└── translations-2024-09-12.log  # 翻译过程日志
```

#### 核心方法:

**1. info(message)**
- **用途**: 记录应用通用信息
- **输出**: `app-{date}.log` + 控制台

**2. error(message)**
- **用途**: 记录错误信息
- **输出**: `error-{date}.log` + 控制台错误流

**3. llmRequest(data) / llmResponse(data)**
- **用途**: 记录LLM交互详情
- **特点**:
  - 请求完整记录JSON数据
  - 响应内容截断显示(防止控制台刷屏)
  - 支持字符串和对象数据

**4. translation(direction, original, translated)**
- **用途**: 记录翻译过程
- **参数**:
  - `direction`: 翻译方向(如 `en-zh`, `zh-en`)
  - `original`: 原始文本
  - `translated`: 翻译结果
- **优化**: 自动截断长文本，只记录前100/50字符

#### 工具方法:
- `getDateString()`: 生成 YYYY-MM-DD 格式日期
- `getTimestamp()`: 生成 ISO 时间戳
- `ensureLogsDir()`: 自动创建日志目录

**技术特点**:
- **分类存储**: 按功能和日期自动分类日志文件
- **自动截断**: 防止长内容影响日志可读性
- **双重输出**: 文件持久化 + 控制台实时显示
- **容错设计**: 文件写入失败时不影响主程序运行

### 2. sse.js - Server-Sent Events 工具

**使用场景**:
- 实现OpenAI Chat Completions API的流式响应
- 处理与LiteLLM的流式通信协议
- 在 `middleware/streaming.js` 中处理SSE数据流
- 在 `smartChunker.js` 中解析SSE数据

**核心功能模块:**

#### 1. setupSSE(ctx)
- **功能**: 配置SSE响应环境
- **网络优化**:
  ```javascript
  ctx.request.socket.setTimeout(0);    // 禁用超时
  ctx.req.socket.setNoDelay(true);     // 禁用Nagle算法
  ctx.req.socket.setKeepAlive(true);   // 保持连接
  ```
- **响应头设置**:
  ```javascript
  'Content-Type': 'text/plain; charset=utf-8'  # SSE标准格式
  'Cache-Control': 'no-cache'                  # 禁用缓存
  'Connection': 'keep-alive'                   # 长连接
  'Access-Control-Allow-Origin': '*'           # CORS支持
  ```
- **Koa集成**: `ctx.respond = false` 绕过Koa的响应处理

#### 2. writeSSE(ctx, data)
- **功能**: 发送SSE格式数据
- **格式**: `data: {JSON}\\n\\n`
- **用途**: 发送流式响应数据块

#### 3. endSSE(ctx)
- **功能**: 结束SSE流
- **格式**: `data: [DONE]\\n\\n`
- **作用**: 通知客户端流结束

#### 4. parseSSEData(chunk)
- **功能**: 解析LiteLLM返回的SSE数据
- **处理逻辑**:
  ```javascript
  1. 按行分割数据块
  2. 查找以 'data: ' 开头的行
  3. 跳过 '[DONE]' 标记
  4. JSON解析数据内容
  5. 错误时继续处理下一行
  ```
- **容错**: JSON解析失败时不中断处理

**技术特点**:
- **协议标准**: 完全符合SSE协议规范
- **性能优化**: 网络层面的优化配置
- **容错解析**: 健壮的数据解析机制
- **Koa兼容**: 与Koa框架无缝集成

### 3. segmentTranslator.js - 分段翻译队列

**使用场景**:
- 智能分段和异步翻译长文本内容
- 在 `middleware/streaming.js` 中处理流式翻译需求
- 管理翻译任务队列，避免翻译阻塞
- 提供翻译进度跟踪和错误处理

**核心类: SegmentTranslationQueue**

#### 配置参数:
```javascript
constructor(options = {}) {
  this.SEGMENT_LENGTH = 200;        // 默认分段长度
  this.MAX_SEGMENT_LENGTH = 400;    // 最大分段长度
  this.sentenceEnders = /[.!?。！？]\s*/g; // 句子结束标记

  this.buffer = '';                 // 内容缓冲区
  this.queue = [];                  // 翻译队列
  this.isProcessing = false;        // 队列处理状态
  this.segmentIdCounter = 1;        // 分段ID计数器
  this.onSegmentComplete = callback; // 完成回调
  this.onError = errorCallback;     // 错误回调
}
```

#### 核心方法:

**1. addContent(content)**
- **功能**: 添加内容到缓冲区并尝试分段
- **流程**: 内容添加 → 检查分段条件 → 创建分段任务

**2. trySegmentation()**
- **功能**: 智能分段判断
- **逻辑**:
  ```javascript
  if (bufferLength >= SEGMENT_LENGTH) {
    if (找到句子结束标记) {
      按句子边界分段
    } else if (bufferLength >= MAX_SEGMENT_LENGTH) {
      强制分段
    }
  }
  ```

**3. processQueue()**
- **功能**: 异步处理翻译队列
- **特性**:
  - 并发控制：一次只处理一个翻译任务
  - 错误处理：翻译失败时自动清理和通知
  - 进度跟踪：记录翻译时间和状态

**4. forceProcessRemaining()**
- **功能**: 强制处理缓冲区剩余内容
- **场景**: 流结束时确保所有内容都被翻译

#### 状态管理:

**分段状态**:
- `pending`: 等待翻译
- `translating`: 正在翻译
- `completed`: 翻译完成
- `failed`: 翻译失败

**队列监控**:
- `getStatus()`: 获取队列状态信息
- `hasActiveTasks()`: 检查是否有活跃任务

**技术特点**:
- **智能分段**: 基于句子边界的语义分段
- **异步处理**: 非阻塞的队列处理机制
- **错误恢复**: 单个分段失败不影响整体流程
- **回调机制**: 灵活的事件通知系统

### 4. smartChunker.js - 智能文本分段

**使用场景**:
- 解决英文单词边界断裂问题
- 在 `services/proxy.js` 中重新组织LLM token流
- 提供语义完整的文本分段
- 支持中英文双语智能分段

**核心类1: SmartChunker**

#### 配置参数:
```javascript
constructor(options = {}) {
  this.chunkSize = 30;        // 目标chunk大小
  this.minChunkSize = 15;     // 最小chunk大小
  this.maxChunkSize = 50;     // 最大chunk大小
  this.onChunk = callback;    // chunk输出回调

  // 语言边界检测
  this.wordBoundaries = /\s+/;              // 单词边界
  this.sentenceEnders = /[.!?。！？]\s*/;   // 句子结束
  this.punctuation = /[,;:，；：]/;         // 标点符号
}
```

#### 智能分段算法:
```javascript
分段优先级:
1. 句子结束处 (最高优先级)
2. 标点符号处
3. 单词边界处
4. 强制分割 (避免单词内断裂)
```

**核心类2: SSESmartRechunker**

#### 功能特性:
- **SSE流处理**: 接收LiteLLM的原始SSE数据
- **智能重分段**: 使用SmartChunker重新组织内容
- **元数据保持**: 保留原始SSE的id、created、model等信息
- **流式输出**: 实时输出重分段后的SSE数据

#### 处理流程:
```javascript
LiteLLM SSE输入 → parseSSEData解析 → SmartChunker分段 → 重新封装SSE → 输出
```

**技术特点**:
- **语义保持**: 避免在单词中间分割
- **多语言支持**: 中英文标点和边界识别
- **实时处理**: 流式数据的实时重分段
- **协议兼容**: 完全兼容OpenAI SSE格式

### 5. buffer.js - 已废弃

该文件中的 `StreamTranslationBuffer` 类已被废弃，功能已迁移至 `segmentTranslator.js`。

保留文件仅用于参考，实际项目中请使用 `SegmentTranslationQueue` 类。

## 模块协作关系

```
streaming.js 中的流程:
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   setupSSE()    │ → │ SegmentTranslation│ → │   writeSSE()    │
│   (sse.js)      │    │   Queue          │    │   (sse.js)      │
│                 │    │ (segmentTranslator│    │                 │
└─────────────────┘    └──────────────────┘    └─────────────────┘
         ↓                       ↓                       ↓
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│ logger.info()   │ ← │ logger.translation│ ← │ logger.llmResponse│
│ (logger.js)     │    │ (logger.js)      │    │ (logger.js)     │
└─────────────────┘    └──────────────────┘    └─────────────────┘

proxy.js 中的流程:
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│ LiteLLM SSE流   │ → │ SSESmartRechunker│ → │  重分段SSE输出   │
│                 │    │ (smartChunker.js)│    │                 │
└─────────────────┘    └──────────────────┘    └─────────────────┘
```

## 性能考虑

1. **分段策略**: segmentTranslator.js 的智能分段避免了频繁翻译请求
2. **网络优化**: sse.js 的socket配置优化了流式传输性能
3. **日志优化**: logger.js 的内容截断避免了大量IO开销
4. **智能分段**: smartChunker.js 解决单词边界问题，提升用户体验
5. **内存管理**: 及时清空缓冲区和队列，避免内存泄漏

## 最佳实践

1. **分段翻译**: 使用 SegmentTranslationQueue 处理长文本翻译
2. **日志分类**: 使用合适的日志方法记录不同类型的信息
3. **SSE流程**: 按照 setupSSE → writeSSE → endSSE 的标准流程处理
4. **智能分段**: 使用 SSESmartRechunker 解决单词边界断裂问题
5. **错误处理**: 所有工具模块都提供了容错机制，使用时无需额外处理

## 使用情况统计

- **logger.js**: 在7个文件中被使用，是最核心的工具模块
- **sse.js**: 在2个文件中被使用，处理所有SSE相关功能
- **segmentTranslator.js**: 在streaming.js中被使用，处理分段翻译
- **smartChunker.js**: 在proxy.js中被使用，解决token分段问题
- **buffer.js**: 已废弃，不再使用