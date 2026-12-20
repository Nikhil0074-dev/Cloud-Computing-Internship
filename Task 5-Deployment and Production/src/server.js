'use strict';
const config = require('./config');
const { createLogger } = require('./logger');
const { createApp } = require('./app');

const logger = createLogger(config.logLevel);

// Fail fast with a clear, structured log line if the environment is misconfigured
// (for example an unusable DATA_DIR). The orchestrator then sees a failed release immediately.
let app;
try {
  app = createApp({ logger });
} catch (err) {
  logger.error('startup failed', { error: err.message, dataDir: config.dataDir });
  process.exit(1);
}

const server = app.listen(config.port, () => {
  logger.info('server started', {
    port: config.port,
    environment: config.appEnv,
    version: config.version,
    node: process.version,
  });
});

// Graceful shutdown: finish in-flight requests when Docker/systemd sends SIGTERM,
// so a deployment or rollback never cuts a user's request in half.
function shutdown(signal) {
  logger.info('shutdown requested', { signal });
  server.close(() => {
    logger.info('server closed cleanly');
    process.exit(0);
  });
  setTimeout(() => {
    logger.error('forced shutdown after timeout');
    process.exit(1);
  }, 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => logger.error('unhandled rejection', { reason: String(reason) }));
process.on('uncaughtException', (err) => {
  logger.error('uncaught exception', { error: err.message, stack: err.stack });
  process.exit(1);
});
