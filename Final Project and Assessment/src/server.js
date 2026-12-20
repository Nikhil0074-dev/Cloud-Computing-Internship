'use strict';
const config = require('./config');
const { createLogger } = require('./logger');
const { createApp } = require('./app');

const logger = createLogger(config.logLevel);
let app;
try {
  app = createApp({ logger });
} catch (err) {
  logger.error('startup failed', { error: err.message });
  process.exit(1);
}

const server = app.listen(config.port, () => {
  logger.info('server started', { port: config.port, environment: config.nodeEnv, version: config.version });
});

function shutdown(signal) {
  logger.info('shutdown requested', { signal });
  server.close(() => {
    app.locals.db.close();
    logger.info('server closed cleanly');
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (r) => logger.error('unhandled rejection', { reason: String(r) }));
