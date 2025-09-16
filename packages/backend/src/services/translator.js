const axios = require('axios');
const logger = require('../utils/logger');

// 上下文窗口大小，可通过环境变量配置
const CONTEXT_WINDOW_SIZE = parseInt(process.env.CONTEXT_WINDOW_SIZE || '3');

async function translateRequest(requestBody) {
  try {
    const { messages } = requestBody;


    // Find user messages to translate，同时传递上下文
    const translatedMessages = await Promise.all(
      messages.map(async (message, index) => {
        if (message.role === 'user' && message.content) {
          // 使用当前消息之前的所有消息作为上下文
          const contextMessages = messages.slice(0, index);

          console.log(`[CONTEXT-DEBUG] Translating message ${index} with context:`,
            contextMessages.map(m => `${m.role}: ${m.content?.substring(0, 50)}...`));

          const translatedContent = await translateText(
            message.content,
            'zh-en',
            contextMessages
          );

          return { ...message, content: translatedContent };
        }
        return message;
      })
    );

    return { ...requestBody, messages: translatedMessages };
  } catch (error) {
    console.error('Request translation failed:', error.message);
    throw new Error(`Request translation failed: ${error.message}`);
  }
}

async function translateText(text, direction, conversationContext = []) {
  try {
    const prompt = buildContextAwarePrompt(text, direction, conversationContext);

    console.log(`[TRANSLATOR-DEBUG] Starting translation request for: ${text.substring(0, 50)}...`);
    console.log(`[TRANSLATOR-DEBUG] Direction: ${direction}, Model: ${process.env.TRANSLATION_MODEL || 'gpt-4o-mini'}`);
    // Log translation request
    logger.llmRequest({
      type: 'translation_request',
      direction: direction,
      model: process.env.TRANSLATION_MODEL || 'gpt-4o-mini',
      original_text: text.substring(0, 200) + '...',
      timestamp: new Date().toISOString()
    });

    console.log(`[TRANSLATOR-DEBUG] Sending axios request to ${process.env.LITELLM_URL}/v1/chat/completions`);

    const response = await axios.post(`${process.env.LITELLM_URL}/v1/chat/completions`, {
      model: process.env.TRANSLATION_MODEL || 'gpt-4o-mini',
      messages: [{
        role: 'user',
        content: prompt
      }],
      max_tokens: 4000,
      temperature: 0.1
    }, {
      timeout: 60000, // 🎯 优化：调整为60秒超时
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.LITELLM_MASTER_KEY || 'sk-litellm123'}`
      }
    });

    console.log(`[TRANSLATOR-DEBUG] Axios response received, status: ${response.status}`);

    // Log translation response
    logger.llmResponse({
      type: 'translation_response',
      direction: direction,
      response_data: response.data,
      timestamp: new Date().toISOString()
    });

    const translated = response.data.choices[0].message.content.trim();
    console.log(`Translation ${direction}: ${text.substring(0, 50)}... → ${translated.substring(0, 50)}...`);
    logger.translation(direction, text, translated);
    
    return translated;
  } catch (error) {
    console.error(`[TRANSLATION-ERROR] ${direction}:`, error.message);
    console.error(`[TRANSLATION-ERROR] Error details:`, {
      code: error.code,
      status: error.response?.status,
      statusText: error.response?.statusText,
      data: error.response?.data,
      timeout: error.code === 'ECONNABORTED' ? 'YES' : 'NO'
    });
    console.error(`[TRANSLATION-ERROR] Request details:`, {
      url: `${process.env.LITELLM_URL}/v1/chat/completions`,
      model: process.env.TRANSLATION_MODEL || 'gpt-4o-mini',
      textLength: text.length
    });

    // Fallback: return original text if translation fails
    console.log(`[TRANSLATION-FALLBACK] Returning original text for: ${text.substring(0, 50)}...`);
    return text;
  }
}

// 提取对话上下文窗口
function extractConversationContext(messages) {
  if (!messages || !Array.isArray(messages) || messages.length === 0) {
    return [];
  }

  // 只保留user和assistant角色的消息
  const relevantMessages = messages.filter(msg =>
    msg.role === 'user' || msg.role === 'assistant'
  );

  // 取最近的N条消息作为上下文
  const contextMessages = relevantMessages.slice(-CONTEXT_WINDOW_SIZE);

  return contextMessages;
}

// 格式化上下文消息为可读格式
function formatContextMessages(contextMessages) {
  if (!contextMessages || contextMessages.length === 0) {
    return '';
  }

  return contextMessages
    .map(msg => {
      const role = msg.role === 'user' ? '用户' : '助手';
      return `${role}: ${msg.content}`;
    })
    .join('\n');
}

// 构建上下文感知的翻译prompt
function buildContextAwarePrompt(text, direction, conversationContext) {
  const contextMessages = extractConversationContext(conversationContext);
  const formattedContext = formatContextMessages(contextMessages);

  // Context debugging removed for production

  const isZhToEn = direction === 'zh-en';

  if (formattedContext) {
    // 有上下文的prompt
    if (isZhToEn) {
      return `基于以下对话上下文，将中文翻译成英文。

对话上下文：
${formattedContext}

翻译指导：
- 特别注意代词（如"它"、"他"、"她"等）的指代关系
- 代词应该根据上下文替换为具体的指代对象
- 例如：如果上文提到"红楼梦"，"它"应该翻译为"Dream of the Red Chamber"或"the novel"
- 保持翻译的准确性和上下文连贯性

待翻译：${text}

翻译结果：`;
    } else {
      return `基于以下对话上下文，将英文翻译成中文。注意保持指代关系的一致性。只返回翻译结果，不要解释：

对话上下文：
${formattedContext}

待翻译：${text}`;
    }
  } else {
    // 无上下文时回退到简单prompt
    return isZhToEn
      ? `Translate the following Chinese text to English. Only return the translation, no explanations:\n\n${text}`
      : `Translate the following English text to Chinese. Only return the translation, no explanations:\n\n${text}`;
  }
}

module.exports = {
  translateRequest,
  translateText,
  extractConversationContext,
  buildContextAwarePrompt
};