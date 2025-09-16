# 基于Koa的流式翻译中间件MVP方案

## 核心设计理念

**使用Koa框架 + 流式处理**：从一开始就实现流式翻译，提供流畅的中文AI对话体验

## Koa框架优势

### 为什么选择Koa
- **现代化设计**：原生async/await支持，代码更清晰
- **流式友好**：Koa的ctx.res是原生Node.js response，便于流式处理
- **中间件模式**：洋葱模型，便于添加翻译逻辑
- **错误处理**：统一的错误处理机制
- **轻量高效**：相比Express更加轻量，性能更好

### 技术栈
```json
{
  "dependencies": {
    "koa": "^2.14.0",
    "koa-router": "^12.0.0", 
    "koa-bodyparser": "^4.4.0",
    "koa-cors": "^0.0.16",
    "axios": "^1.6.0",
    "dotenv": "^16.0.0"
  }
}
```

## 流式翻译架构

### 数据流向
```
客户端 → Koa翻译中间件 → LiteLLM → AI模型
     ← 流式SSE输出    ←        ←

处理流程：
1. 中文请求 → 翻译为英文 → 发送给LiteLLM  
2. LiteLLM流式响应 → 缓冲积累 → 翻译 → SSE流式输出
```

### 核心组件架构
```
src/
├── app.js              # Koa应用主入口
├── middleware/
│   ├── translation.js  # 翻译中间件
│   ├── streaming.js    # 流式处理中间件  
│   └── error.js        # 错误处理中间件
├── services/
│   ├── detector.js     # 语言检测服务
│   ├── translator.js   # 翻译服务
│   └── proxy.js        # LiteLLM代理服务
└── utils/
    ├── sse.js          # SSE工具函数
    └── buffer.js       # 流式缓冲工具
```

## 核心实现方案

### 1. Koa应用主框架

```javascript
// app.js
const Koa = require('koa');
const Router = require('koa-router');
const bodyParser = require('koa-bodyparser');
const cors = require('koa-cors');

const translationMiddleware = require('./middleware/translation');
const streamingMiddleware = require('./middleware/streaming');
const errorMiddleware = require('./middleware/error');

const app = new Koa();
const router = new Router();

// 全局中间件
app.use(errorMiddleware());
app.use(cors());
app.use(bodyParser());

// 流式翻译路由
router.post('/v1/chat/completions', 
  translationMiddleware(),
  streamingMiddleware()
);

app.use(router.routes());
app.use(router.allowedMethods());

const PORT = process.env.PORT || 8000;
app.listen(PORT, () => {
  console.log(`Translation middleware running on port ${PORT}`);
});
```

### 2. 翻译处理中间件

```javascript
// middleware/translation.js
const { detectChinese } = require('../services/detector');
const { translateRequest } = require('../services/translator');

module.exports = () => {
  return async (ctx, next) => {
    try {
      const { messages } = ctx.request.body;
      
      // 检测是否需要翻译
      const needsTranslation = detectChinese(messages);
      
      if (needsTranslation) {
        // 翻译请求内容
        ctx.request.body = await translateRequest(ctx.request.body);
        ctx.state.needsTranslation = true;
      } else {
        ctx.state.needsTranslation = false;
      }
      
      await next();
    } catch (error) {
      ctx.throw(500, `Translation error: ${error.message}`);
    }
  };
};
```

### 3. 流式处理中间件

```javascript
// middleware/streaming.js
const { createProxyStream } = require('../services/proxy');
const { StreamTranslationBuffer } = require('../utils/buffer');
const { setupSSE, writeSSE, endSSE } = require('../utils/sse');

module.exports = () => {
  return async (ctx) => {
    const { needsTranslation } = ctx.state;
    
    try {
      // 设置SSE响应头
      setupSSE(ctx);
      
      if (!needsTranslation) {
        // 英文请求直接代理
        return await proxyStreamDirect(ctx);
      }
      
      // 中文请求需要翻译处理
      await processStreamWithTranslation(ctx);
      
    } catch (error) {
      writeSSE(ctx, { error: error.message });
      endSSE(ctx);
    }
  };
};

async function processStreamWithTranslation(ctx) {
  const litellmStream = await createProxyStream(ctx.request.body);
  const buffer = new StreamTranslationBuffer();
  
  litellmStream.on('data', async (chunk) => {
    try {
      const sseData = parseSSEData(chunk);
      
      if (sseData?.choices?.[0]?.delta?.content) {
        const content = sseData.choices[0].delta.content;
        
        // 处理流式缓冲和翻译
        const translated = await buffer.processChunk(content);
        
        if (translated) {
          // 构造翻译后的SSE响应
          const translatedSSE = {
            ...sseData,
            choices: [{
              ...sseData.choices[0],
              delta: { content: translated }
            }]
          };
          
          writeSSE(ctx, translatedSSE);
        }
      }
      
      // 处理流结束
      if (sseData?.choices?.[0]?.finish_reason) {
        const finalTranslated = await buffer.flush();
        if (finalTranslated) {
          writeSSE(ctx, {
            ...sseData,
            choices: [{
              ...sseData.choices[0], 
              delta: { content: finalTranslated }
            }]
          });
        }
        endSSE(ctx);
      }
      
    } catch (error) {
      console.error('Stream chunk processing error:', error);
    }
  });
  
  litellmStream.on('error', (error) => {
    writeSSE(ctx, { error: error.message });
    endSSE(ctx);
  });
}
```

### 4. 流式缓冲处理

```javascript
// utils/buffer.js
const { translateText } = require('../services/translator');

class StreamTranslationBuffer {
  constructor() {
    this.buffer = '';
    this.lastFlushTime = Date.now();
    this.minChunkSize = 80;  // 最小翻译单元
    this.maxWaitTime = 2000; // 最大等待时间
  }
  
  async processChunk(content) {
    this.buffer += content;
    
    if (this.shouldFlush()) {
      return await this.flush();
    }
    
    return null;
  }
  
  shouldFlush() {
    // 检查句子边界
    const hasSentenceEnd = /[.!?。！？\n]/.test(this.buffer);
    // 检查缓冲区大小
    const bufferSizeReached = this.buffer.length >= this.minChunkSize;
    // 检查等待时间
    const timeoutReached = Date.now() - this.lastFlushTime >= this.maxWaitTime;
    
    return (hasSentenceEnd && bufferSizeReached) || 
           this.buffer.length > 200 || 
           timeoutReached;
  }
  
  async flush() {
    if (!this.buffer.trim()) {
      return null;
    }
    
    try {
      const translated = await translateText(this.buffer, 'en-zh');
      this.buffer = '';
      this.lastFlushTime = Date.now();
      return translated;
    } catch (error) {
      console.error('Translation flush error:', error);
      // 翻译失败时返回原文
      const original = this.buffer;
      this.buffer = '';
      this.lastFlushTime = Date.now();
      return original;
    }
  }
}

module.exports = { StreamTranslationBuffer };
```

### 5. SSE工具函数

```javascript
// utils/sse.js
function setupSSE(ctx) {
  ctx.request.socket.setTimeout(0);
  ctx.req.socket.setNoDelay(true);
  ctx.req.socket.setKeepAlive(true);
  
  ctx.set({
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*'
  });
  
  ctx.respond = false; // 绕过Koa的响应处理
}

function writeSSE(ctx, data) {
  const sseData = `data: ${JSON.stringify(data)}\n\n`;
  ctx.res.write(sseData);
}

function endSSE(ctx) {
  ctx.res.write('data: [DONE]\n\n');
  ctx.res.end();
}

function parseSSEData(chunk) {
  const lines = chunk.toString().split('\n');
  for (const line of lines) {
    if (line.startsWith('data: ') && !line.includes('[DONE]')) {
      try {
        return JSON.parse(line.slice(6));
      } catch (e) {
        continue;
      }
    }
  }
  return null;
}

module.exports = { setupSSE, writeSSE, endSSE, parseSSEData };
```

### 6. LiteLLM代理服务

```javascript
// services/proxy.js
const axios = require('axios');

async function createProxyStream(requestBody) {
  const response = await axios({
    method: 'POST',
    url: `${process.env.LITELLM_URL}/v1/chat/completions`,
    data: { ...requestBody, stream: true },
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'text/event-stream'
    },
    responseType: 'stream',
    timeout: 30000
  });
  
  return response.data;
}

module.exports = { createProxyStream };
```

## 开发实现计划

### 第1阶段：Koa基础框架（1.5小时）
- 搭建Koa应用基础结构
- 配置路由和基础中间件  
- 实现基础的请求响应处理
- 验证框架可以正常运行

### 第2阶段：语言检测和请求翻译（1.5小时）
- 实现简单的中英文检测逻辑
- 添加请求翻译中间件
- 测试翻译请求的正确性
- 处理翻译失败的情况

### 第3阶段：流式代理连接（2小时）
- 建立到LiteLLM的流式连接
- 实现SSE响应头设置和数据写入
- 验证流式代理的基础功能
- 处理连接错误和超时

### 第4阶段：流式翻译缓冲（2小时）
- 实现StreamTranslationBuffer类
- 添加缓冲触发和翻译逻辑
- 集成流式翻译到主处理流程
- 测试缓冲策略的有效性

### 第5阶段：完整测试和优化（1小时）
- 端到端流式翻译测试
- 错误处理和边界情况测试
- 性能调优和用户体验改善
- 文档和部署配置

**总开发时间**：8小时

## 测试验证

### 功能测试脚本
```bash
# 测试流式中文翻译
curl -N -X POST http://localhost:8000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "gpt-4o-mini",
    "messages": [{"role": "user", "content": "什么是人工智能？请详细说明其发展历史和应用领域。"}],
    "stream": true
  }'

# 测试英文透传
curl -N -X POST http://localhost:8000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "gpt-4o-mini",
    "messages": [{"role": "user", "content": "What is artificial intelligence?"}], 
    "stream": true
  }'
```

### Docker部署配置
```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --production
COPY . .
EXPOSE 8000
CMD ["node", "app.js"]
```

```yaml
# docker-compose.yml
services:
  translation-middleware:
    build: .
    ports:
      - "8000:8000"
    environment:
      - LITELLM_URL=http://litellm:4000
      - TRANSLATION_MODEL=gpt-4o-mini
    depends_on:
      - litellm
```

## MVP预期效果

### 用户体验目标
- **首字响应**：4-6秒（包含请求翻译时间）
- **流式显示**：每2-3秒显示一段翻译结果
- **完整响应**：比直接调用LiteLLM慢40-60%
- **错误恢复**：翻译失败时显示英文原文

### 技术验证目标
- ✅ 验证Koa流式处理的稳定性
- ✅ 验证流式翻译的用户体验
- ✅ 验证与LiteLLM集成的可靠性
- ✅ 为后续优化提供基础架构

这个基于Koa的流式翻译MVP既保持了实现的简洁性，又充分利用了Koa框架的现代化特性和流式处理优势。