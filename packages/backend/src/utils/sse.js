const crypto = require('crypto');

// SSE去重管理器
class SSEDeduplicator {
  constructor() {
    this.sentContent = new Map(); // content hash -> timestamp
    this.maxCacheSize = 10000;
    this.timeWindow = 2000; // 降低至2秒去重窗口
  }

  generateContentHash(data) {
    if (data?.choices?.[0]?.delta?.content) {
      return crypto.createHash('sha256')
        .update(data.choices[0].delta.content)
        .digest('hex');
    }
    return null;
  }

  isDuplicateContent(data) {
    const contentHash = this.generateContentHash(data);
    if (!contentHash) return false;

    const content = data?.choices?.[0]?.delta?.content;
    // 只对短内容进行去重，长内容可能是正常的重复模式
    if (content && content.length > 5) return false;

    const now = Date.now();

    // 清理过期内容
    this.cleanup(now);

    // 检查重复
    if (this.sentContent.has(contentHash)) {
      const timestamp = this.sentContent.get(contentHash);
      if (now - timestamp < this.timeWindow) {
        console.log('SSE duplicate content detected, skipping');
        return true;
      }
    }

    // 记录内容
    this.sentContent.set(contentHash, now);

    // 控制缓存大小
    if (this.sentContent.size > this.maxCacheSize) {
      const entries = Array.from(this.sentContent.entries())
        .sort((a, b) => a[1] - b[1]);
      const deleteCount = Math.floor(entries.length * 0.2);
      for (let i = 0; i < deleteCount; i++) {
        this.sentContent.delete(entries[i][0]);
      }
    }

    return false;
  }

  cleanup(currentTime) {
    for (let [hash, timestamp] of this.sentContent.entries()) {
      if (currentTime - timestamp > this.timeWindow) {
        this.sentContent.delete(hash);
      }
    }
  }
}

// 全局去重实例
const sseDeduplicator = new SSEDeduplicator();

function setupSSE(ctx) {
  // Configure request socket for streaming
  ctx.request.socket.setTimeout(0);
  ctx.req.socket.setNoDelay(true);
  ctx.req.socket.setKeepAlive(true);

  // Set SSE response headers
  ctx.status = 200;
  ctx.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*'
  });

  // Bypass Koa's response processing
  ctx.respond = false;

  // 为context添加去重器引用
  ctx.sseDeduplicator = sseDeduplicator;
}

function writeSSE(ctx, data) {
  // 重新启用优化后的去重检查
  if (ctx.sseDeduplicator && ctx.sseDeduplicator.isDuplicateContent(data)) {
    return; // 跳过重复内容
  }

  const sseData = `data: ${JSON.stringify(data)}\n\n`;

  // 记录SSE写入到日志文件
  const logger = require('./logger');
  logger.llmResponse({
    type: 'sse_write_to_client',
    full_data: sseData,
    content: data?.choices?.[0]?.delta?.content || 'no_content',
    timestamp: new Date().toISOString()
  });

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

module.exports = { 
  setupSSE, 
  writeSSE, 
  endSSE, 
  parseSSEData 
};