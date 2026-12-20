'use strict';
const path = require('path');
const crypto = require('crypto');

const nodeEnv = process.env.NODE_ENV || 'development';
let jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret) {
  // Refuse to start in production without a real secret; in development use a random one
  // (sessions then end whenever the server restarts, which is fine for local work).
  if (nodeEnv === 'production') throw new Error('JWT_SECRET must be set in production');
  jwtSecret = crypto.randomBytes(32).toString('hex');
}

module.exports = {
  nodeEnv,
  port: Number(process.env.PORT) || 3000,
  dbFile: process.env.DB_FILE || path.join(__dirname, '..', 'data', 'careertrack.db'),
  jwtSecret,
  tokenTtl: process.env.TOKEN_TTL || '8h',
  logLevel: process.env.LOG_LEVEL || 'info',
  version: process.env.APP_VERSION || require('../package.json').version,
};
