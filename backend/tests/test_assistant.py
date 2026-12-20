"""Unifloq Assistant API: free rule engine, no external calls, RBAC-aware."""
ADMIN = {"X-Actor-Id": "emp-001", "X-Actor-Role": "admin"}
EMPLOYEE = {"X-Actor-Id": "emp-003", "X-Actor-Role": "employee"}


def ask(client, message, headers=ADMIN):
    return client.post("/api/v1/assistant/message",
                       json={"message": message}, headers=headers)


def test_help_and_no_external_calls(client):
    r = ask(client, "help")
    assert r.status_code == 200
    data = r.get_json()["data"]
    assert data["intent"] == "help"
    assert data["external_calls"] is False


def test_apply_leave_creates_pending_request(client):
    r = ask(client, "apply casual leave tomorrow for family function")
    assert r.status_code == 201
    data = r.get_json()["data"]
    assert data["intent"] == "leave_applied"
    assert data["card"]["status"] == "pending"
    assert data["card"]["type"] == "Casual leave"


def test_apply_leave_clarifies_missing_slots(client):
    r = ask(client, "I need to take leave")
    assert r.status_code == 200
    data = r.get_json()["data"]
    assert data["intent"] == "leave_clarify"
    assert "leave type" in data["card"]["missing"]


def test_leave_balance_and_employee_lookup(client):
    r = ask(client, "what is my leave balance?")
    assert r.get_json()["data"]["card"]["balance"] == 0  # no seeded balance
    r = ask(client, "Satheesh email")
    assert "not" in r.get_json()["data"]["reply"].lower()  # email not set, never invented


def test_payroll_summary_and_rbac_refusal(client):
    client.put("/api/v1/employees/emp-004/salary", headers=ADMIN,
               json={"gross_monthly": 100000})
    r = ask(client, "payroll net for Satheesh")
    data = r.get_json()["data"]
    assert data["intent"] == "payroll_summary"
    assert data["card"]["net"] > 0
    # Own payslip allowed for employee; CEO salary refused confidential.
    r = ask(client, "my payslip", headers=EMPLOYEE)
    assert r.status_code == 200
    r = ask(client, "what is Karthik Raja salary", headers=EMPLOYEE)
    assert r.status_code == 403
    assert r.get_json()["data"]["intent"] == "confidential_refused"
    assert "150,000" not in r.get_json()["data"]["reply"]
    # Finance can see others' salary.
    r = ask(client, "payroll net for Satheesh",
            headers={"X-Actor-Id": "emp-005", "X-Actor-Role": "finance"})
    assert r.status_code == 200
    # PAN/bank never disclosed in chat.
    r = ask(client, "Satheesh PAN number")
    assert r.status_code == 403


def test_pending_and_attendance(client):
    ask(client, "apply sick leave tomorrow")
    r = ask(client, "pending approvals")
    assert r.get_json()["data"]["card"]["leaves"]
    r = ask(client, "attendance today")
    assert r.get_json()["data"]["intent"] == "attendance_today"


def test_unknown_and_empty(client):
    r = ask(client, "tell me a joke about rockets")
    assert r.get_json()["data"]["intent"] == "unknown"
    r = client.post("/api/v1/assistant/message", json={}, headers=ADMIN)
    assert r.status_code == 400


def test_connector_permission_flow(client):
    # Not enabled yet.
    r = ask(client, "EasyBillz revenue today")
    assert r.get_json()["data"]["intent"] == "connector_disabled"
    # Admin enables + grants employee role.
    r = client.put("/api/v1/connectors/easybillz",
                   json={"enabled": True, "allowed_roles": ["super_admin", "employee"],
                         "api_key": "demo-secret-key-9999"},
                   headers=ADMIN)
    assert r.status_code == 200
    assert r.get_json()["data"]["api_key_masked"].endswith("9999")
    assert "demo-secret" not in str(r.get_json())
    # Employee without grant on another connector is refused.
    client.put("/api/v1/connectors/trivon", json={"enabled": True}, headers=ADMIN)
    r = ask(client, "Trivon occupancy", headers=EMPLOYEE)
    assert r.status_code == 403
    # Granted employee: connected but no synced data yet — honest empty answer.
    r = ask(client, "EasyBillz revenue today", headers=EMPLOYEE)
    assert r.status_code == 200
    assert "no data" in r.get_json()["data"]["reply"].lower()
