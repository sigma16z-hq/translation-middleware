# 聊天界面实现计划 (Chat UI Implementation Plan)

## 项目需求
- 输入框输入文字
- 调用 `/v1/chat/completions` API (端口9001)
- 显示流式响应内容
- 渲染 markdown 格式内容
- 使用 deepseek-chat 模型

## 技术方案

### 前端架构
- 纯 HTML + CSS + JavaScript
- 集成 markdown 解析库 (marked.js)
- 简洁的聊天界面，专注功能

### API 配置
- 端点: `POST /v1/chat/completions`
- 模型: `deepseek-chat`
- 流式响应: SSE 格式

## 实现步骤

### 1. 创建前端目录结构
```
packages/frontend/
├── index.html
├── styles.css
└── script.js
```

### 2. API 请求格式
```json
{
  "model": "deepseek-chat",
  "messages": [
    {"role": "user", "content": "用户输入"}
  ],
  "stream": true
}
```

### 3. 核心功能
- 消息发送
- SSE 流式响应处理
- Markdown 内容渲染
- 简单的错误处理

### 4. 静态文件服务
修改 `app.js` 添加静态文件服务中间件

## 技术细节
- 使用 `fetch()` + `ReadableStream` 处理流式响应
- 集成 `marked.js` 渲染 markdown
- 解析 SSE 格式: `data: {JSON}\n\n`
- 提取 `choices[0].delta.content`

## 验收标准
- [ ] 输入框发送消息
- [ ] 调用后端 deepseek-chat API
- [ ] 流式响应实时显示
- [ ] Markdown 内容正确渲染
- [ ] 支持中文翻译处理