'use strict';
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

// Versioned migrations: PRAGMA user_version remembers how many have been applied,
// so adding a feature later means appending one entry here, never editing old ones.
const MIGRATIONS = [
  `
  CREATE TABLE users (
    id            INTEGER PRIMARY KEY,
    email         TEXT NOT NULL UNIQUE,
    name          TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE TABLE applications (
    id          INTEGER PRIMARY KEY,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    company     TEXT NOT NULL,
    role        TEXT NOT NULL,
    location    TEXT NOT NULL DEFAULT '',
    job_type    TEXT NOT NULL DEFAULT 'Full-time' CHECK (job_type IN ('Full-time','Internship')),
    source_url  TEXT NOT NULL DEFAULT '',
    status      TEXT NOT NULL DEFAULT 'Saved'
                CHECK (status IN ('Saved','Applied','Test','Interview','Offer','Rejected')),
    applied_on  TEXT,
    deadline    TEXT,
    salary_text TEXT NOT NULL DEFAULT '',
    notes       TEXT NOT NULL DEFAULT '',
    fee_warning INTEGER NOT NULL DEFAULT 0 CHECK (fee_warning IN (0,1)),
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
  );
  CREATE TABLE status_history (
    id             INTEGER PRIMARY KEY,
    application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    status         TEXT NOT NULL,
    changed_at     TEXT NOT NULL
  );
  `,
  // Migration 2: indexes for the queries the dashboard and list actually run (see docs/BENCHMARK).
  `
  CREATE INDEX idx_app_user_status   ON applications(user_id, status);
  CREATE INDEX idx_app_user_updated  ON applications(user_id, updated_at DESC);
  CREATE INDEX idx_app_user_deadline ON applications(user_id, deadline);
  CREATE INDEX idx_hist_app          ON status_history(application_id);
  `,
];

function migrate(db) {
  const current = db.prepare('PRAGMA user_version').get().user_version;
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
}

function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  migrate(db);
  return db;
}

// Run fn inside a transaction; commit on success, roll back on any error.
function transaction(db, fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

module.exports = { openDb, transaction, MIGRATIONS };
