const Koa = require('koa');
const Router = require('@koa/router');
const bodyParser = require('koa-bodyparser');
const cors = require('@koa/cors');
const serve = require('koa-static');
const path = require('path');
require('dotenv').config();

const translationMiddleware = require('./middleware/translation');
const streamingMiddleware = require('./middleware/streaming');
const errorMiddleware = require('./middleware/error');

const app = new Koa();
const router = new Router();

// Global middleware first
app.use(errorMiddleware());
app.use(cors());
app.use(bodyParser());

// Health check endpoint
router.get('/health', (ctx) => {
  console.log('Health check endpoint called');
  ctx.body = { 
    status: 'healthy',
    timestamp: new Date().toISOString(),
    service: 'translation-middleware'
  };
});

// Main chat completions route with full middleware stack
router.post('/v1/chat/completions', 
  translationMiddleware(), 
  async (ctx) => {
    console.log('Chat completions endpoint called');
    // Apply streaming middleware only for this route
    const streamingHandler = streamingMiddleware();
    await streamingHandler(ctx);
  }
);

// Register router routes
app.use(router.routes());
app.use(router.allowedMethods());

// Static file serving for frontend (after routes to avoid conflicts)
const frontendPath = path.join(__dirname, '../../frontend');
app.use(serve(frontendPath));

console.log('Registered routes:');
router.stack.forEach((route, index) => {
  console.log(`${index + 1}. ${route.methods.join(', ')} ${route.path}`);
});

const PORT = process.env.PORT || 9000;

// Add error handling for the server
const server = app.listen(PORT, () => {
  console.log(`Translation middleware running on port ${PORT}`);
  console.log(`Connected to LiteLLM at ${process.env.LITELLM_URL}`);
});

// Handle server errors
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use`);
    process.exit(1);
  } else {
    console.error('Server error:', err);
  }
});

// Handle uncaught exceptions
process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  process.exit(1);
});