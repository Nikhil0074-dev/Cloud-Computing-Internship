"""Start the real application on a free local port for browser tests."""
import threading

import pytest
from werkzeug.serving import make_server

from app import create_app

sync_api = pytest.importorskip("playwright.sync_api")


@pytest.fixture
def server(tmp_path):
    app = create_app({"DATABASE": str(tmp_path / "system.db")})  # CSRF stays on
    app.test_cli_runner().invoke(
        args=["create-admin", "admin", "--password", "AdminPass123"])
    srv = make_server("127.0.0.1", 0, app, threaded=True)
    thread = threading.Thread(target=srv.serve_forever, daemon=True)
    thread.start()
    yield f"http://127.0.0.1:{srv.server_port}"
    srv.shutdown()
    thread.join()


@pytest.fixture(scope="session")
def browser():
    with sync_api.sync_playwright() as p:
        b = p.chromium.launch()
        yield b
        b.close()


@pytest.fixture
def page(browser):
    context = browser.new_context()
    yield context.new_page()
    context.close()
