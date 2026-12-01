"""Measure model reuse and the effect of database indexes."""
import sqlite3
import statistics
import sys
import timeit
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from app.classifier import TicketClassifier  # noqa: E402

text = "The wifi in the library is not working"
train = statistics.median(timeit.repeat(TicketClassifier.train_from_csv, number=1, repeat=5))
clf = TicketClassifier.train_from_csv()
pred = statistics.median(timeit.repeat(lambda: clf.predict(text), number=100, repeat=5)) / 100
print(f"Train once: {train*1000:.1f} ms | Predict with cached model: {pred*1000:.2f} ms")

db = sqlite3.connect(":memory:")
db.executescript((ROOT / "app/schema.sql").read_text())
db.execute("DROP INDEX idx_tickets_user")
db.executemany("INSERT INTO users(username,password_hash) VALUES (?, 'x')",
               [(f"u{i}",) for i in range(1000)])
db.executemany("INSERT INTO tickets(user_id,title,description,category,priority,confidence)"
               " VALUES (?,'t','d','Network','Low',1)", [(i % 1000 + 1,) for i in range(100000)])
q = "SELECT * FROM tickets WHERE user_id=?"
run = lambda: statistics.median(timeit.repeat(
    lambda: db.execute(q, (7,)).fetchall(), number=20, repeat=5)) / 20 * 1000
before = run()
db.execute("CREATE INDEX idx_tickets_user ON tickets(user_id)")
print(f"Per-user query, 100k rows: {before:.3f} ms without index, {run():.3f} ms with index")
print(db.execute("EXPLAIN QUERY PLAN " + q, (7,)).fetchall()[0][3])
