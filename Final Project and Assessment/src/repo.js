'use strict';
const { transaction } = require('./db');
const { SORT_COLUMNS } = require('./constants');
const { computeStats } = require('./stats');

const nowIso = () => new Date().toISOString();

const toApp = (r) => r && ({
  id: r.id,
  company: r.company,
  role: r.role,
  location: r.location,
  jobType: r.job_type,
  sourceUrl: r.source_url,
  status: r.status,
  appliedOn: r.applied_on,
  deadline: r.deadline,
  salaryText: r.salary_text,
  notes: r.notes,
  feeWarning: r.fee_warning === 1,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

// Escape LIKE wildcards so searching for "100%" or "a_b" matches literally.
const likeEscape = (s) => s.replace(/[\\%_]/g, (m) => `\\${m}`);

function createRepo(db) {
  // All statements are prepared once and use bound parameters (? placeholders):
  // user input is never concatenated into SQL, which is what prevents SQL injection.
  const st = {
    insertUser: db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)'),
    userByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    userById: db.prepare('SELECT id, name, email, created_at FROM users WHERE id = ?'),
    insertApp: db.prepare(`INSERT INTO applications
      (user_id, company, role, location, job_type, source_url, status, applied_on, deadline, salary_text, notes, fee_warning, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    insertHistory: db.prepare('INSERT INTO status_history (application_id, status, changed_at) VALUES (?, ?, ?)'),
    appById: db.prepare('SELECT * FROM applications WHERE id = ? AND user_id = ?'),
    historyFor: db.prepare('SELECT status, changed_at FROM status_history WHERE application_id = ? ORDER BY id'),
    updateApp: db.prepare(`UPDATE applications SET company=?, role=?, location=?, job_type=?, source_url=?, status=?,
      applied_on=?, deadline=?, salary_text=?, notes=?, fee_warning=?, updated_at=? WHERE id=? AND user_id=?`),
    deleteApp: db.prepare('DELETE FROM applications WHERE id = ? AND user_id = ?'),
    countByStatus: db.prepare('SELECT status, COUNT(*) AS n FROM applications WHERE user_id = ? GROUP BY status'),
    deadlines: db.prepare(`SELECT id, company, role, deadline FROM applications
      WHERE user_id = ? AND status = 'Saved' AND deadline IS NOT NULL AND deadline >= ? AND deadline <= ?
      ORDER BY deadline ASC LIMIT 5`),
    overdue: db.prepare(`SELECT COUNT(*) AS n FROM applications
      WHERE user_id = ? AND status = 'Saved' AND deadline IS NOT NULL AND deadline < ?`),
    fees: db.prepare('SELECT COUNT(*) AS n FROM applications WHERE user_id = ? AND fee_warning = 1'),
    all: db.prepare('SELECT * FROM applications WHERE user_id = ? ORDER BY updated_at DESC, id DESC'),
  };

  return {
    createUser({ name, email, passwordHash }) {
      const r = st.insertUser.run(name, email, passwordHash);
      return { id: Number(r.lastInsertRowid), name, email };
    },
    findUserByEmail: (email) => st.userByEmail.get(email),
    findUserById: (id) => st.userById.get(id),

    createApplication(userId, v) {
      return transaction(db, () => {
        const t = nowIso();
        const r = st.insertApp.run(userId, v.company, v.role, v.location, v.jobType, v.sourceUrl, v.status,
          v.appliedOn, v.deadline, v.salaryText, v.notes, v.feeWarning ? 1 : 0, t, t);
        const id = Number(r.lastInsertRowid);
        st.insertHistory.run(id, v.status, t);
        return toApp(st.appById.get(id, userId));
      });
    },

    // Every read and write includes user_id: one user can never see or change another user's data.
    getApplication(userId, id) {
      const row = st.appById.get(id, userId);
      if (!row) return null;
      return { ...toApp(row), history: st.historyFor.all(id).map((h) => ({ status: h.status, changedAt: h.changed_at })) };
    },

    updateApplication(userId, id, changes) {
      return transaction(db, () => {
        const row = st.appById.get(id, userId);
        if (!row) return null;
        const cur = toApp(row);
        const v = { ...cur, ...changes };
        const t = nowIso();
        st.updateApp.run(v.company, v.role, v.location, v.jobType, v.sourceUrl, v.status, v.appliedOn, v.deadline,
          v.salaryText, v.notes, v.feeWarning ? 1 : 0, t, id, userId);
        if (v.status !== cur.status) st.insertHistory.run(id, v.status, t); // timeline of stage changes
        return toApp(st.appById.get(id, userId));
      });
    },

    deleteApplication: (userId, id) => st.deleteApp.run(id, userId).changes > 0,

    listApplications(userId, q) {
      const where = ['user_id = ?'];
      const params = [userId];
      if (q.status) { where.push('status = ?'); params.push(q.status); }
      if (q.jobType) { where.push('job_type = ?'); params.push(q.jobType); }
      if (q.q) {
        const like = `%${likeEscape(q.q)}%`;
        where.push("(company LIKE ? ESCAPE '\\' OR role LIKE ? ESCAPE '\\' OR location LIKE ? ESCAPE '\\')");
        params.push(like, like, like);
      }
      const whereSql = where.join(' AND ');
      // Sort column comes from a fixed whitelist, never from user text.
      const col = SORT_COLUMNS[q.sort];
      const dir = q.order === 'asc' ? 'ASC' : 'DESC';
      const nulls = q.sort === 'deadline' || q.sort === 'applied' ? `${col} IS NULL, ` : '';
      const total = db.prepare(`SELECT COUNT(*) AS n FROM applications WHERE ${whereSql}`).get(...params).n;
      const rows = db.prepare(
        `SELECT * FROM applications WHERE ${whereSql} ORDER BY ${nulls}${col} ${dir}, id DESC LIMIT ? OFFSET ?`
      ).all(...params, q.pageSize, (q.page - 1) * q.pageSize);
      return { items: rows.map(toApp), total, page: q.page, pageSize: q.pageSize, pages: Math.max(1, Math.ceil(total / q.pageSize)) };
    },

    stats(userId, today) {
      const counts = {};
      for (const r of st.countByStatus.all(userId)) counts[r.status] = r.n;
      const soon = new Date(`${today}T00:00:00Z`);
      soon.setUTCDate(soon.getUTCDate() + 14);
      return {
        ...computeStats(counts),
        upcomingDeadlines: st.deadlines.all(userId, today, soon.toISOString().slice(0, 10)),
        overdueDeadlines: st.overdue.get(userId, today).n,
        feeWarnings: st.fees.get(userId).n,
      };
    },

    exportRows: (userId) => st.all.all(userId).map(toApp),
  };
}

module.exports = { createRepo };
