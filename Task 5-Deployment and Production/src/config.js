'use strict';
const path = require('path');

// All configuration comes from environment variables (12-factor style),
// so the same build can run in development, staging and production.
module.exports = {
  nodeEnv: process.env.NODE_ENV || 'development',
  appEnv: process.env.APP_ENV || 'development', // development | staging | production
  port: Number(process.env.PORT) || 3000,
  dataDir: process.env.DATA_DIR || path.join(__dirname, '..', 'data'),
  logLevel: process.env.LOG_LEVEL || 'info', // debug | info | warn | error
  version: process.env.APP_VERSION || require('../package.json').version,
  rateLimitMax: Number(process.env.RATE_LIMIT_MAX) || 100, // requests per minute per IP on /api
};
