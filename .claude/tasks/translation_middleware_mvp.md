# 翻译中间件MVP版本技术方案

## MVP设计原则

**核心目标**：用最简单的方式验证翻译中间件的核心价值
- 快速实现并验证可行性
- 保持代码简单易懂
- 聚焦核心功能，暂时忽略优化

## MVP架构设计

### 极简架构
```
客户端 → 翻译中间件(Express.js) → LiteLLM代理 → AI模型
      ← 基础翻译处理      ←         ←
```

### 核心组件（仅保留必要部分）
1. **API兼容层**：接收OpenAI格式请求
2. **语言检测**：简单的中英文检测
3. **翻译处理**：基础翻译逻辑
4. **代理转发**：转发到LiteLLM

## MVP功能范围

### ✅ MVP包含功能
1. **基础API兼容**
   - 接收POST /v1/chat/completions请求
   - 支持OpenAI标准格式
   - 透传model、max_tokens等基础参数

2. **简单语言检测**
   - 基于字符统计的中英文检测
   - 阈值：中文字符比例 > 30% 认为是中文

3. **核心翻译功能**
   - 中文请求 → 翻译为英文 → 发送给LiteLLM
   - 英文响应 → 翻译为中文 → 返回给用户
   - 英文请求直接透传

4. **基础错误处理**
   - 网络错误重试（最多3次）
   - 翻译失败时返回原文
   - 基础日志记录

### ❌ MVP暂不包含功能
- 流式处理（先实现非流式）
- 缓存系统
- 复杂的术语保护
- 多层错误处理
- 性能监控
- 健康检查
- 智能降级

## 技术选型

### 最小技术栈
- **框架**：Express.js（简单易用）
- **HTTP客户端**：axios（社区成熟）
- **翻译API**：OpenAI GPT-4o-mini（复用现有配置）
- **语言检测**：自实现简单算法
- **部署**：单个Node.js进程

### 避免的复杂依赖
- ❌ Fastify（虽然性能好但增加学习成本）
- ❌ Redis缓存（MVP阶段不需要）
- ❌ 复杂的流处理库
- ❌ 专门的监控工具

## MVP实现核心逻辑

### 1. 请求处理流程
```javascript
app.post('/v1/chat/completions', async (req, res) => {
  try {
    // 1. 提取用户消息
    const userMessage = extractUserMessage(req.body);
    
    // 2. 检测语言
    const needsTranslation = detectChinese(userMessage);
    
    // 3. 翻译请求（如果需要）
    if (needsTranslation) {
      req.body = await translateRequest(req.body);
    }
    
    // 4. 转发到LiteLLM
    const response = await forwardToLiteLLM(req.body);
    
    // 5. 翻译响应（如果之前翻译了请求）
    if (needsTranslation) {
      response = await translateResponse(response);
    }
    
    // 6. 返回结果
    res.json(response);
  } catch (error) {
    // 简单错误处理
    res.status(500).json({ error: error.message });
  }
});
```

### 2. 语言检测算法
```javascript
function detectChinese(text) {
  const chineseChars = text.match(/[\u4e00-\u9fff]/g) || [];
  const totalChars = text.length;
  const chineseRatio = chineseChars.length / totalChars;
  return chineseRatio > 0.3; // 简单阈值判断
}
```

### 3. 翻译逻辑
```javascript
async function translateText(text, fromLang, toLang) {
  const response = await axios.post('http://localhost:4000/v1/chat/completions', {
    model: 'gpt-4o-mini',
    messages: [{
      role: 'user',
      content: `Translate from ${fromLang} to ${toLang}: ${text}`
    }],
    max_tokens: 4000
  });
  
  return response.data.choices[0].message.content;
}
```

## 部署配置

### 环境配置
```bash
# .env
PORT=8000
LITELLM_URL=http://localhost:4000
NODE_ENV=development
```

### package.json核心依赖
```json
{
  "dependencies": {
    "express": "^4.18.0",
    "axios": "^1.6.0",
    "dotenv": "^16.0.0"
  }
}
```

### Docker配置（可选）
```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
EXPOSE 8000
CMD ["npm", "start"]
```

## 验证计划

### 1. 基础功能验证
```bash
# 测试中文输入
curl -X POST http://localhost:8000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "gpt-4o-mini",
    "messages": [{"role": "user", "content": "什么是人工智能？"}]
  }'

# 测试英文输入（直接透传）
curl -X POST http://localhost:8000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "gpt-4o-mini", 
    "messages": [{"role": "user", "content": "What is AI?"}]
  }'
```

### 2. 性能基准（MVP目标）
- 中文翻译请求：15-30秒响应时间
- 英文透传请求：与直接调用LiteLLM相同
- 简单并发：支持10个同时请求

### 3. 成功标准
- ✅ 能够正确检测中英文
- ✅ 中文请求得到中文回复
- ✅ 英文请求正常透传
- ✅ 翻译质量基本可用
- ✅ 错误情况不会崩溃

## MVP开发时间估算

### 开发阶段
- **核心逻辑实现**：2-3小时
- **基础测试调试**：1-2小时
- **Docker配置**：0.5小时
- **文档和部署**：0.5小时

**总计**：4-6小时可完成MVP

### 验证阶段
- **功能测试**：1小时
- **性能测试**：0.5小时
- **问题修复**：1-2小时

## 后续迭代方向

### MVP成功后的优化路径
1. **添加流式处理**（提升用户体验）
2. **添加基础缓存**（提升性能）
3. **改进翻译质量**（术语保护等）
4. **添加配置选项**（灵活性）
5. **完善错误处理**（稳定性）

### 扩展可能性
- 支持更多语言对
- 集成到现有Claude CLI工作流
- 添加翻译质量评估
- 支持自定义翻译模型

## MVP优势总结

### 对比原方案的优势
- **开发速度**：4-6小时 vs 几周
- **复杂度**：~200行代码 vs 数千行
- **维护成本**：极低 vs 中高
- **验证速度**：立即 vs 长期

### 风险控制
- 功能简单，出错概率低
- 依赖最少，兼容性好
- 可以快速回滚或修改
- 为完整版本提供实际验证

这个MVP版本聚焦于验证翻译中间件的核心价值：让中文用户能够用中文与AI对话。通过最简单的实现方式，我们可以快速验证这个概念是否可行，以及用户体验是否符合预期。