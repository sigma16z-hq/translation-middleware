# 上下文感知翻译方案 (方案A)

## 项目背景
当前翻译中间件在多轮对话中存在指代消解问题，例如：
- Q1: "三国演义的作者是谁？"
- Q2: "它里面的经典人物有哪些，列出2个"

第二个问题中的"它"指代"三国演义"，但翻译成英文时变成"it"，LLM无法理解指代关系。

## 方案A：上下文感知翻译

### 核心思想
在翻译时提供对话历史作为上下文，让翻译模型能够准确理解代词指代关系。

### 技术实现

#### 1. 修改翻译服务接口
```javascript
// services/translator.js

// 原有函数签名
async function translateText(text, direction)

// 新函数签名
async function translateText(text, direction, conversationContext = [])

// 修改translateRequest函数，传递完整对话历史
async function translateRequest(requestBody)
```

#### 2. 上下文感知的Prompt设计
```javascript
// 中译英时的上下文Prompt
const contextPrompt = `基于以下对话上下文，将中文翻译成英文。特别注意代词和指代关系，应该根据前面的消息进行准确翻译。只返回翻译结果，不要解释：

对话上下文：
${previousMessages}

待翻译：${currentText}`;

// 英译中时的上下文Prompt
const contextPrompt = `基于以下对话上下文，将英文翻译成中文。注意保持指代关系的一致性。只返回翻译结果，不要解释：

对话上下文：
${previousMessages}

待翻译：${currentText}`;
```

#### 3. 上下文窗口管理
- **窗口大小**：最近3-5条消息
- **消息筛选**：只包含user和assistant角色
- **Token限制**：避免超过模型上下文限制

#### 4. 中间件层面的修改
```javascript
// middleware/translation.js
// 当前逻辑：逐条翻译消息
// 新逻辑：传递完整消息数组给翻译服务
```

### 实现计划

#### 阶段1：核心功能实现
1. **修改translator.js**
   - [ ] 更新translateText函数签名，增加context参数
   - [ ] 设计上下文感知的prompt模板
   - [ ] 实现上下文窗口管理逻辑
   - [ ] 修改translateRequest函数，传递对话历史

2. **更新translation中间件**
   - [ ] 修改中间件逻辑，支持上下文传递
   - [ ] 确保完整消息数组传递给翻译服务

3. **测试验证**
   - [ ] 单元测试：验证上下文提取逻辑
   - [ ] 集成测试：验证端到端翻译效果
   - [ ] 手工测试：使用"三国演义"示例验证



### 预期效果

#### 翻译质量提升
**改进前**：
- Q1: "三国演义的作者是谁？" → "Who is the author of Romance of the Three Kingdoms?"
- Q2: "它里面的经典人物有哪些？" → "What are the classic characters in it?" ❌

**改进后**：
- Q1: "三国演义的作者是谁？" → "Who is the author of Romance of the Three Kingdoms?"
- Q2: "它里面的经典人物有哪些？" → "What are the classic characters in Romance of the Three Kingdoms?" ✅

#### 支持的指代类型
- 显式代词：它、这个、那个、他、她
- 隐式指代：省略主语的情况
- 多实体指代：基于上下文判断指向

### 风险评估

#### 技术风险
- **低风险**：主要是prompt工程，不涉及架构大改
- **Token消耗**：增加20-30%的翻译token用量
- **延迟影响**：轻微增加翻译响应时间

#### 兼容性风险
- **向后兼容**：完全兼容现有API
- **降级方案**：上下文失败时自动降级为简单翻译

### 成功指标

#### 功能指标
- [ ] 代词指代准确率 > 90%
- [ ] 多轮对话翻译一致性 > 95%
- [ ] API响应时间增加 < 200ms

#### 质量指标
- [ ] 通过所有现有测试用例
- [ ] 新增测试覆盖率 > 80%
- [ ] 零生产事故

## 实现细节

### 关键代码修改点

#### 1. services/translator.js
```javascript
// 新增context参数处理逻辑
async function translateText(text, direction, context = []) {
  // 构建上下文感知prompt
  // 调用LLM进行翻译
}

// 修改请求翻译逻辑
async function translateRequest(requestBody) {
  // 传递完整消息历史
  // 支持上下文翻译
}
```

#### 2. middleware/translation.js
```javascript
// 确保完整消息数组传递
if (needsTranslation) {
  ctx.request.body = await translateRequest(ctx.request.body);
}
```

### 配置参数

#### 环境变量
- `CONTEXT_WINDOW_SIZE`: 上下文窗口大小 (默认: 3)

#### 运行时配置
- 上下文提取策略
- Token限制配置
- 降级策略配置

## 总结

这个方案简单有效地解决了多轮对话中的指代消解问题，通过在翻译时提供上下文信息，让LLM能够准确理解代词指代关系，显著提升翻译质量。实现成本低，风险可控，是解决当前问题的最优方案。
