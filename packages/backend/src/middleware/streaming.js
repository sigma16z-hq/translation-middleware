const { createProxyStream, proxyStreamDirect } = require('../services/proxy');
const { setupSSE, writeSSE, endSSE, parseSSEData } = require('../utils/sse');
const { SegmentTranslationQueue } = require('../utils/segmentTranslator');
const logger = require('../utils/logger');

module.exports = () => {
  return async (ctx) => {
    const { needsTranslation } = ctx.state;
    
    try {
      // Set up SSE headers
      setupSSE(ctx);
      
      if (!needsTranslation) {
        // English request - direct proxy
        console.log('Direct proxy mode for English content');
        return await proxyStreamDirect(ctx);
      }
      
      // Chinese request - needs translation processing
      console.log('Translation mode for Chinese content');
      await processStreamWithTranslation(ctx);
      
    } catch (error) {
      console.error('Streaming middleware error:', error);
      writeSSE(ctx, { 
        error: {
          message: error.message,
          type: 'streaming_error'
        }
      });
      endSSE(ctx);
    }
  };
};

async function processStreamWithTranslation(ctx) {
  const { messages } = ctx.request.body; // 🎯 获取完整对话历史
  const litellmStream = await createProxyStream(ctx.request.body);
  let hasFinished = false;
  let streamId = null;
  let streamCreated = null;

  console.log(`[CONTEXT-DEBUG] processStreamWithTranslation: Found ${messages?.length || 0} messages for context`);

  // 创建分段翻译队列 - 🎯 关键修复：传递上下文
  const translator = new SegmentTranslationQueue({
    conversationContext: messages || [], // 传递完整对话历史
    direction: 'en-zh', // 流式响应阶段是英译中
    onSegmentComplete: async (segment) => {
      // 立即流式输出翻译结果
      await streamTranslatedSegment(ctx, segment, streamId, streamCreated);
    },
    onError: async (segment) => {
      // 翻译失败时输出原文
      await streamOriginalSegment(ctx, segment, streamId, streamCreated);
    }
  });

  litellmStream.on('data', async (chunk) => {
    try {
      // Log raw LLM response chunk
      logger.llmResponse({
        type: 'translation_mode_chunk',
        raw_data: chunk.toString(),
        timestamp: new Date().toISOString()
      });

      const sseData = parseSSEData(chunk);

      // 保存原始流的ID和时间戳
      if (sseData?.id && sseData?.created) {
        streamId = sseData.id;
        streamCreated = sseData.created;
      }

      if (sseData?.choices?.[0]?.delta?.content) {
        const content = sseData.choices[0].delta.content;

        // 边收集边分段
        translator.addContent(content);

        logger.llmResponse({
          type: 'llm_content_added_to_queue',
          content: content,
          queue_status: translator.getStatus(),
          timestamp: new Date().toISOString()
        });

      } else if (sseData?.choices?.[0]?.finish_reason && !hasFinished) {
        // LLM流结束，强制处理剩余内容
        hasFinished = true;

        logger.llmResponse({
          type: 'llm_stream_finished_processing_remaining',
          queue_status: translator.getStatus(),
          timestamp: new Date().toISOString()
        });

        // 强制翻译剩余内容
        translator.forceProcessRemaining();

        // 等待所有翻译完成
        await waitForQueueComplete(translator);

        // 发送完成标记
        writeSSE(ctx, sseData);
        endSSE(ctx);

      } else if (sseData) {
        // Pass through other SSE data (like id, created, model, etc.)
        writeSSE(ctx, sseData);
      }

    } catch (error) {
      console.error('Stream chunk processing error:', error);
      logger.error(`Stream chunk processing error: ${error.message}`);
    }
  });

  litellmStream.on('error', (error) => {
    console.error('[CONNECTION] LiteLLM stream error:', error);
    writeSSE(ctx, {
      error: {
        message: error.message,
        type: 'proxy_error'
      }
    });
    endSSE(ctx);
  });

  litellmStream.on('end', () => {
    console.log('[CONNECTION] LiteLLM stream ended');
    if (!hasFinished) {
      hasFinished = true;
      translator.forceProcessRemaining();
      waitForQueueComplete(translator).then(() => {
        endSSE(ctx);
      });
    }
  });

  // 监听客户端连接断开
  ctx.req.on('close', () => {
    console.log('[CONNECTION] Client disconnected');
    hasFinished = true;
  });

  ctx.req.on('error', (error) => {
    console.error('[CONNECTION] Client connection error:', error);
    hasFinished = true;
  });
}

// 流式输出翻译结果段落
async function streamTranslatedSegment(ctx, segment, streamId, streamCreated) {
  try {
    logger.llmResponse({
      type: 'streaming_translated_segment',
      segment_id: segment.id,
      content: segment.translatedContent,
      timestamp: new Date().toISOString()
    });

    // 将翻译结果分块流式返回
    const chunkSize = 20; // 每次发送20个字符
    const content = segment.translatedContent;

    for (let i = 0; i < content.length; i += chunkSize) {
      const chunk = content.slice(i, i + chunkSize);

      const translatedSSE = {
        id: streamId || `translated-${Date.now()}`,
        created: streamCreated || Math.floor(Date.now() / 1000),
        model: 'deepseek-chat',
        object: 'chat.completion.chunk',
        choices: [{
          index: 0,
          delta: { content: chunk },
          finish_reason: null
        }]
      };

      writeSSE(ctx, translatedSSE);

      // 控制流式速度，给前端渲染时间
      await new Promise(resolve => setTimeout(resolve, 30)); // 30ms间隔
    }

  } catch (error) {
    console.error('Stream translated segment error:', error);
    logger.error(`Stream translated segment error: ${error.message}`);
  }
}

// 流式输出原始内容段落（翻译失败时的降级策略）
async function streamOriginalSegment(ctx, segment, streamId, streamCreated) {
  try {
    logger.llmResponse({
      type: 'streaming_original_segment_fallback',
      segment_id: segment.id,
      content: segment.content,
      error: segment.error,
      timestamp: new Date().toISOString()
    });

    // 将原始内容分块流式返回
    const chunkSize = 20;
    const content = segment.content;

    for (let i = 0; i < content.length; i += chunkSize) {
      const chunk = content.slice(i, i + chunkSize);

      const originalSSE = {
        id: streamId || `original-${Date.now()}`,
        created: streamCreated || Math.floor(Date.now() / 1000),
        model: 'deepseek-chat',
        object: 'chat.completion.chunk',
        choices: [{
          index: 0,
          delta: { content: chunk },
          finish_reason: null
        }]
      };

      writeSSE(ctx, originalSSE);
      await new Promise(resolve => setTimeout(resolve, 30));
    }

  } catch (error) {
    console.error('Stream original segment error:', error);
    logger.error(`Stream original segment error: ${error.message}`);
  }
}

// 等待翻译队列完成
async function waitForQueueComplete(translator) {
  return new Promise((resolve) => {
    const checkComplete = () => {
      if (!translator.hasActiveTasks()) {
        logger.info('Translation queue completed');
        resolve();
      } else {
        setTimeout(checkComplete, 100); // 每100ms检查一次
      }
    };
    checkComplete();
  });
}