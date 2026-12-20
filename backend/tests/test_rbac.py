"""RBAC: preset/custom roles, permission enforcement, assignments, audit."""
SUPER = {"X-Actor-Id": "emp-001", "X-Actor-Role": "super_admin"}
ADMIN = {"X-Actor-Id": "emp-001", "X-Actor-Role": "admin"}  # legacy alias
HR = {"X-Actor-Id": "emp-001", "X-Actor-Role": "hr"}
EMPLOYEE = {"X-Actor-Id": "emp-003", "X-Actor-Role": "employee"}


def _create_role(client, name="Auditor", permissions=None, **extra):
    payload = {"name": name, "permissions": permissions or {}, **extra}
    r = client.post("/api/v1/roles", json=payload, headers=SUPER)
    assert r.status_code == 201, r.get_json()
    return r.get_json()["data"]


def test_preset_roles_listed_with_matrix_shape(client):
    body = client.get("/api/v1/roles", headers=SUPER).get_json()
    assert body["success"] is True
    data = body["data"]
    assert data["pages"] == ["dashboard", "employees", "attendance", "leaves",
                             "departments", "payroll", "projects", "chat", "master"]
    assert data["actions"] == ["view", "create", "edit", "delete", "approve", "export"]
    roles = {r["slug"]: r for r in data["roles"]}
    assert {"super_admin", "hr", "finance", "manager", "employee"} <= set(roles)
    assert all(all(row.values()) for row in roles["super_admin"]["permissions"].values())
    assert roles["super_admin"]["is_preset"] and roles["super_admin"]["is_protected"]
    assert roles["hr"]["permissions"]["employees"]["create"] is True
    assert roles["hr"]["permissions"]["master"] == {
        "view": True, "create": False, "edit": False,
        "delete": False, "approve": False, "export": False}
    assert roles["employee"]["permissions"]["master"]["view"] is False
    assert roles["super_admin"]["member_count"] == 1  # emp-001 seed
    # Employee preset has no master/view, so the role list itself is denied.
    denied = client.get("/api/v1/roles", headers=EMPLOYEE)
    assert denied.status_code == 403
    assert denied.get_json()["error"]["details"] == {"page": "master", "action": "view"}


def test_create_custom_role_normalizes_view_and_validates(client):
    role = _create_role(client, permissions={"employees": {"export": True},
                                             "payroll": {"view": True}},
                        colour="#0ea5e9", description="Read-only audit access")
    assert role["is_preset"] is False and role["slug"] == "auditor"
    assert role["colour"] == "#0EA5E9" and role["color"] == "#0EA5E9"
    # export implies view; untouched cells are present and False.
    assert role["permissions"]["employees"]["view"] is True
    assert role["permissions"]["employees"]["edit"] is False
    assert role["permissions"]["chat"]["view"] is False

    dup = client.post("/api/v1/roles", json={"name": "auditor"}, headers=SUPER)
    assert dup.status_code == 409 and dup.get_json()["error"]["code"] == "conflict"
    for payload in ({"name": "Bad Colour", "colour": "blue"},
                    {"name": "Bad Page", "permissions": {"nope": {"view": True}}},
                    {"name": "Bad Action", "permissions": {"chat": {"fly": True}}},
                    {"name": "Bad Value", "permissions": {"chat": {"view": "yes"}}},
                    {"colour": "#123456"},
                    {"name": "Sneaky", "is_preset": True}):
        r = client.post("/api/v1/roles", json=payload, headers=SUPER)
        assert r.status_code == 400, payload
        assert r.get_json()["error"]["code"] == "validation_error"
    # HR has master/view but not master/edit: cannot mutate roles.
    denied = client.post("/api/v1/roles", json={"name": "HR Made"}, headers=HR)
    assert denied.status_code == 403
    assert denied.get_json()["error"]["details"] == {"page": "master", "action": "edit"}


def test_grant_and_revoke_via_patch(client):
    role = _create_role(client, "People Viewer",
                        {"employees": {"view": True}})
    granted = client.patch(f"/api/v1/roles/{role['id']}", headers=SUPER,
                           json={"permissions": {"employees": {"edit": True}}})
    assert granted.status_code == 200
    matrix = granted.get_json()["data"]["permissions"]
    assert matrix["employees"]["edit"] is True and matrix["employees"]["view"] is True

    revoked = client.patch(f"/api/v1/roles/{role['id']}", headers=SUPER,
                           json={"permissions": {"employees": {"edit": False}}})
    matrix = revoked.get_json()["data"]["permissions"]
    assert matrix["employees"]["edit"] is False
    assert matrix["employees"]["view"] is True  # omitted cells unchanged

    # Revoking view while another action is granted re-implies view.
    client.patch(f"/api/v1/roles/{role['id']}", headers=SUPER,
                 json={"permissions": {"employees": {"export": True}}})
    r = client.patch(f"/api/v1/roles/{role['id']}", headers=SUPER,
                     json={"permissions": {"employees": {"view": False}}})
    assert r.get_json()["data"]["permissions"]["employees"]["view"] is True


def test_view_only_role_cannot_edit_create_or_delete(client):
    role = _create_role(client, "People Viewer", {"employees": {"view": True}})
    client.put("/api/v1/employees/emp-003/roles", headers=SUPER,
               json={"role_ids": [role["id"]]})
    actor = {"X-Actor-Id": "emp-003"}  # assignment lookup, no role header

    denied = client.patch("/api/v1/employees/emp-003", headers=actor,
                          json={"designation": "Hacked"})
    assert denied.status_code == 403
    assert denied.get_json()["error"]["details"] == {"page": "employees", "action": "edit"}
    assert client.post("/api/v1/employees", headers=actor, json={}).status_code == 403
    assert client.delete(f"/api/v1/roles/{role['id']}", headers=actor).status_code == 403
    assert client.post("/api/v1/departments", headers=actor,
                       json={"name": "Nope"}).status_code == 403

    # Granting edit on the role immediately unlocks the endpoint.
    client.patch(f"/api/v1/roles/{role['id']}", headers=SUPER,
                 json={"permissions": {"employees": {"edit": True}}})
    ok = client.patch("/api/v1/employees/emp-003", headers=actor,
                      json={"designation": "Senior Developer"})
    assert ok.status_code == 200
    assert ok.get_json()["data"]["designation"] == "Senior Developer"


def test_no_view_role_is_blocked_everywhere(client):
    role = _create_role(client, "No Access", {})
    client.put("/api/v1/employees/emp-003/roles", headers=SUPER,
               json={"role_ids": [role["id"]]})
    actor = {"X-Actor-Id": "emp-003"}
    me = client.get("/api/v1/me/permissions", headers=actor).get_json()["data"]
    assert not any(any(row.values()) for row in me["permissions"].values())
    for method, url in (("get", "/api/v1/roles"),
                        ("post", "/api/v1/departments"),
                        ("patch", "/api/v1/employees/emp-003")):
        r = getattr(client, method)(url, headers=actor, json={})
        assert r.status_code == 403, url
    # No headers at all also fails closed on permission-gated endpoints.
    assert client.post("/api/v1/departments", json={"name": "X"}).status_code == 403


def test_super_admin_bypass_legacy_admin_and_assignment_lookup(client):
    # Header super_admin, legacy "admin", and emp-001's seeded assignment
    # (id header only) can all mutate roles despite no explicit grant check.
    assert client.post("/api/v1/roles", headers=SUPER,
                       json={"name": "By Super"}).status_code == 201
    assert client.post("/api/v1/roles", headers=ADMIN,
                       json={"name": "By Admin"}).status_code == 201
    assert client.post("/api/v1/roles", headers={"X-Actor-Id": "emp-001"},
                       json={"name": "By Assignment"}).status_code == 201
    me = client.get("/api/v1/me/permissions",
                    headers={"X-Actor-Id": "emp-001"}).get_json()["data"]
    assert me["is_super_admin"] is True and me["role_source"] == "assignment"
    assert all(all(row.values()) for row in me["permissions"].values())
    unknown = client.get("/api/v1/me/permissions",
                         headers={"X-Actor-Role": "wizard"})
    assert unknown.status_code == 401


def test_clone_role(client):
    clone = client.post("/api/v1/roles/hr/clone", headers=SUPER, json={})
    assert clone.status_code == 201
    data = clone.get_json()["data"]
    assert data["name"] == "HR copy" and data["is_preset"] is False
    hr = client.get("/api/v1/roles/hr", headers=SUPER).get_json()["data"]
    assert data["permissions"] == hr["permissions"]
    # Editing the clone does not touch the preset; clone is deletable.
    client.patch(f"/api/v1/roles/{data['id']}", headers=SUPER,
                 json={"permissions": {"employees": {"create": False}}})
    hr_after = client.get("/api/v1/roles/hr", headers=SUPER).get_json()["data"]
    assert hr_after["permissions"]["employees"]["create"] is True
    named = client.post("/api/v1/roles/hr/clone", headers=SUPER,
                        json={"name": "People Ops", "colour": "#111111"})
    assert named.status_code == 201
    assert named.get_json()["data"]["slug"] == "people-ops"
    assert client.delete(f"/api/v1/roles/{data['id']}", headers=SUPER).status_code == 200


def test_preset_roles_are_protected(client):
    assert client.delete("/api/v1/roles/hr", headers=SUPER).status_code == 403
    assert client.delete("/api/v1/roles/super_admin", headers=SUPER).status_code == 403
    assert client.patch("/api/v1/roles/super_admin", headers=SUPER,
                        json={"name": "Renamed"}).status_code == 403
    assert client.patch("/api/v1/roles/super_admin", headers=SUPER,
                        json={"permissions": {"master": {"edit": False}}}).status_code == 403
    # Custom roles have full CRUD.
    role = _create_role(client, "Temp Role")
    assert client.delete(f"/api/v1/roles/{role['id']}", headers=SUPER).status_code == 200
    assert client.get(f"/api/v1/roles/{role['id']}", headers=SUPER).status_code == 404


def test_employee_assignment_and_me_permissions(client):
    role = _create_role(client, "Payroll Viewer",
                        {"payroll": {"view": True, "export": True}})
    assigned = client.put("/api/v1/employees/emp-003/roles", headers=SUPER,
                          json={"role_ids": [role["id"], "employee"]})
    assert assigned.status_code == 200
    assert assigned.get_json()["data"]["role_ids"] == [role["id"], "employee"]

    fetched = client.get("/api/v1/employees/emp-003/roles", headers=HR)
    assert fetched.status_code == 200
    assert {r["slug"] for r in fetched.get_json()["data"]["roles"]} == {
        "payroll-viewer", "employee"}

    me = client.get("/api/v1/me/permissions",
                    headers={"X-Actor-Id": "emp-003"}).get_json()["data"]
    assert me["role_source"] == "assignment" and me["is_super_admin"] is False
    assert me["permissions"]["payroll"]["export"] is True   # custom role
    assert me["permissions"]["leaves"]["create"] is True    # employee preset (union)
    assert me["permissions"]["employees"]["edit"] is False

    # Explicit demo role header overrides assignments.
    me_header = client.get("/api/v1/me/permissions", headers=EMPLOYEE).get_json()["data"]
    assert me_header["role_source"] == "header"
    assert me_header["permissions"]["payroll"]["export"] is False

    # Validation + guards.
    bad = client.put("/api/v1/employees/emp-003/roles", headers=SUPER,
                     json={"role_ids": ["role-missing"]})
    assert bad.status_code == 400
    assert bad.get_json()["error"]["details"]["unknown_role_ids"] == ["role-missing"]
    assert client.put("/api/v1/employees/emp-003/roles", headers=HR,
                      json={"role_ids": []}).status_code == 403
    assert client.put("/api/v1/employees/emp-404/roles", headers=SUPER,
                      json={"role_ids": []}).status_code == 404
    last_super = client.put("/api/v1/employees/emp-001/roles", headers=SUPER,
                            json={"role_ids": ["employee"]})
    assert last_super.status_code == 409


def test_me_permissions_for_header_role_and_anonymous(client):
    me = client.get("/api/v1/me/permissions", headers=HR).get_json()["data"]
    assert me["actor_id"] == "emp-001" and me["is_super_admin"] is False
    assert [r["slug"] for r in me["roles"]] == ["hr"]
    assert me["permissions"]["employees"]["create"] is True
    assert me["permissions"]["master"]["edit"] is False

    anon = client.get("/api/v1/me/permissions").get_json()["data"]
    assert anon["roles"] == [] and anon["role_source"] == "none"
    assert not any(any(row.values()) for row in anon["permissions"].values())


def test_existing_endpoints_use_permission_matrix(client, hr_headers):
    # departments/create: HR allowed, employee denied with matrix details.
    assert client.post("/api/v1/departments", headers=hr_headers,
                       json={"name": "Design"}).status_code == 201
    denied = client.post("/api/v1/departments", headers=EMPLOYEE,
                         json={"name": "Legal"})
    assert denied.status_code == 403
    assert denied.get_json()["error"]["details"] == {
        "page": "departments", "action": "create"}
    # finance cannot create employees; manager can approve leaves.
    finance = {"X-Actor-Id": "emp-001", "X-Actor-Role": "finance"}
    assert client.post("/api/v1/employees", headers=finance,
                       json={}).status_code == 403
    client.patch("/api/v1/employees/emp-003", json={"leave_balance": 15}, headers=hr_headers)
    leave = client.post("/api/v1/leaves", headers=hr_headers, json={
        "employee_id": "emp-003", "leave_type": "casual",
        "start_date": "2026-12-22", "end_date": "2026-12-23"})
    leave_id = leave.get_json()["data"]["id"]
    manager = {"X-Actor-Id": "emp-999", "X-Actor-Role": "manager"}
    decided = client.post(f"/api/v1/leaves/{leave_id}/decision", headers=manager,
                          json={"decision": "approved"})
    assert decided.status_code == 200
    assert client.post(f"/api/v1/leaves/{leave_id}/decision", headers=EMPLOYEE,
                       json={"decision": "approved"}).status_code == 403


def test_audit_entries_for_role_lifecycle(client):
    role = _create_role(client, "Audited Role", {"chat": {"view": True}})
    client.patch(f"/api/v1/roles/{role['id']}", headers=SUPER,
                 json={"permissions": {"chat": {"create": True}}})
    clone = client.post(f"/api/v1/roles/{role['id']}/clone", headers=SUPER,
                        json={}).get_json()["data"]
    client.put("/api/v1/employees/emp-003/roles", headers=SUPER,
               json={"role_ids": [clone["id"]]})
    client.delete(f"/api/v1/roles/{role['id']}", headers=SUPER)

    log = client.application.extensions["audit_log"]
    role_entries = [(e["action"], e["entity"]) for e in log]
    assert ("create", "role") in role_entries
    assert ("update", "role") in role_entries
    assert ("clone", "role") in role_entries
    assert ("delete", "role") in role_entries
    assert ("assign", "employee_roles") in role_entries

    update = next(e for e in log if e["action"] == "update" and e["entity"] == "role")
    assert update["old"]["permissions"]["chat"]["create"] is False
    assert update["new"]["permissions"]["chat"]["create"] is True
    assign = next(e for e in log if e["action"] == "assign")
    assert assign["old"]["role_ids"] == ["manager"]  # emp-003 seed
    assert assign["new"]["role_ids"] == [clone["id"]]
    assert all(e["actor"]["id"] == "emp-001" for e in log)
