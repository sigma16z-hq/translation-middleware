const { detectChinese } = require('../services/detector');
const { translateRequest } = require('../services/translator');

module.exports = () => {
  return async (ctx, next) => {
    try {
      const { messages } = ctx.request.body;
      
      if (!messages) {
        ctx.throw(400, 'Missing messages in request body');
      }
      
      // Detect if translation is needed
      const needsTranslation = detectChinese(messages);
      
      if (needsTranslation) {
        console.log('Chinese content detected, translating request...');
        console.log(`[MIDDLEWARE] Processing ${messages.length} messages with context-aware translation`);

        // Translate request content with context awareness
        ctx.request.body = await translateRequest(ctx.request.body);
        ctx.state.needsTranslation = true;

        console.log('[MIDDLEWARE] Context-aware translation completed');
      } else {
        console.log('English content detected, no translation needed');
        ctx.state.needsTranslation = false;
      }
      
      await next();
    } catch (error) {
      console.error('Translation middleware error:', error.message);
      ctx.throw(500, `Translation error: ${error.message}`);
    }
  };
};