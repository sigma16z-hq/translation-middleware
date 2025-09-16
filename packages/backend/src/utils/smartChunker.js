const { parseSSEData } = require('./sse');
const logger = require('./logger');

class SmartChunker {
  constructor(options = {}) {
    this.buffer = '';
    this.chunkSize = options.chunkSize || 30; // 目标chunk大小
    this.minChunkSize = options.minChunkSize || 15; // 最小chunk大小
    this.maxChunkSize = options.maxChunkSize || 50; // 最大chunk大小
    this.onChunk = options.onChunk || (() => {});

    // 单词边界和标点符号正则
    this.wordBoundaries = /\s+/;
    this.sentenceEnders = /[.!?。！？]\s*/;
    this.punctuation = /[,;:，；：]/;
  }

  addContent(content) {
    this.buffer += content;
    this.processBuffer();
  }

  processBuffer() {
    while (this.buffer.length >= this.minChunkSize) {
      const chunk = this.extractOptimalChunk();
      if (!chunk) break;

      logger.llmResponse({
        type: 'smart_chunker_output',
        chunk: chunk,
        remaining_buffer: this.buffer,
        timestamp: new Date().toISOString()
      });

      this.onChunk(chunk);
    }
  }

  extractOptimalChunk() {
    // 如果buffer太小，不处理
    if (this.buffer.length < this.minChunkSize) {
      return null;
    }

    // 如果buffer很大，强制分割
    if (this.buffer.length >= this.maxChunkSize) {
      return this.forceChunk(this.maxChunkSize);
    }

    // 寻找最佳分割点
    const idealEnd = Math.min(this.chunkSize, this.buffer.length);
    const searchEnd = Math.min(this.maxChunkSize, this.buffer.length);

    // 1. 优先在句子结束处分割
    const sentenceEnd = this.findLastMatch(this.sentenceEnders, idealEnd, searchEnd);
    if (sentenceEnd > 0) {
      return this.extractChunk(sentenceEnd);
    }

    // 2. 在标点符号处分割
    const punctuationEnd = this.findLastMatch(this.punctuation, idealEnd, searchEnd);
    if (punctuationEnd > 0) {
      return this.extractChunk(punctuationEnd);
    }

    // 3. 在单词边界处分割
    const wordEnd = this.findLastWordBoundary(idealEnd, searchEnd);
    if (wordEnd > 0) {
      return this.extractChunk(wordEnd);
    }

    // 4. 如果找不到合适的分割点且缓冲区够大，强制分割
    if (this.buffer.length >= this.chunkSize) {
      return this.forceChunk(this.chunkSize);
    }

    return null;
  }

  findLastMatch(regex, start, end) {
    const searchText = this.buffer.substring(0, end);
    const matches = [...searchText.matchAll(new RegExp(regex.source, 'g'))];

    for (let i = matches.length - 1; i >= 0; i--) {
      const matchEnd = matches[i].index + matches[i][0].length;
      if (matchEnd >= start) {
        return matchEnd;
      }
    }

    return -1;
  }

  findLastWordBoundary(start, end) {
    // 从理想位置向前寻找最后一个空格
    for (let i = Math.min(end - 1, this.buffer.length - 1); i >= start; i--) {
      if (this.wordBoundaries.test(this.buffer[i])) {
        // 跳过连续空格，找到非空格字符后的位置
        while (i > 0 && this.wordBoundaries.test(this.buffer[i - 1])) {
          i--;
        }
        return i;
      }
    }
    return -1;
  }

  forceChunk(size) {
    // 强制分割，但尽量不在字母中间
    let splitPos = size;

    // 向前查找，避免在字母中间分割
    while (splitPos > this.minChunkSize &&
           splitPos < this.buffer.length &&
           /[a-zA-Z]/.test(this.buffer[splitPos - 1]) &&
           /[a-zA-Z]/.test(this.buffer[splitPos])) {
      splitPos--;
    }

    return this.extractChunk(splitPos);
  }

  extractChunk(endIndex) {
    const chunk = this.buffer.substring(0, endIndex).trim();
    this.buffer = this.buffer.substring(endIndex);
    return chunk;
  }

  flush() {
    if (this.buffer.trim()) {
      const remaining = this.buffer.trim();
      this.buffer = '';

      logger.llmResponse({
        type: 'smart_chunker_flush',
        chunk: remaining,
        timestamp: new Date().toISOString()
      });

      this.onChunk(remaining);
    }
  }

  getStatus() {
    return {
      bufferLength: this.buffer.length,
      bufferContent: this.buffer.substring(0, 50) + (this.buffer.length > 50 ? '...' : '')
    };
  }
}

// SSE流智能重分段器
class SSESmartRechunker {
  constructor(ctx, originalData = {}) {
    this.ctx = ctx;
    this.originalData = originalData; // 保存原始SSE数据的id, created等信息
    this.chunker = new SmartChunker({
      onChunk: (chunk) => this.outputChunk(chunk)
    });
  }

  processSSEChunk(chunk) {
    const sseData = parseSSEData(chunk);

    // 保存原始数据信息
    if (sseData?.id) this.originalData.id = sseData.id;
    if (sseData?.created) this.originalData.created = sseData.created;
    if (sseData?.model) this.originalData.model = sseData.model;

    // 处理内容
    if (sseData?.choices?.[0]?.delta?.content) {
      this.chunker.addContent(sseData.choices[0].delta.content);
    } else if (sseData?.choices?.[0]?.finish_reason) {
      // 流结束，flush剩余内容
      this.chunker.flush();
      // 发送结束标记
      this.ctx.res.write(chunk);
    } else {
      // 其他SSE数据直接转发
      this.ctx.res.write(chunk);
    }
  }

  outputChunk(content) {
    const sseData = {
      id: this.originalData.id || `rechunked-${Date.now()}`,
      created: this.originalData.created || Math.floor(Date.now() / 1000),
      model: this.originalData.model || 'unknown',
      object: 'chat.completion.chunk',
      choices: [{
        index: 0,
        delta: { content },
        finish_reason: null
      }]
    };

    this.ctx.res.write(`data: ${JSON.stringify(sseData)}\n\n`);
  }
}

module.exports = { SmartChunker, SSESmartRechunker };