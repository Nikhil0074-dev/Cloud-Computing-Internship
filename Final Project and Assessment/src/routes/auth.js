'use strict';
const express = require('express');
const { hashPassword, verifyPassword, signToken, requireAuth, DUMMY_HASH } = require('../auth');
const { validateRegister } = require('../validation');

function authRoutes({ repo, secret, ttl, limiter }) {
  const router = express.Router();
  router.use(limiter); // strict limit on register/login/me to slow password guessing

  router.post('/register', (req, res) => {
    const { errors, value } = validateRegister(req.body);
    if (Object.keys(errors).length) return res.status(400).json({ error: 'validation failed', details: errors });
    if (repo.findUserByEmail(value.email)) return res.status(409).json({ error: 'an account with this e-mail already exists' });
    const user = repo.createUser({ name: value.name, email: value.email, passwordHash: hashPassword(value.password) });
    return res.status(201).json({ token: signToken(user, secret, ttl), user });
  });

  router.post('/login', (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const user = email ? repo.findUserByEmail(email) : undefined;
    // Always run one password check, even for unknown e-mails, and give one generic message.
    const ok = verifyPassword(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !ok) return res.status(401).json({ error: 'invalid e-mail or password' });
    return res.json({ token: signToken(user, secret, ttl), user: { id: user.id, name: user.name, email: user.email } });
  });

  router.get('/me', requireAuth(secret), (req, res) => {
    const user = repo.findUserById(req.user.id);
    if (!user) return res.status(401).json({ error: 'account no longer exists' });
    return res.json({ user: { id: user.id, name: user.name, email: user.email } });
  });

  return router;
}

module.exports = { authRoutes };
