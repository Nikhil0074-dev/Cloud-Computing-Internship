'use strict';
const express = require('express');
const { requireAuth } = require('../auth');
const { validateApplication, parseListQuery } = require('../validation');
const { toCsv } = require('../csv');

const CSV_COLUMNS = [
  { header: 'Company', key: 'company' }, { header: 'Role', key: 'role' }, { header: 'Location', key: 'location' },
  { header: 'Type', key: 'jobType' }, { header: 'Status', key: 'status' }, { header: 'Applied on', key: 'appliedOn' },
  { header: 'Deadline', key: 'deadline' }, { header: 'Salary', key: 'salaryText' }, { header: 'Source link', key: 'sourceUrl' },
  { header: 'Fee warning', key: 'feeWarning' }, { header: 'Notes', key: 'notes' },
];

const bad = (res, details) => res.status(400).json({ error: 'validation failed', details });

function applicationRoutes({ repo, secret, today }) {
  const router = express.Router();
  router.use(requireAuth(secret));

  router.get('/stats', (req, res) => res.json(repo.stats(req.user.id, today())));

  router.get('/applications/export.csv', (req, res) => {
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', 'attachment; filename="careertrack-applications.csv"');
    res.send(toCsv(repo.exportRows(req.user.id), CSV_COLUMNS));
  });

  router.get('/applications', (req, res) => {
    const { errors, value } = parseListQuery(req.query);
    if (Object.keys(errors).length) return bad(res, errors);
    return res.json(repo.listApplications(req.user.id, value));
  });

  router.post('/applications', (req, res) => {
    const { errors, value } = validateApplication(req.body);
    if (Object.keys(errors).length) return bad(res, errors);
    return res.status(201).json(repo.createApplication(req.user.id, value));
  });

  // :id must be a positive integer, otherwise it is simply "not found"
  router.param('id', (req, res, next, id) => {
    if (!/^\d{1,12}$/.test(id) || Number(id) < 1) return res.status(404).json({ error: 'application not found' });
    req.appId = Number(id);
    return next();
  });

  router.get('/applications/:id', (req, res) => {
    const app = repo.getApplication(req.user.id, req.appId);
    return app ? res.json(app) : res.status(404).json({ error: 'application not found' });
  });

  router.put('/applications/:id', (req, res) => {
    const { errors, value } = validateApplication(req.body, { partial: true });
    if (Object.keys(errors).length) return bad(res, errors);
    const app = repo.updateApplication(req.user.id, req.appId, value);
    return app ? res.json(app) : res.status(404).json({ error: 'application not found' });
  });

  router.delete('/applications/:id', (req, res) =>
    repo.deleteApplication(req.user.id, req.appId) ? res.status(204).end() : res.status(404).json({ error: 'application not found' }));

  return router;
}

module.exports = { applicationRoutes };
