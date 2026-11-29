import pytest
from werkzeug.security import generate_password_hash

from app import create_app
from app.db import get_db


@pytest.fixture
def app(tmp_path):
    app = create_app({"TESTING": True, "CSRF_ENABLED": False,
                      "DATABASE": str(tmp_path / "test.db")})
    with app.app_context():
        for name, role in (("alice", "user"), ("bob", "user"), ("boss", "admin")):
            get_db().execute(
                "INSERT INTO users (username,password_hash,role) VALUES (?,?,?)",
                (name, generate_password_hash("password123"), role))
        get_db().commit()
    return app


@pytest.fixture
def client(app):
    return app.test_client()


@pytest.fixture
def login(client):
    def _login(name, password="password123"):
        return client.post("/login", data={"username": name, "password": password})
    return _login
