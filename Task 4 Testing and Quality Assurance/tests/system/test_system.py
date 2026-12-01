"""System and scripted acceptance scenarios in a real (headless Chromium) browser.

These automate the user stories. They do not replace sign-off by real users.
"""


def auth(page, base, path, user, password):
    page.goto(base + path)
    page.fill("[name=username]", user)
    page.fill("[name=password]", password)
    page.click("main button")


def raise_ticket(page, base, title, description):
    page.goto(base + "/tickets/new")
    page.fill("[name=title]", title)
    page.fill("[name=description]", description)
    page.click("main button")


def student(page, base):
    auth(page, base, "/register", "student1", "StudentPass1")
    auth(page, base, "/login", "student1", "StudentPass1")


def test_uat01_student_raises_ticket(page, server):
    student(page, server)
    raise_ticket(page, server, "Library wifi down", "The wifi in the library is not working, urgent.")
    row = page.locator("tr", has_text="Library wifi down").inner_text()
    assert "Network" in row and "High" in row and "Open" in row


def test_uat02_admin_resolves_and_student_sees_it(page, server):
    student(page, server)
    raise_ticket(page, server, "Tap leaking", "The washroom tap is leaking, no hurry.")
    page.click("nav button")
    auth(page, server, "/login", "admin", "AdminPass123")
    page.select_option("select[name=status]", "Resolved")
    page.click("td button")
    assert "marked Resolved" in page.inner_text("main")
    page.click("nav button")
    auth(page, server, "/login", "student1", "StudentPass1")
    assert "Resolved" in page.locator("tr", has_text="Tap leaking").inner_text()


def test_uat03_invalid_ticket_keeps_typed_text(page, server):
    student(page, server)
    raise_ticket(page, server, "abc", "A long enough description here.")
    assert "Title must be" in page.inner_text("main")
    assert page.input_value("[name=description]") == "A long enough description here."


def test_uat04_student_cannot_open_dashboard(page, server):
    student(page, server)
    assert page.goto(server + "/dashboard").status == 403


def test_uat05_admin_dashboard_counts(page, server):
    student(page, server)
    raise_ticket(page, server, "Portal password", "My portal password stopped working.")
    page.click("nav button")
    auth(page, server, "/login", "admin", "AdminPass123")
    page.goto(server + "/dashboard")
    assert "Total tickets: 1" in page.inner_text("main")


def test_uat06_mobile_width(page, server):
    page.set_viewport_size({"width": 390, "height": 800})
    student(page, server)
    raise_ticket(page, server, "Keyboard problem", "The keyboard has missing keys.")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
