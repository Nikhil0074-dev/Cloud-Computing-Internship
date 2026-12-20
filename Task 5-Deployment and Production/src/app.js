'use strict';
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const { Store } = require('./store');
const { Metrics } = require('./metrics');
const { createLogger } = require('./logger');
const config = require('./config');

function validTitle(t) {
  return typeof t === 'string' && t.trim().length >= 1 && t.trim().length <= 120;
}

function createApp(opts = {}) {
  const cfg = { ...config, ...opts };
  const logger = opts.logger || createLogger(cfg.logLevel);
  const store = new Store(cfg.dataDir);
  const metrics = new Metrics();
  const startedAt = new Date().toISOString();
  const app = express();

  // ---- Security hardening ------------------------------------------------
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // app runs behind nginx / a platform load balancer
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          imgSrc: ["'self'", 'data:'],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
    })
  );
  app.use(compression());
  app.use(express.json({ limit: '10kb' }));

  // ---- Request id, structured access log and metrics ---------------------
  app.use((req, res, next) => {
    const requestId = req.get('x-request-id') || crypto.randomUUID();
    res.set('X-Request-Id', requestId);
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      const route = req.route ? (req.baseUrl || '') + req.route.path : 'other';
      metrics.observe(req.method, route, res.statusCode, ms);
      if (req.path === '/health') return; // keep health-check noise out of the logs
      const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
      logger[level]('request', {
        requestId,
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        durationMs: Number(ms.toFixed(1)),
        ip: req.ip,
      });
    });
    next();
  });

  // ---- Operational endpoints ---------------------------------------------
  app.get('/health', (req, res) => res.json({ status: 'ok', uptimeSeconds: Math.round(process.uptime()) }));

  app.get('/ready', (req, res) => {
    try {
      store.check();
      res.json({ status: 'ready' });
    } catch (err) {
      logger.error('readiness check failed', { error: err.message });
      res.status(503).json({ status: 'not_ready' });
    }
  });

  app.get('/version', (req, res) =>
    res.json({
      name: 'taskflow-api',
      version: cfg.version,
      environment: cfg.appEnv,
      node: process.version,
      startedAt,
    })
  );

  app.get('/metrics', (req, res) => {
    res.type('text/plain').send(metrics.render({ version: cfg.version, environment: cfg.appEnv }));
  });

  // ---- Task API ----------------------------------------------------------
  const api = express.Router();
  api.use(rateLimit({ windowMs: 60 * 1000, limit: cfg.rateLimitMax, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Too many requests, please slow down.' } }));

  api.get('/tasks', (req, res) => res.json(store.list()));

  api.post('/tasks', (req, res) => {
    if (!validTitle(req.body && req.body.title)) {
      return res.status(400).json({ error: 'title must be a string of 1-120 characters' });
    }
    res.status(201).json(store.create(req.body.title.trim()));
  });

  api.put('/tasks/:id', (req, res) => {
    const body = req.body || {};
    if (body.title !== undefined && !validTitle(body.title)) {
      return res.status(400).json({ error: 'title must be a string of 1-120 characters' });
    }
    if (body.done !== undefined && typeof body.done !== 'boolean') {
      return res.status(400).json({ error: 'done must be true or false' });
    }
    const task = store.update(req.params.id, body);
    return task ? res.json(task) : res.status(404).json({ error: 'task not found' });
  });

  api.delete('/tasks/:id', (req, res) =>
    store.remove(req.params.id) ? res.status(204).end() : res.status(404).json({ error: 'task not found' })
  );

  app.use('/api', api);

  // ---- Static front end --------------------------------------------------
  app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: '1h' }));

  // ---- Errors ------------------------------------------------------------
  app.use((req, res) => res.status(404).json({ error: 'not found' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'invalid JSON body' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'request body too large' });
    logger.error('unhandled error', { error: err.message, stack: err.stack });
    return res.status(500).json({ error: 'internal server error' });
  });

  return app;
}

module.exports = { createApp };
