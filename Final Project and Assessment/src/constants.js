'use strict';

// Pipeline stages of one application, in order.
const STATUSES = ['Saved', 'Applied', 'Test', 'Interview', 'Offer', 'Rejected'];
const JOB_TYPES = ['Full-time', 'Internship'];
const SORT_COLUMNS = {
  updated: 'updated_at',
  created: 'created_at',
  deadline: 'deadline',
  applied: 'applied_on',
  company: 'company COLLATE NOCASE',
  status: 'status',
};

module.exports = { STATUSES, JOB_TYPES, SORT_COLUMNS };
