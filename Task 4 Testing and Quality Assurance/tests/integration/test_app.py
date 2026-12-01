import pytest

from app.classifier import has_urgent_word

TICKET = {"title": "Wifi not working", "description": "The wifi in the library is down, urgent."}


def test_login_required(client):
    assert client.get("/").status_code == 302


@pytest.mark.parametrize("data,code", [
    ({"username": "carol", "password": "password123"}, 302),
    ({"username": "ab", "password": "password123"}, 400),
    ({"username": "carol", "password": "short"}, 400),
    ({"username": "ALICE", "password": "password123"}, 400),  # duplicate, any case
])
def test_register(client, data, code):
    assert client.post("/register", data=data).status_code == code


def test_wrong_password(login):
    assert login("alice", "nope").status_code == 401


def test_sql_injection_in_login_fails(login):
    assert login("' OR 1=1 --", "x").status_code == 401


def test_create_and_list_ticket(client, login):
    login("alice")
    assert client.post("/tickets/new", data=TICKET).status_code == 302
    page = client.get("/").get_data(as_text=True)
    assert "Wifi not working" in page and "Network" in page and "High" in page


@pytest.mark.parametrize("data", [
    {"title": "", "description": "long enough description"},
    {"title": "Valid title", "description": "short"},
    {"title": "x" * 101, "description": "long enough description"},
    {"title": "Valid title", "description": "x" * 2001},
    {"title": "     ", "description": "          "},
])
def test_invalid_ticket_rejected(client, login, data):
    login("alice")
    assert client.post("/tickets/new", data=data).status_code == 400


def test_users_cannot_see_others_tickets(client, login):
    login("alice")
    client.post("/tickets/new", data=TICKET)
    login("bob")
    assert "Wifi not working" not in client.get("/").get_data(as_text=True)


def test_html_is_escaped(client, login):
    login("alice")
    client.post("/tickets/new", data={**TICKET, "title": "<script>alert(1)</script>"})
    page = client.get("/").get_data(as_text=True)
    assert "<script>alert" not in page and "&lt;script&gt;" in page


def test_role_protection(client, login):
    login("alice")
    assert client.get("/dashboard").status_code == 403
    assert client.post("/tickets/1/status", data={"status": "Resolved"}).status_code == 403


def test_admin_updates_status(client, login):
    login("alice")
    client.post("/tickets/new", data=TICKET)
    login("boss")
    assert client.post("/tickets/1/status", data={"status": "Resolved"}).status_code == 302
    assert "Wifi not working" in client.get("/?status=Resolved").get_data(as_text=True)
    assert "Wifi not working" not in client.get("/?status=Open").get_data(as_text=True)
    assert client.get("/dashboard").status_code == 200


def test_bad_status_and_missing_ticket(client, login):
    login("boss")
    assert client.post("/tickets/1/status", data={"status": "Deleted"}).status_code == 400
    assert client.post("/tickets/999/status", data={"status": "Open"}).status_code == 404


def test_pagination(client, login):
    login("alice")
    for _ in range(12):
        client.post("/tickets/new", data=TICKET)
    assert "Next" in client.get("/").get_data(as_text=True)
    assert "Previous" in client.get("/?page=2").get_data(as_text=True)
    assert client.get("/?page=-5").status_code == 200
    assert client.get("/?page=999999999999999999999").status_code == 200


def test_api_classify(client, login):
    login("alice")
    res = client.post("/api/classify", json={"text": "My password is not working"})
    assert res.status_code == 200 and res.get_json()["category"] == "Account"


@pytest.mark.parametrize("body", [{}, {"text": ""}, {"text": 123}, [1, 2], {"text": "x" * 2001}])
def test_api_bad_input(client, login, body):
    login("alice")
    assert client.post("/api/classify", json=body).status_code == 400


def test_csrf_blocks_forged_post(app, client):
    app.config["CSRF_ENABLED"] = True
    assert client.post("/login", data={"username": "alice"}).status_code == 400
    client.get("/login")
    with client.session_transaction() as s:
        token = s["csrf_token"]
    ok = client.post("/login", data={"username": "alice", "password": "password123",
                                     "csrf_token": token})
    assert ok.status_code == 302


def test_oversized_request(client):
    assert client.post("/login", data={"username": "a" * 70000}).status_code == 413


def test_security_headers(client):
    assert client.get("/login").headers["X-Frame-Options"] == "DENY"


def test_urgent_rule_and_low_confidence(app):
    assert app.classifier.predict("sparking near the board")["priority"] == "High"
    assert app.classifier.predict("zzz qqq blah blah")["category"] == "Needs Review"


@pytest.mark.parametrize("text,expected", [
    ("this is urgent", True),
    ("this is not urgent", False),
    ("no emergency here", False),
    ("not urgent yesterday, but now there is smoke", True),
])
def test_urgent_word_negation(text, expected):
    assert has_urgent_word(text) is expected
