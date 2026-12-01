"""Concurrent load test against a temporary local server, plus a cProfile summary."""
import cProfile
import pstats
import statistics
import sys
import tempfile
import threading
import time
import urllib.request
import json
import http.cookiejar
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from werkzeug.security import generate_password_hash  # noqa: E402
from werkzeug.serving import WSGIRequestHandler, make_server  # noqa: E402

from app import create_app  # noqa: E402
from app.db import get_db  # noqa: E402


class Quiet(WSGIRequestHandler):
    def log(self, *args):
        pass


with tempfile.TemporaryDirectory() as tmp:
    app = create_app({"DATABASE": f"{tmp}/load.db", "CSRF_ENABLED": False})
    with app.app_context():
        get_db().execute("INSERT INTO users(username,password_hash) VALUES ('load',?)",
                         (generate_password_hash("password123"),))
        get_db().commit()
    srv = make_server("127.0.0.1", 0, app, threaded=True, request_handler=Quiet)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_port}"
    jar = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    opener.open(base + "/login", b"username=load&password=password123").read()

    def call(_):
        req = urllib.request.Request(
            base + "/api/classify", json.dumps({"text": "wifi is not working"}).encode(),
            {"Content-Type": "application/json"})
        start = time.perf_counter()
        try:
            ok = opener.open(req, timeout=10).status == 200
        except Exception:
            ok = False
        return ok, (time.perf_counter() - start) * 1000

    for users in (1, 10, 25):
        began = time.perf_counter()
        with ThreadPoolExecutor(users) as pool:
            results = list(pool.map(call, range(500)))
        times = sorted(t for _, t in results)
        print(f"concurrency={users:2}  requests=500  errors={sum(not ok for ok, _ in results)}  "
              f"median={statistics.median(times):.1f} ms  p95={times[474]:.1f} ms  "
              f"throughput={500 / (time.perf_counter() - began):.0f} req/s")
    srv.shutdown()

    print("\nProfile: 200 classifier predictions (top functions by cumulative time)")
    profile = cProfile.Profile()
    profile.enable()
    for _ in range(200):
        app.classifier.predict("wifi is not working")
    profile.disable()
    pstats.Stats(profile).strip_dirs().sort_stats("cumulative").print_stats(8)
