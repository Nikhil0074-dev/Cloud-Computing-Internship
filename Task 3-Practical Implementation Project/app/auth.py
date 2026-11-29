"""Registration, login, logout and access-control decorators."""
import re
import sqlite3
from functools import wraps

from flask import (Blueprint, abort, flash, g, redirect, render_template,
                   request, session, url_for)
from werkzeug.security import check_password_hash, generate_password_hash

from .db import get_db

bp = Blueprint("auth", __name__)


@bp.before_app_request
def load_user():
    uid = session.get("user_id")
    g.user = uid and get_db().execute(
        "SELECT id, username, role FROM users WHERE id=?", (uid,)).fetchone()


def login_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if not g.user:
            return redirect(url_for("auth.login"))
        return view(*args, **kwargs)
    return wrapped


def admin_required(view):
    @wraps(view)
    @login_required
    def wrapped(*args, **kwargs):
        if g.user["role"] != "admin":
            abort(403)
        return view(*args, **kwargs)
    return wrapped


@bp.route("/register", methods=["GET", "POST"])
def register():
    status = 200
    if request.method == "POST":
        username = request.form.get("username", "").strip()
        password = request.form.get("password", "")
        if not re.fullmatch(r"[A-Za-z0-9_]{3,30}", username):
            flash("Username: 3-30 letters, numbers or underscores.")
        elif len(password) < 8:
            flash("Password must be at least 8 characters.")
        else:
            try:
                get_db().execute(
                    "INSERT INTO users (username, password_hash) VALUES (?,?)",
                    (username, generate_password_hash(password)))
                get_db().commit()
                flash("Account created. Please log in.")
                return redirect(url_for("auth.login"))
            except sqlite3.IntegrityError:
                flash("That username is already taken.")
        status = 400
    return render_template("auth.html", heading="Register"), status


@bp.route("/login", methods=["GET", "POST"])
def login():
    status = 200
    if request.method == "POST":
        user = get_db().execute(
            "SELECT * FROM users WHERE username=?",
            (request.form.get("username", "").strip(),)).fetchone()
        if user and check_password_hash(user["password_hash"],
                                        request.form.get("password", "")):
            session.clear()  # prevents session fixation
            session["user_id"] = user["id"]
            return redirect(url_for("tickets.index"))
        flash("Wrong username or password.")
        status = 401
    return render_template("auth.html", heading="Log in"), status


@bp.post("/logout")
def logout():
    session.clear()
    return redirect(url_for("auth.login"))
