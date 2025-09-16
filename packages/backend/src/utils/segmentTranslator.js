const { translateText } = require('../services/translator');
const logger = require('./logger');

class SegmentTranslationQueue {
  constructor(options = {}) {
    this.SEGMENT_LENGTH = options.segmentLength || 200;
    this.MAX_SEGMENT_LENGTH = options.maxSegmentLength || 400;
    this.sentenceEnders = /[.!?。！？]\s*/g;

    this.buffer = '';
    this.queue = [];
    this.isProcessing = false;
    this.segmentIdCounter = 1;
    this.onSegmentComplete = options.onSegmentComplete || (() => {});
    this.onError = options.onError || (() => {});

    // 🎯 关键修复：添加上下文支持
    this.conversationContext = options.conversationContext || [];
    this.translationDirection = options.direction || 'en-zh';

    console.log(`[CONTEXT-DEBUG] SegmentTranslationQueue initialized with context:`,
      this.conversationContext.map(m => `${m.role}: ${m.content?.substring(0, 30)}...`));
  }

  addContent(content) {
    this.buffer += content;
    this.trySegmentation();
  }

  trySegmentation() {
    const bufferLength = this.buffer.length;

    if (bufferLength >= this.SEGMENT_LENGTH) {
      const hasEndMarker = this.findLastSentenceEnd();

      if (hasEndMarker >= 0) {
        this.createSegment(hasEndMarker + 1);
      } else if (bufferLength >= this.MAX_SEGMENT_LENGTH) {
        this.createSegment(this.MAX_SEGMENT_LENGTH);
      }
    }
  }

  findLastSentenceEnd() {
    const matches = [...this.buffer.matchAll(this.sentenceEnders)];
    if (matches.length === 0) return -1;

    const lastMatch = matches[matches.length - 1];
    return lastMatch.index + lastMatch[0].length - 1;
  }

  createSegment(endIndex) {
    const content = this.buffer.slice(0, endIndex).trim();
    if (content) {
      const segment = {
        id: this.segmentIdCounter++,
        content,
        status: 'pending'
      };

      this.queue.push(segment);
      this.buffer = this.buffer.slice(endIndex);

      logger.info(`Created segment ${segment.id}: "${content.slice(0, 50)}..." (${content.length} chars)`);

      if (!this.isProcessing) {
        this.processQueue();
      }
    }
  }

  forceProcessRemaining() {
    if (this.buffer.trim()) {
      const segment = {
        id: this.segmentIdCounter++,
        content: this.buffer.trim(),
        status: 'pending'
      };

      this.queue.push(segment);
      this.buffer = '';

      logger.info(`Forced segment ${segment.id}: "${segment.content.slice(0, 50)}..." (${segment.content.length} chars)`);

      if (!this.isProcessing) {
        this.processQueue();
      }
    }
  }

  async processQueue() {
    if (this.isProcessing) return;
    this.isProcessing = true;

    while (this.queue.length > 0) {
      const segment = this.queue.find(s => s.status === 'pending');
      if (!segment) break;

      segment.status = 'translating';

      try {
        logger.info(`Translating segment ${segment.id}...`);

        const startTime = Date.now();
        // 🎯 关键修复：传递上下文到翻译函数
        console.log(`[CONTEXT-DEBUG] Translating segment ${segment.id} with context of ${this.conversationContext.length} messages`);
        const translatedContent = await translateText(
          segment.content,
          this.translationDirection,
          this.conversationContext
        );
        const duration = Date.now() - startTime;

        segment.status = 'completed';
        segment.translatedContent = translatedContent;
        segment.translationTime = duration;

        logger.info(`Segment ${segment.id} translated in ${duration}ms`);

        await this.onSegmentComplete(segment);

        this.queue = this.queue.filter(s => s.id !== segment.id);

      } catch (error) {
        segment.status = 'failed';
        segment.error = error.message;

        logger.error(`Segment ${segment.id} translation failed: ${error.message}`);

        await this.onError(segment, error);

        this.queue = this.queue.filter(s => s.id !== segment.id);
      }
    }

    this.isProcessing = false;
  }

  getStatus() {
    return {
      bufferLength: this.buffer.length,
      queueLength: this.queue.length,
      pendingSegments: this.queue.filter(s => s.status === 'pending').length,
      translatingSegments: this.queue.filter(s => s.status === 'translating').length,
      isProcessing: this.isProcessing
    };
  }

  hasActiveTasks() {
    return this.buffer.length > 0 || this.queue.length > 0;
  }
}

module.exports = { SegmentTranslationQueue };