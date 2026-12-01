CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin'))
);
CREATE TABLE IF NOT EXISTS tickets (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title       TEXT NOT NULL,
    description TEXT NOT NULL,
    category    TEXT NOT NULL,
    priority    TEXT NOT NULL CHECK (priority IN ('Low','Medium','High')),
    confidence  REAL NOT NULL,
    status      TEXT NOT NULL DEFAULT 'Open'
                CHECK (status IN ('Open','In Progress','Resolved')),
    created_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_tickets_user ON tickets(user_id);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
-- Matches the ORDER BY of the ticket list, so SQLite need not sort every row.
CREATE INDEX IF NOT EXISTS idx_tickets_order ON tickets(
    (CASE priority WHEN 'High' THEN 0 WHEN 'Medium' THEN 1 ELSE 2 END), id DESC);
