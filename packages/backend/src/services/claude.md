# Services 服务模块详细说明

本目录包含了翻译中间件服务的核心业务逻辑，提供语言检测、翻译处理、代理服务等核心功能支持。

## 文件概览

| 文件名 | 主要职责 | 核心功能 | 依赖模块 | 使用状态 |
|--------|----------|----------|----------|----------|
| `detector.js` | 智能语言检测 | 中文字符比例检测 | 无 | ✅ 核心模块 |
| `translator.js` | 双向翻译服务 | 请求翻译、文本翻译 | axios, logger | ✅ 核心模块 |
| `proxy.js` | 流式代理服务 | SSE流创建、智能重分段 | axios, logger, smartChunker | ✅ 核心模块 |

## 详细功能说明

### 1. detector.js - 智能语言检测服务

**使用场景**:
- 在translation.js中判断是否需要启动翻译模式
- 根据中文字符比例（阈值30%）自动决定翻译策略
- 避免对纯英文内容进行不必要的翻译处理
- 支持OpenAI Chat Completions API的智能语言识别

**核心函数: detectChinese(messages)**

#### 参数说明:
- `messages`: OpenAI格式的消息数组，包含role和content字段

#### 工作算法:
```javascript
检测流程:
1. 过滤出role为'user'的消息
2. 提取所有用户消息的content内容
3. 统计中文字符数量（Unicode范围: \u4e00-\u9fff）
4. 计算中文字符占非空白字符的比例
5. 比例 > 30% 时返回true，触发翻译模式
```

#### 技术特点:
- **精确计算**: 排除空白字符，只计算有效字符比例
- **Unicode范围**: 支持完整的中文字符集识别
- **阈值优化**: 30%阈值避免误判和过度翻译
- **控制台日志**: 实时输出检测结果供调试分析

**当前使用**: 在 `middleware/translation.js:14` 中被调用

### 2. translator.js - 双向翻译服务

**使用场景**:
- 在translation.js中翻译整个用户请求（中文→英文）
- 在segmentTranslator.js中分段翻译响应流（英文→中文）
- 支持OpenAI Chat Completions格式的消息批量翻译
- 提供翻译失败时的自动降级机制

**核心函数1: translateRequest(requestBody)**

#### 功能说明:
- **输入**: OpenAI格式的完整请求体
- **处理**: 遍历messages数组，翻译所有role为'user'的消息内容
- **输出**: 包含翻译后消息的新请求体
- **方向**: 固定为 `zh-en`（中文→英文）

#### 实现逻辑:
```javascript
处理流程:
1. 提取requestBody.messages数组
2. 使用Promise.all并发处理所有消息
3. 对role='user'的消息调用translateText进行翻译
4. 保持其他角色消息（system, assistant）不变
5. 返回新的requestBody对象
```

**核心函数2: translateText(text, direction)**

#### 参数说明:
- `text`: 待翻译的文本内容
- `direction`: 翻译方向
  - `'zh-en'`: 中文→英文（用户请求）
  - `'en-zh'`: 英文→中文（响应内容）

#### 功能特性:
- **智能提示**: 根据方向自动生成合适的翻译提示词
- **LiteLLM集成**: 直接调用LiteLLM的Chat Completions API
- **详细日志**: 完整的请求/响应日志记录
- **失败降级**: 翻译失败时返回原文，不中断服务
- **性能优化**: 低温度参数(0.1)确保翻译一致性

#### 环境配置:
```bash
# 翻译模型配置
TRANSLATION_MODEL=deepseek-chat  # 默认: gpt-4o-mini
LITELLM_URL=http://dev-hyu.s16z.org:4000
LITELLM_MASTER_KEY=sk-litellm123
```

#### 技术特点:
- **并发翻译**: translateRequest中使用Promise.all提升性能
- **错误容错**: 详细的错误信息记录和降级处理
- **调试支持**: 完整的TRANSLATOR-DEBUG日志输出
- **超时控制**: 30秒请求超时保护

**当前使用**:
- `middleware/translation.js:20` - 调用translateRequest
- `utils/segmentTranslator.js:98` - 调用translateText

### 3. proxy.js - 流式代理服务

**使用场景**:
- 在streaming.js中创建到LiteLLM的流式连接
- 英文请求的直接流式代理（带智能重分段）
- 中文请求翻译后的流式转发
- 维护与LiteLLM的长连接，处理Server-Sent Events协议

**核心函数1: createProxyStream(requestBody)**

#### 功能说明:
- **输入**: OpenAI格式的请求体
- **输出**: LiteLLM的响应流对象
- **特性**: 自动设置stream=true，建立SSE连接

#### 技术实现:
```javascript
配置特点:
- 响应类型: 'stream' (Node.js流对象)
- Accept头: 'text/event-stream' (SSE协议)
- 超时控制: 30秒连接超时
- 认证方式: Bearer Token
```

#### 请求流程:
1. 记录详细的LLM请求日志
2. 发送POST请求到LiteLLM的/v1/chat/completions端点
3. 自动添加stream=true参数
4. 返回原始响应流供后续处理

**核心函数2: proxyStreamDirect(ctx)**

#### 功能说明:
- **适用场景**: 英文内容的直接代理（无需翻译）
- **核心特性**: 集成SSESmartRechunker智能重分段
- **输出格式**: 符合OpenAI Chat Completions SSE规范

#### 智能重分段机制:
```javascript
处理流程:
1. 调用createProxyStream建立LiteLLM连接
2. 创建SSESmartRechunker实例
3. 监听LiteLLM的原始数据流
4. 重分段处理解决单词边界断裂问题
5. 输出优化后的SSE流给客户端
```

#### 事件处理:
- **data事件**: 记录原始chunk日志，交给重分段器处理
- **end事件**: 正常结束连接
- **error事件**: 错误处理和graceful关闭

#### 技术特点:
- **智能分段**: 使用SmartChunker避免英文单词断裂
- **协议兼容**: 完全兼容OpenAI SSE格式
- **性能优化**: 流式处理，低延迟响应
- **错误恢复**: 完整的错误处理和连接管理
- **日志完整**: 请求前/响应中的完整日志记录

**当前使用**:
- `middleware/streaming.js:38` - 调用createProxyStream
- `middleware/streaming.js:17` - 调用proxyStreamDirect
- `proxy.js:41` - createProxyStream内部被proxyStreamDirect调用

## 模块协作关系

```
完整请求处理流程:
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│  用户POST请求    │ → │  detector.js     │ → │ 语言检测判断     │
│ /v1/chat/...    │    │ detectChinese()  │    │ 中文比例>30%?   │
└─────────────────┘    └──────────────────┘    └─────────────────┘
                                ↓                        ↓
                         ┌─────────────┐         ┌─────────────┐
                         │   中文路径   │         │   英文路径   │
                         └─────────────┘         └─────────────┘
                                ↓                        ↓
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│ translator.js   │ ← │ translation.js   │    │ streaming.js    │
│ translateRequest│    │ 翻译中间件处理    │    │ 直接流式代理     │
└─────────────────┘    └──────────────────┘    └─────────────────┘
         ↓                       ↓                        ↓
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│ proxy.js        │ ← │ streaming.js     │ → │ proxy.js        │
│ createProxy-    │    │ 流式翻译处理      │    │ proxyStream-    │
│ Stream()        │    │                  │    │ Direct()        │
└─────────────────┘    └──────────────────┘    └─────────────────┘
         ↓                       ↓                        ↓
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│    LiteLLM      │ ← │    LiteLLM       │ ← │   LiteLLM       │
│   英文请求       │    │   英文请求        │    │  英文请求        │
└─────────────────┘    └──────────────────┘    └─────────────────┘
         ↓                       ↓                        ↓
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   英文SSE响应    │ → │ segmentTranslator│    │ smartChunker    │
│                 │    │ 分段翻译为中文    │    │ 智能重分段       │
└─────────────────┘    └──────────────────┘    └─────────────────┘
         ↓                       ↓                        ↓
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   用户接收       │ ← │   中文SSE输出     │    │  英文SSE输出     │
│   中文流式响应   │    │                  │    │                 │
└─────────────────┘    └──────────────────┘    └─────────────────┘
```

## 性能特性分析

### 1. 智能路由优化
- **语言检测**: detector.js的30%阈值避免不必要翻译
- **分流处理**: 英文直接代理，中文翻译后代理
- **零拷贝流**: 英文请求zero-copy直接转发

### 2. 翻译性能优化
- **并发翻译**: translateRequest使用Promise.all并发处理
- **分段翻译**: segmentTranslator异步队列避免长时间阻塞
- **失败降级**: 翻译失败时返回原文，不中断服务
- **模型选择**: 支持deepseek-chat等高性能翻译模型

### 3. 流式处理优化
- **智能分段**: smartChunker解决单词边界断裂问题
- **实时输出**: SSE协议实现低延迟流式响应
- **连接复用**: 长连接减少握手开销
- **超时控制**: 30秒超时保护避免连接泄漏

## 技术依赖

### 核心依赖:
- **axios**: HTTP客户端，支持流式请求
- **logger**: 统一日志记录（来自../utils/logger）
- **smartChunker**: 智能重分段器（来自../utils/smartChunker）

### 外部服务:
- **LiteLLM服务**: AI模型访问代理
- **OpenAI兼容API**: 完全兼容Chat Completions格式

### 环境配置:
```bash
# 必需配置
LITELLM_URL=http://dev-hyu.s16z.org:4000
LITELLM_MASTER_KEY=sk-litellm123

# 可选配置
TRANSLATION_MODEL=deepseek-chat  # 默认: gpt-4o-mini
PORT=9001  # 默认: 9000
```

## 使用情况统计

- **detector.js**: 在1个文件中被使用，是语言检测的唯一入口
- **translator.js**: 在2个文件中被使用，核心翻译服务
  - translateRequest: 用于批量消息翻译
  - translateText: 用于单条文本翻译和分段翻译
- **proxy.js**: 在1个文件中被使用，流式代理的核心服务
  - createProxyStream: 被streaming.js和内部调用
  - proxyStreamDirect: 英文内容的直接代理入口

## 扩展能力

### 1. 翻译模型扩展
- 支持任意LiteLLM兼容的翻译模型
- 环境变量热切换，无需重启服务
- 不同翻译任务可使用不同模型

### 2. 语言检测扩展
- 阈值可配置化（当前硬编码30%）
- 支持更多语言的Unicode范围检测
- 可扩展为多语言检测（非仅中英文）

### 3. 代理功能扩展
- 智能重分段算法可调整参数
- 支持更多SSE事件类型处理
- 可扩展为多后端负载均衡代理

## 错误处理机制

### 1. 翻译失败处理
- **降级策略**: 翻译失败时返回原文
- **详细日志**: 记录失败原因和请求详情
- **不中断服务**: 单次翻译失败不影响整体流程

### 2. 代理连接处理
- **超时控制**: 30秒连接超时自动断开
- **错误传播**: 将LiteLLM错误正确传递给客户端
- **优雅关闭**: 流结束时正确关闭连接

### 3. 参数验证
- **消息格式**: 验证OpenAI Chat Completions格式
- **空值处理**: 对空消息和无效参数的保护
- **类型检查**: 确保传入参数类型正确