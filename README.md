# 翻译中间件MVP版本

基于Koa.js的流式翻译中间件，提供中英文双向翻译功能，专门为中文用户提供流畅的AI对话体验。

## 项目概述

### 核心功能
- 🤖 **智能语言检测**：自动识别中英文内容
- 🔄 **双向翻译**：中文请求→英文处理→中文响应
- 📡 **流式处理**：Server-Sent Events实时流式翻译
- 🎯 **OpenAI兼容**：完全兼容OpenAI API格式
- 🚀 **LiteLLM集成**：无缝对接多模型代理

### 技术架构
```
客户端 → Koa翻译中间件 → LiteLLM → AI模型
     ← 流式SSE输出    ←        ←

处理流程：
1. 中文请求 → 翻译为英文 → 发送给LiteLLM  
2. LiteLLM流式响应 → 缓冲积累 → 翻译 → SSE流式输出
```

## 项目结构

```
translation-middleware/
├── app.js              # Koa应用主入口
├── package.json        # 项目依赖配置
├── .env               # 环境变量配置
├── middleware/        # Koa中间件
│   ├── translation.js # 翻译处理中间件
│   ├── streaming.js   # 流式响应中间件
│   └── error.js       # 错误处理中间件
├── services/          # 业务服务层
│   ├── detector.js    # 语言检测服务
│   ├── translator.js  # 翻译服务
│   └── proxy.js       # LiteLLM代理服务
├── utils/            # 工具函数
│   ├── sse.js        # Server-Sent Events工具
│   └── buffer.js     # 流式翻译缓冲器
├── test/             # 测试文件
│   └── streaming.test.js # 流式功能测试
├── docker/           # Docker配置
│   ├── Dockerfile    # 容器构建配置
│   └── docker-compose.yml # 容器编排
└── docs/             # 项目文档
    └── README.md     # 本文档
```

## 快速开始

### 环境要求
- Node.js 18+
- npm/yarn
- LiteLLM服务

### 1. 安装依赖

```bash
cd translation-middleware
npm install
```

### 2. 环境配置

创建 `.env` 文件：
```env
PORT=9001
LITELLM_URL=http://dev-hyu.s16z.org:4000
TRANSLATION_MODEL=gpt-4o-mini
LOG_LEVEL=info
```

### 3. 启动服务

```bash
# 开发模式
npm run dev

# 生产模式
npm start
```

### 4. 验证服务

```bash
# 健康检查
curl http://localhost:9001/health

# 响应示例
{
  "status": "healthy",
  "timestamp": "2024-09-12T08:00:00.000Z",
  "service": "translation-middleware"
}
```

## API使用指南

### 端点信息
- **基础URL**: `http://localhost:9001`
- **主要端点**: `POST /v1/chat/completions`
- **兼容性**: 完全兼容OpenAI Chat Completions API

### 使用示例

#### 中文翻译请求
```bash
curl -N -X POST http://localhost:9001/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "gpt-4o-mini",
    "messages": [{"role": "user", "content": "什么是人工智能？请详细说明其发展历史和应用领域。"}],
    "stream": true
  }'
```

#### 英文透传请求
```bash
curl -N -X POST http://localhost:9001/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "gpt-4o-mini",
    "messages": [{"role": "user", "content": "What is artificial intelligence?"}], 
    "stream": true
  }'
```

### 工作流程

1. **语言检测**：分析请求中的中文字符比例
   - 中文字符占比 > 30% → 需要翻译
   - 否则 → 直接透传

2. **中文请求处理流程**：
   ```
   中文输入 → 翻译为英文 → LiteLLM处理 → 英文流式响应 → 
   智能缓冲 → 分段翻译 → 中文流式输出
   ```

3. **英文请求处理流程**：
   ```
   英文输入 → 直接转发LiteLLM → 英文流式透传输出
   ```

## 核心组件说明

### 语言检测器 (detector.js)
```javascript
function detectChinese(messages) {
  // 计算中文字符比例
  const chineseRatio = chineseChars.length / totalChars;
  return chineseRatio > 0.3; // 30%阈值
}
```

### 流式翻译缓冲器 (buffer.js)
```javascript
class StreamTranslationBuffer {
  shouldFlush() {
    // 智能触发条件：
    // 1. 句子边界 + 最小长度
    // 2. 超过200字符
    // 3. 等待时间超过2秒
  }
}
```

### SSE工具 (sse.js)
```javascript
function setupSSE(ctx) {
  // 设置流式响应头
  ctx.set({
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive'
  });
}
```

## Docker部署

### 构建镜像
```bash
docker build -f docker/Dockerfile -t translation-middleware .
```

### 使用Docker Compose
```bash
cd docker
docker-compose up -d
```

### 服务配置
```yaml
services:
  translation-middleware:
    ports:
      - "9001:9001"
    environment:
      - LITELLM_URL=http://dev-hyu.s16z.org:4000
      - TRANSLATION_MODEL=gpt-4o-mini
```

## 测试

### 运行测试套件
```bash
npm test
```

### 测试覆盖
- ✅ 健康检查测试
- ✅ 中文翻译流式测试
- ✅ 英文透传流式测试
- ✅ 错误处理测试

### 手动测试
```bash
# 启动测试脚本
node test/streaming.test.js
```

## 性能指标

### 响应时间目标
- **首字响应**: 4-6秒 (包含请求翻译时间)
- **流式显示**: 每2-3秒显示一段翻译结果  
- **完整响应**: 比直接调用慢40-60%
- **英文透传**: 与直接调用LiteLLM相同

### 并发能力
- **同时用户**: 100+
- **请求处理**: 1000+请求/小时
- **系统可用性**: 99.5%+

## 配置参数

### 环境变量
| 变量名 | 描述 | 默认值 |
|-------|------|--------|
| PORT | 服务端口 | 9001 |
| LITELLM_URL | LiteLLM服务地址 | http://localhost:4000 |
| TRANSLATION_MODEL | 翻译模型 | gpt-4o-mini |
| LOG_LEVEL | 日志级别 | info |

### 翻译参数
```javascript
// services/translator.js
const TRANSLATION_CONFIG = {
  maxTokens: 4000,        // 最大token数
  temperature: 0.1,       // 翻译温度（较低保证一致性）
  timeout: 30000,         // 请求超时时间
  retryAttempts: 3        // 重试次数
};
```

### 缓冲参数
```javascript
// utils/buffer.js  
const BUFFER_CONFIG = {
  minChunkSize: 80,       // 最小翻译单元
  maxWaitTime: 2000,      // 最大等待时间(ms)
  maxBufferSize: 200      // 强制刷新阈值
};
```

## 错误处理

### 错误类型
- **网络错误**: LiteLLM连接失败
- **翻译错误**: 翻译API调用失败  
- **格式错误**: 请求格式不正确
- **系统错误**: 内部逻辑错误

### 降级策略
1. **翻译失败** → 返回原始英文内容
2. **网络错误** → 自动重试3次
3. **严重故障** → 完全透传模式

### 错误响应格式
```json
{
  "error": {
    "message": "Translation service temporarily unavailable", 
    "type": "translation_error",
    "code": "service_degraded"
  }
}
```

## 监控和日志

### 日志格式
```
[2024-09-12 08:00:00] INFO: Translation middleware running on port 9001
[2024-09-12 08:00:01] INFO: Language detection - Chinese chars: 15, Total: 20, Ratio: 0.750
[2024-09-12 08:00:02] INFO: Translation zh-en: 什么是人工智能... → What is artificial intelligence...
```

### 关键指标监控
- 请求处理时间
- 翻译成功率  
- 缓存命中率
- 错误发生率
- 系统资源使用

## 开发指南

### 添加新的翻译提供商
1. 在 `services/translator.js` 中添加新的翻译函数
2. 更新环境变量配置
3. 添加相应的错误处理

### 自定义缓冲策略
1. 修改 `utils/buffer.js` 中的 `shouldFlush()` 方法
2. 调整缓冲参数配置
3. 进行性能测试验证

### 扩展中间件功能
1. 在 `middleware/` 目录创建新的中间件
2. 在 `app.js` 中注册中间件
3. 确保遵循Koa洋葱模型

## 故障排查

### 常见问题

**Q: 服务启动后404错误**
```bash
# 检查路由注册
curl -v http://localhost:9001/health

# 查看服务日志
npm start
```

**Q: 翻译响应慢**
```bash  
# 检查LiteLLM连接
curl http://dev-hyu.s16z.org:4000/health

# 调整缓冲参数
# 编辑 utils/buffer.js
```

**Q: 流式响应中断**
```bash
# 检查客户端超时设置
curl -N --max-time 60 http://localhost:9001/...

# 查看错误日志
tail -f logs/error.log
```

### 调试模式
```bash
# 启用详细日志
LOG_LEVEL=debug npm start

# 使用调试版本
node debug.js
```

## 贡献指南

### 代码规范
- 使用 async/await 而非 Promise
- 遵循 ESLint 配置
- 添加适当的错误处理
- 编写单元测试

### 提交规范
```
feat: 添加新功能
fix: 修复bug
docs: 更新文档  
test: 添加测试
refactor: 重构代码
```

## 许可证

MIT License

## 联系方式

如有问题或建议，请提交Issue或Pull Request。

---

*翻译中间件MVP - 让中文用户享受流畅的AI对话体验*