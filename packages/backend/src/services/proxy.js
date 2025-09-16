const axios = require('axios');
const logger = require('../utils/logger');
const { SSESmartRechunker } = require('../utils/smartChunker');

async function createProxyStream(requestBody) {
  try {
    // Log outgoing request to LLM
    logger.llmRequest({
      type: 'outgoing_request',
      url: `${process.env.LITELLM_URL}/v1/chat/completions`,
      model: requestBody.model,
      messages: requestBody.messages,
      stream: true,
      timestamp: new Date().toISOString()
    });

    const response = await axios({
      method: 'POST',
      url: `${process.env.LITELLM_URL}/v1/chat/completions`,
      data: { ...requestBody, stream: true },
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'text/event-stream',
        'Authorization': `Bearer ${process.env.LITELLM_MASTER_KEY || 'sk-litellm123'}`
      },
      responseType: 'stream',
      timeout: 30000
    });
    
    console.log(`Proxy stream created for model: ${requestBody.model}`);
    logger.info(`Proxy stream created for model: ${requestBody.model}`);
    return response.data;
  } catch (error) {
    console.error('Proxy stream creation failed:', error.message);
    throw new Error(`Failed to create proxy stream: ${error.message}`);
  }
}

async function proxyStreamDirect(ctx) {
  try {
    const litellmStream = await createProxyStream(ctx.request.body);

    // 创建智能重分段器
    const rechunker = new SSESmartRechunker(ctx);

    litellmStream.on('data', (chunk) => {
      // Log raw LLM response data to file
      logger.llmResponse({
        type: 'streaming_chunk_before_rechunk',
        data: chunk.toString(),
        timestamp: new Date().toISOString()
      });

      // 使用智能重分段器处理chunk
      rechunker.processSSEChunk(chunk);
    });

    litellmStream.on('end', () => {
      console.log('[PROXY-DIRECT] Stream ended');
      ctx.res.end();
    });

    litellmStream.on('error', (error) => {
      console.error('Direct proxy stream error:', error);
      ctx.res.write(`data: ${JSON.stringify({ error: error.message })}\n\n`);
      ctx.res.write('data: [DONE]\n\n');
      ctx.res.end();
    });
  } catch (error) {
    console.error('Direct proxy error:', error);
    ctx.res.write(`data: ${JSON.stringify({ error: error.message })}\n\n`);
    ctx.res.write('data: [DONE]\n\n');
    ctx.res.end();
  }
}

module.exports = { 
  createProxyStream, 
  proxyStreamDirect 
};