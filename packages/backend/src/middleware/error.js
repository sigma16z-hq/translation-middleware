module.exports = () => {
  return async (ctx, next) => {
    try {
      await next();
    } catch (error) {
      console.error('Error:', error);
      
      // Handle streaming errors specially
      if (ctx.respond === false) {
        // Already in streaming mode, write SSE error
        try {
          ctx.res.write(`data: ${JSON.stringify({ 
            error: {
              message: error.message,
              type: 'server_error'
            }
          })}\n\n`);
          ctx.res.write('data: [DONE]\n\n');
          ctx.res.end();
        } catch (streamError) {
          console.error('Stream error handling failed:', streamError);
        }
        return;
      }

      // Regular error response
      ctx.status = error.status || 500;
      ctx.body = {
        error: {
          message: error.message || 'Internal Server Error',
          type: 'server_error',
          code: error.code || 'internal_error'
        }
      };
    }
  };
};