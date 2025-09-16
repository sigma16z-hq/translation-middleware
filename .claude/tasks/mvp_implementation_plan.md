# 基于Koa的流式翻译中间件MVP实现计划

## 项目结构设计

```
translation-middleware/
├── package.json
├── .env
├── app.js              # Koa应用主入口
├── middleware/
│   ├── translation.js  # 翻译中间件
│   ├── streaming.js    # 流式处理中间件
│   └── error.js        # 错误处理中间件
├── services/
│   ├── detector.js     # 语言检测服务
│   ├── translator.js   # 翻译服务
│   └── proxy.js        # LiteLLM代理服务
├── utils/
│   ├── sse.js          # SSE工具函数
│   └── buffer.js       # 流式缓冲工具
├── test/
│   └── streaming.test.js # 流式功能测试
└── docker/
    ├── Dockerfile
    └── docker-compose.yml
```

## 开发步骤详解

### 第1步：项目初始化（20分钟）

**创建项目目录和基础配置**
```bash
mkdir translation-middleware
cd translation-middleware
npm init -y
npm install koa koa-router koa-bodyparser koa-cors axios dotenv
npm install --save-dev nodemon
```

**配置package.json脚本**
```json
{
  "scripts": {
    "start": "node app.js",
    "dev": "nodemon app.js",
    "test": "node test/streaming.test.js"
  }
}
```

**创建.env配置文件**
```bash
PORT=8000
LITELLM_URL=http://localhost:4000
TRANSLATION_MODEL=gpt-4o-mini
LOG_LEVEL=info
```

### 第2步：Koa应用框架（45分钟）

**app.js - Koa应用主入口**
- Koa应用实例化和基础配置
- 中间件注册（bodyparser、CORS、错误处理）
- 路由配置和流式处理集成
- 翻译中间件和流式中间件集成
- 服务启动和监听配置

**middleware/error.js - 错误处理中间件**
- 统一错误处理和格式化
- 流式错误的特殊处理
- 错误日志记录和响应

**关键实现点**：
- Koa中间件洋葱模型的正确使用
- 流式响应的错误处理机制
- OpenAI API格式的完整兼容

### 第3步：语言检测和翻译中间件（90分钟）

**services/detector.js - 语言检测服务**
```javascript
function detectChinese(messages) {
  // 提取用户消息内容
  // 计算中文字符比例
  // 返回是否需要翻译的布尔值
}
```

**services/translator.js - 翻译服务**
```javascript
async function translateRequest(requestBody) {
  // 提取messages中的用户内容
  // 调用翻译API转为英文
  // 构造新的请求体
}

async function translateText(text, direction) {
  // direction: 'zh-en' 或 'en-zh'
  // 调用LiteLLM进行翻译
  // 返回翻译结果
}
```

**middleware/translation.js - 翻译中间件**
- 语言检测和翻译需求判断
- 请求翻译处理和状态设置
- 错误处理和降级策略

### 第4步：流式代理和缓冲系统（120分钟）

**services/proxy.js - LiteLLM流式代理**
```javascript
async function createProxyStream(requestBody) {
  // 建立到LiteLLM的流式连接
  // 设置stream=true参数
  // 返回可读流对象
}
```

**utils/sse.js - Server-Sent Events工具**
```javascript
function setupSSE(ctx) {
  // 设置SSE响应头
  // 配置流式连接参数
}

function writeSSE(ctx, data) {
  // 写入SSE格式数据
}

function parseSSEData(chunk) {
  // 解析LiteLLM的SSE数据
}
```

**utils/buffer.js - 流式翻译缓冲**
```javascript
class StreamTranslationBuffer {
  // 缓冲流式内容
  // 触发条件判断
  // 批量翻译处理
}
```

### 第5步：流式处理中间件集成（90分钟）

**middleware/streaming.js - 流式处理核心**
```javascript
async function processStreamWithTranslation(ctx) {
  // 建立LiteLLM流式连接
  // 处理流式数据和翻译
  // 管理SSE输出流
  // 处理流结束和错误
}
```

**功能要求**：
- 完整的SSE流式响应处理
- 流式翻译缓冲和触发机制
- 英文请求的直接代理模式
- 错误情况的流式错误响应

### 第6步：主要业务逻辑集成（45分钟）

**核心处理流程实现**：
```javascript
app.post('/v1/chat/completions', async (req, res) => {
  try {
    // 1. 请求验证和日志
    validateRequest(req.body);
    logRequest(req);

    // 2. 语言检测
    const translationNeeded = needsTranslation(req.body.messages);

    // 3. 请求翻译（条件性）
    let processedBody = req.body;
    if (translationNeeded) {
      processedBody = await translateRequest(req.body);
    }

    // 4. 转发到LiteLLM
    const llmResponse = await forwardToLiteLLM(processedBody);

    // 5. 响应翻译（条件性）
    let finalResponse = llmResponse;
    if (translationNeeded) {
      finalResponse = await translateResponse(llmResponse);
    }

    // 6. 返回结果
    res.json(finalResponse);
    logResponse(finalResponse);

  } catch (error) {
    handleError(error, res);
  }
});
```

### 第7步：错误处理和日志（30分钟）

**错误类型定义**：
- 网络错误（连接LiteLLM失败）
- 翻译错误（翻译API调用失败）
- 格式错误（请求格式不正确）
- 服务错误（内部逻辑错误）

**降级策略**：
- 翻译失败时返回原始内容
- 网络错误时进行重试
- 无法处理时透传给LiteLLM

**日志记录**：
- 请求基本信息（不记录敏感内容）
- 翻译操作记录
- 错误详细信息
- 性能时间统计

### 第8步：基础测试（30分钟）

**test/basic.test.js - 功能验证**
```javascript
// 测试用例：
// 1. 中文请求 -> 中文响应
// 2. 英文请求 -> 英文响应（透传）
// 3. 混合语言处理
// 4. 错误情况处理
// 5. API格式兼容性
```

**手动测试脚本**：
```bash
# 创建测试脚本
# test-chinese.sh
# test-english.sh
# test-error-handling.sh
```

### 第9步：Docker配置（15分钟）

**Dockerfile**：
```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --production
COPY . .
EXPOSE 8000
CMD ["npm", "start"]
```

**docker-compose.yml**：
```yaml
services:
  translation-middleware:
    build: .
    ports:
      - "8000:8000"
    environment:
      - LITELLM_URL=http://litellm:4000
    depends_on:
      - litellm
  # 可以引用现有的LiteLLM服务
```
