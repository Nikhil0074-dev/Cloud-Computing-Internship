'use strict';
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const config = require('./config');
const { openDb } = require('./db');
const { createRepo } = require('./repo');
const { createLogger } = require('./logger');
const { authRoutes } = require('./routes/auth');
const { applicationRoutes } = require('./routes/applications');

function createApp(opts = {}) {
  const cfg = { ...config, ...opts };
  const logger = opts.logger || createLogger(cfg.logLevel);
  const db = opts.db || openDb(cfg.dbFile);
  const repo = createRepo(db);
  const today = opts.today || (() => new Date().toISOString().slice(0, 10));
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"], objectSrc: ["'none'"], frameAncestors: ["'none'"], formAction: ["'self'"],
      },
    },
  }));
  app.use(compression());
  app.use(express.json({ limit: '20kb' }));

  // Request id + one structured log line per request
  app.use((req, res, next) => {
    const requestId = req.get('x-request-id') || crypto.randomUUID();
    res.set('X-Request-Id', requestId);
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      if (req.path === '/health') return;
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
      logger[level]('request', { requestId, method: req.method, path: req.path, status: res.statusCode, durationMs: Number(ms.toFixed(1)), userId: req.user?.id });
    });
    next();
  });

  app.get('/health', (req, res) => res.json({ status: 'ok' }));
  app.get('/ready', (req, res) => {
    try { db.prepare('SELECT 1').get(); res.json({ status: 'ready' }); } catch { res.status(503).json({ status: 'not_ready' }); }
  });
  app.get('/version', (req, res) => res.json({ name: 'careertrack', version: cfg.version, environment: cfg.nodeEnv }));

  const limits = { standardHeaders: true, legacyHeaders: false };
  const authLimiter = rateLimit({ ...limits, windowMs: 15 * 60 * 1000, limit: opts.authLimit || 30, message: { error: 'too many attempts, try again later' } });
  const apiLimiter = rateLimit({ ...limits, windowMs: 60 * 1000, limit: opts.apiLimit || 300, message: { error: 'too many requests' } });

  app.use('/api/auth', authRoutes({ repo, secret: cfg.jwtSecret, ttl: cfg.tokenTtl, limiter: authLimiter }));
  app.use('/api', apiLimiter, applicationRoutes({ repo, secret: cfg.jwtSecret, today }));
  app.use('/api', (req, res) => res.status(404).json({ error: 'not found' }));

  app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: '1h' }));
  app.use((req, res) => res.status(404).json({ error: 'not found' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'invalid JSON body' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'request body too large' });
    logger.error('unhandled error', { error: err.message, stack: err.stack });
    return res.status(500).json({ error: 'internal server error' });
  });

  app.locals.db = db;
  return app;
}

module.exports = { createApp };
