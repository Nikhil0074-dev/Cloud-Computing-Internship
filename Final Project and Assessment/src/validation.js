'use strict';
const { STATUSES, JOB_TYPES } = require('./constants');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isRealDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; // rejects 2026-02-31
}

function isHttpUrl(s) {
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function text(body, key, { required = false, max, errors, label = key }) {
  const raw = body[key];
  if (raw === undefined || raw === null || raw === '') {
    if (required) errors[key] = `${label} is required`;
    return '';
  }
  if (typeof raw !== 'string') { errors[key] = `${label} must be text`; return ''; }
  const v = raw.trim();
  if (required && v.length === 0) errors[key] = `${label} is required`;
  else if (v.length > max) errors[key] = `${label} must be at most ${max} characters`;
  return v;
}

function validateRegister(body = {}) {
  const errors = {};
  const name = text(body, 'name', { required: true, max: 80, errors, label: 'name' });
  const email = text(body, 'email', { required: true, max: 120, errors, label: 'email' }).toLowerCase();
  if (!errors.email && !EMAIL_RE.test(email)) errors.email = 'email is not valid';
  const password = typeof body.password === 'string' ? body.password : '';
  if (password.length < 8) errors.password = 'password must be at least 8 characters';
  else if (password.length > 128) errors.password = 'password must be at most 128 characters';
  return { errors, value: { name, email, password } };
}

// partial=true is used by PUT: only the fields that were sent are validated and returned.
function validateApplication(body = {}, { partial = false } = {}) {
  const errors = {};
  const value = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);

  if (!partial || has('company')) value.company = text(body, 'company', { required: true, max: 100, errors, label: 'company' });
  if (!partial || has('role')) value.role = text(body, 'role', { required: true, max: 100, errors, label: 'role' });
  if (!partial || has('location')) value.location = text(body, 'location', { max: 100, errors, label: 'location' });
  if (!partial || has('salaryText')) value.salaryText = text(body, 'salaryText', { max: 100, errors, label: 'salary' });
  if (!partial || has('notes')) value.notes = text(body, 'notes', { max: 2000, errors, label: 'notes' });

  if (!partial || has('jobType')) {
    const v = body.jobType === undefined ? 'Full-time' : body.jobType;
    if (!JOB_TYPES.includes(v)) errors.jobType = `jobType must be one of: ${JOB_TYPES.join(', ')}`;
    value.jobType = v;
  }
  if (!partial || has('status')) {
    const v = body.status === undefined ? 'Saved' : body.status;
    if (!STATUSES.includes(v)) errors.status = `status must be one of: ${STATUSES.join(', ')}`;
    value.status = v;
  }
  if (!partial || has('sourceUrl')) {
    const v = text(body, 'sourceUrl', { max: 500, errors, label: 'source link' });
    if (v && !errors.sourceUrl && !isHttpUrl(v)) errors.sourceUrl = 'source link must start with http:// or https://';
    value.sourceUrl = v;
  }
  for (const key of ['appliedOn', 'deadline']) {
    if (!partial || has(key)) {
      const raw = body[key];
      if (raw === undefined || raw === null || raw === '') value[key] = null;
      else if (!isRealDate(raw)) { errors[key] = `${key} must be a real date in YYYY-MM-DD format`; value[key] = null; }
      else value[key] = raw;
    }
  }
  if (!partial || has('feeWarning')) {
    const v = body.feeWarning === undefined ? false : body.feeWarning;
    if (typeof v !== 'boolean') errors.feeWarning = 'feeWarning must be true or false';
    value.feeWarning = v === true;
  }
  return { errors, value };
}

function parseListQuery(query = {}) {
  const errors = {};
  const q = {};
  if (query.status) {
    if (!STATUSES.includes(query.status)) errors.status = 'unknown status';
    else q.status = query.status;
  }
  if (query.jobType) {
    if (!JOB_TYPES.includes(query.jobType)) errors.jobType = 'unknown jobType';
    else q.jobType = query.jobType;
  }
  q.q = typeof query.q === 'string' ? query.q.trim().slice(0, 100) : '';
  q.sort = ['updated', 'created', 'deadline', 'applied', 'company', 'status'].includes(query.sort) ? query.sort : 'updated';
  q.order = query.order === 'asc' ? 'asc' : 'desc';
  const page = Number.parseInt(query.page, 10);
  const pageSize = Number.parseInt(query.pageSize, 10);
  q.page = Number.isInteger(page) && page >= 1 ? page : 1;
  q.pageSize = Number.isInteger(pageSize) ? Math.min(Math.max(pageSize, 1), 100) : 10;
  return { errors, value: q };
}

module.exports = { validateRegister, validateApplication, parseListQuery, isRealDate, isHttpUrl };
