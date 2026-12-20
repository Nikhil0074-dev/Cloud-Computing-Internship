'use strict';
const { STATUSES } = require('./constants');

// Pure function (no database): turns per-status counts into the numbers shown on the dashboard.
//  - applied      = everything that has left the "Saved" stage
//  - responseRate = share of applied that moved to Test, Interview, Offer or Rejected
//  - offerRate    = share of applied that ended in an Offer
function computeStats(counts) {
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, counts[s] || 0]));
  const total = STATUSES.reduce((n, s) => n + byStatus[s], 0);
  const applied = total - byStatus.Saved;
  const responded = byStatus.Test + byStatus.Interview + byStatus.Offer + byStatus.Rejected;
  const pct = (n) => (applied === 0 ? 0 : Math.round((n / applied) * 1000) / 10);
  return { total, applied, byStatus, responseRate: pct(responded), offerRate: pct(byStatus.Offer) };
}

module.exports = { computeStats };
