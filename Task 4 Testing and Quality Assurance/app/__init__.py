"""SmartDesk application factory."""
import os
import secrets

from flask import Flask, abort, render_template, request, session

from . import db
from .classifier import TicketClassifier


def create_app(config=None):
    """Create and configure the app. A factory lets tests use a temporary database."""
    app = Flask(__name__, instance_relative_config=True)
    app.config.update(
        SECRET_KEY=os.environ.get("SECRET_KEY") or secrets.token_hex(32),
        DATABASE=os.path.join(app.instance_path, "smartdesk.db"),
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        MAX_CONTENT_LENGTH=64 * 1024,
        CSRF_ENABLED=True,
    )
    app.config.update(config or {})
    os.makedirs(app.instance_path, exist_ok=True)

    db.init_app(app)
    # Train once at start-up and reuse the model for every request.
    app.classifier = TicketClassifier.train_from_csv()

    @app.before_request
    def csrf_protect():
        """Reject any POST that does not carry the session's CSRF token."""
        if request.method == "POST" and app.config["CSRF_ENABLED"]:
            sent = request.form.get("csrf_token") or request.headers.get("X-CSRF-Token", "")
            expected = session.get("csrf_token", "")
            if not expected or not secrets.compare_digest(sent.encode(), expected.encode()):
                abort(400, "Invalid or missing CSRF token.")

    def csrf_token():
        if "csrf_token" not in session:
            session["csrf_token"] = secrets.token_hex(16)
        return session["csrf_token"]

    app.jinja_env.globals["csrf_token"] = csrf_token

    @app.after_request
    def security_headers(resp):
        resp.headers["X-Content-Type-Options"] = "nosniff"
        resp.headers["X-Frame-Options"] = "DENY"
        resp.headers["Content-Security-Policy"] = "default-src 'self'"
        return resp

    for code in (400, 403, 404, 405, 413):
        app.register_error_handler(
            code, lambda e: (render_template("error.html", error=e), e.code))

    from .auth import bp as auth_bp
    from .tickets import bp as tickets_bp
    app.register_blueprint(auth_bp)
    app.register_blueprint(tickets_bp)
    return app
