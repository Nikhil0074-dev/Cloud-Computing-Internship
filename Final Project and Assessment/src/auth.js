'use strict';
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

// Passwords are never stored. We store scrypt(salt + password): slow on purpose, so guessing is expensive.
function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

function verifyPassword(password, stored) {
  const [scheme, saltHex, keyHex] = String(stored).split('$');
  if (scheme !== 'scrypt' || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(actual, expected); // constant-time comparison
}

// Hash of a throw-away password, used so a login for an unknown e-mail takes as long as a real one
// (prevents attackers from discovering which e-mails are registered by measuring response time).
const DUMMY_HASH = hashPassword('dummy-password-for-timing');

function signToken(user, secret, ttl = '8h') {
  return jwt.sign({ sub: String(user.id), email: user.email }, secret, { algorithm: 'HS256', expiresIn: ttl });
}

function requireAuth(secret) {
  return (req, res, next) => {
    const header = req.get('authorization') || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) return res.status(401).json({ error: 'authentication required' });
    try {
      const payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
      req.user = { id: Number(payload.sub), email: payload.email };
      return next();
    } catch {
      return res.status(401).json({ error: 'invalid or expired token' });
    }
  };
}

module.exports = { hashPassword, verifyPassword, signToken, requireAuth, DUMMY_HASH };
