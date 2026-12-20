'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// File-backed task store. Writes are atomic (temp file + rename) so a crash
// in the middle of a save can never leave a half-written tasks.json.
// The data directory is a Docker volume in staging/production, which is what
// the backup script archives.
class Store {
  constructor(dataDir) {
    this.dir = dataDir;
    this.file = path.join(dataDir, 'tasks.json');
    fs.mkdirSync(dataDir, { recursive: true });
    this.tasks = fs.existsSync(this.file) ? JSON.parse(fs.readFileSync(this.file, 'utf8')) : [];
  }

  persist() {
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.tasks, null, 2));
    fs.renameSync(tmp, this.file);
  }

  check() {
    // Used by /ready: proves the data directory is writable.
    const probe = path.join(this.dir, '.ready');
    fs.writeFileSync(probe, String(Date.now()));
    fs.unlinkSync(probe);
    return true;
  }

  list() {
    return this.tasks;
  }

  create(title) {
    const task = { id: crypto.randomUUID(), title, done: false, createdAt: new Date().toISOString() };
    this.tasks.push(task);
    this.persist();
    return task;
  }

  update(id, changes) {
    const task = this.tasks.find((t) => t.id === id);
    if (!task) return null;
    if (typeof changes.title === 'string') task.title = changes.title;
    if (typeof changes.done === 'boolean') task.done = changes.done;
    this.persist();
    return task;
  }

  remove(id) {
    const i = this.tasks.findIndex((t) => t.id === id);
    if (i === -1) return false;
    this.tasks.splice(i, 1);
    this.persist();
    return true;
  }
}

module.exports = { Store };
