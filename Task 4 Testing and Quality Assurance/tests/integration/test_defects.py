"""Integration and regression tests added during the QA phase."""
import sqlite3

import pytest

from app.db import get_db

TICKET = {"title": "Printer jammed", "description": "The lab printer is jammed since yesterday."}


def test_saved_row_matches_classifier_output(app, client, login):
    login("alice")
    client.post("/tickets/new", data=TICKET)
    expected = app.classifier.predict(f"{TICKET['title']}. {TICKET['description']}")
    with app.app_context():
        row = get_db().execute("SELECT * FROM tickets").fetchone()
    assert {k: row[k] for k in expected} == expected
    assert row["status"] == "Open"


def test_database_rejects_invalid_values(app):
    with app.app_context(), pytest.raises(sqlite3.IntegrityError):
        get_db().execute("INSERT INTO users(username,password_hash,role) VALUES('x','y','root')")


def test_deleting_user_cascades_to_tickets(app, client, login):
    login("alice")
    client.post("/tickets/new", data=TICKET)
    with app.app_context():
        get_db().execute("DELETE FROM users WHERE username='alice'")
        assert get_db().execute("SELECT COUNT(*) FROM tickets").fetchone()[0] == 0


def test_logout_ends_session(client, login):
    login("alice")
    client.post("/logout")
    assert client.get("/").status_code == 302


def test_create_admin_command(app):
    runner = app.test_cli_runner()
    ok = runner.invoke(args=["create-admin", "root1", "--password", "password123"])
    assert ok.exit_code == 0
    assert runner.invoke(args=["create-admin", "root1", "--password", "password123"]).exit_code != 0
    assert runner.invoke(args=["create-admin", "root2", "--password", "short"]).exit_code != 0


# DEF-01
def test_huge_ticket_id_returns_404_not_500(app, client, login):
    app.config["PROPAGATE_EXCEPTIONS"] = False
    login("boss")
    res = client.post(f"/tickets/{10**20}/status", data={"status": "Open"})
    assert res.status_code == 404


# DEF-02
def test_anonymous_api_returns_json_401(client):
    res = client.post("/api/classify", json={"text": "wifi is not working"})
    assert res.status_code == 401 and "error" in res.get_json()


# DEF-03
def test_repeated_failed_logins_are_blocked(client, login):
    for _ in range(5):
        assert login("alice", "wrong").status_code == 401
    assert login("alice", "wrong").status_code == 429
    assert login("alice").status_code == 429        # blocked even with right password
    assert login("bob").status_code == 302          # other accounts unaffected


def test_login_block_expires(client, login, monkeypatch):
    import app.auth as auth
    now = [1000.0]
    monkeypatch.setattr(auth, "clock", lambda: now[0], raising=False)
    for _ in range(5):
        login("alice", "wrong")
    now[0] += 301
    assert login("alice").status_code == 302


# DEF-05
def test_405_uses_app_error_page(client):
    res = client.get("/logout")
    assert res.status_code == 405 and "SmartDesk" in res.get_data(as_text=True)


# CR-01: found in code review of the login limiter
def test_login_limiter_does_not_keep_unused_entries(app, client, login, monkeypatch):
    import app.auth as auth
    now = [1000.0]
    monkeypatch.setattr(auth, "clock", lambda: now[0])
    login("alice")                       # success must leave nothing behind
    assert not app.extensions.get("login_failures")
    for i in range(20):
        login(f"ghost{i}", "wrong")
    now[0] += 301
    login("alice")                       # expired entries are removed
    assert not app.extensions["login_failures"]


# PERF-01
def test_admin_list_order_uses_index(app, client, login):
    with app.app_context():
        plan = get_db().execute(
            """EXPLAIN QUERY PLAN SELECT t.*, u.username FROM tickets t
               JOIN users u ON u.id=t.user_id
               ORDER BY CASE t.priority WHEN 'High' THEN 0 WHEN 'Medium' THEN 1
               ELSE 2 END, t.id DESC LIMIT 11""").fetchall()
    text = " ".join(row["detail"] for row in plan)
    assert "idx_tickets_order" in text and "TEMP B-TREE" not in text
