"""SQLite helpers: one connection per request, closed automatically."""
import sqlite3
from pathlib import Path

import click
from flask import current_app, g
from flask.cli import with_appcontext
from werkzeug.security import generate_password_hash


def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(current_app.config["DATABASE"])
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db


def close_db(_error=None):
    conn = g.pop("db", None)
    if conn is not None:
        conn.close()


def init_db():
    get_db().executescript((Path(__file__).parent / "schema.sql").read_text())


@click.command("create-admin")
@click.argument("username")
@click.password_option()
@with_appcontext
def create_admin(username, password):
    """Create an administrator account from the command line."""
    if len(password) < 8:
        raise click.ClickException("Password must be at least 8 characters.")
    try:
        get_db().execute(
            "INSERT INTO users (username, password_hash, role) VALUES (?,?, 'admin')",
            (username, generate_password_hash(password)))
        get_db().commit()
    except sqlite3.IntegrityError:
        raise click.ClickException("That username already exists.")
    click.echo(f"Admin '{username}' created.")


def init_app(app):
    app.teardown_appcontext(close_db)
    app.cli.add_command(create_admin)
    with app.app_context():
        init_db()
