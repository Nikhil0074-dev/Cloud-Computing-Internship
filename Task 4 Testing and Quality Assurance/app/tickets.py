"""Ticket creation, listing, status updates, dashboard and JSON API."""
from flask import (Blueprint, abort, current_app, flash, g, jsonify, redirect,
                   render_template, request, url_for)

from .auth import admin_required, login_required
from .db import get_db

bp = Blueprint("tickets", __name__)
STATUSES = ("Open", "In Progress", "Resolved")
PAGE_SIZE = 10
MAX_ID = 2**63 - 1


def validate(title, description):
    """Return an error message, or None when the input is acceptable."""
    if not 5 <= len(title) <= 100:
        return "Title must be 5-100 characters."
    if not 10 <= len(description) <= 2000:
        return "Description must be 10-2000 characters."
    return None


@bp.get("/")
@login_required
def index():
    """Users see their own tickets; admins see all. High priority comes first."""
    status = request.args.get("status", "")
    page = min(max(request.args.get("page", 1, type=int), 1), 100_000)
    where, params = [], []
    if g.user["role"] != "admin":
        where.append("t.user_id=?")
        params.append(g.user["id"])
    if status in STATUSES:
        where.append("t.status=?")
        params.append(status)
    # Only fixed strings are joined into SQL; every value is a bound parameter.
    clause = ("WHERE " + " AND ".join(where)) if where else ""
    rows = get_db().execute(
        f"""SELECT t.*, u.username FROM tickets t JOIN users u ON u.id=t.user_id
            {clause}
            ORDER BY CASE t.priority WHEN 'High' THEN 0 WHEN 'Medium' THEN 1
                     ELSE 2 END, t.id DESC
            LIMIT ? OFFSET ?""",
        (*params, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE)).fetchall()
    return render_template("index.html", tickets=rows[:PAGE_SIZE], page=page,
                           has_next=len(rows) > PAGE_SIZE, status=status,
                           statuses=STATUSES)


@bp.route("/tickets/new", methods=["GET", "POST"])
@login_required
def new_ticket():
    status = 200
    if request.method == "POST":
        title = request.form.get("title", "").strip()
        description = request.form.get("description", "").strip()
        error = validate(title, description)
        if error:
            flash(error)
            status = 400
        else:
            result = current_app.classifier.predict(f"{title}. {description}")
            get_db().execute(
                """INSERT INTO tickets (user_id, title, description, category,
                   priority, confidence) VALUES (?,?,?,?,?,?)""",
                (g.user["id"], title, description, result["category"],
                 result["priority"], result["confidence"]))
            get_db().commit()
            flash(f"Ticket filed under {result['category']} "
                  f"with {result['priority']} priority.")
            return redirect(url_for("tickets.index"))
    return render_template("new.html"), status


@bp.post("/tickets/<int:ticket_id>/status")
@admin_required
def update_status(ticket_id):
    if ticket_id > MAX_ID:  # larger values overflow SQLite's 64-bit integer
        abort(404)
    new_status = request.form.get("status")
    if new_status not in STATUSES:
        abort(400, "Unknown status.")
    cur = get_db().execute(
        "UPDATE tickets SET status=?, updated_at=CURRENT_TIMESTAMP WHERE id=?",
        (new_status, ticket_id))
    get_db().commit()
    if cur.rowcount == 0:
        abort(404)
    flash(f"Ticket #{ticket_id} marked {new_status}.")
    return redirect(url_for("tickets.index"))


@bp.get("/dashboard")
@admin_required
def dashboard():
    def counts(column):  # column is always one of the literals below
        return get_db().execute(
            f"SELECT {column} AS label, COUNT(*) AS n FROM tickets "
            f"GROUP BY {column} ORDER BY n DESC").fetchall()
    groups = {name.title(): counts(name) for name in ("status", "category", "priority")}
    total = get_db().execute("SELECT COUNT(*) FROM tickets").fetchone()[0]
    return render_template("dashboard.html", groups=groups, total=total)


@bp.post("/api/classify")
def api_classify():
    if not g.user:  # API clients need a status code, not a redirect to a page
        return jsonify(error="Login required."), 401
    data = request.get_json(silent=True)
    text = data.get("text") if isinstance(data, dict) else None
    if not isinstance(text, str) or not 10 <= len(text.strip()) <= 2000:
        return jsonify(error="'text' must be a string of 10-2000 characters."), 400
    return jsonify(current_app.classifier.predict(text.strip()))
