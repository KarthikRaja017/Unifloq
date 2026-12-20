def test_health(client):
    r = client.get("/api/v1/health"); assert r.status_code == 200
    assert r.get_json()["data"]["mode"] == "demo-in-memory"
def test_employee_create_and_duplicate_code(client, hr_headers):
    payload = {"emp_code": "ORY-010", "name": "Test User", "email": "test@orynez.example",
               "department_id": "dept-eng", "designation": "Developer", "pan": "ABCDE1234F"}
    r = client.post("/api/v1/employees", json=payload, headers=hr_headers); assert r.status_code == 201
    r2 = client.post("/api/v1/employees", json={**payload, "email": "other@orynez.example"}, headers=hr_headers)
    assert r2.status_code == 409 and r2.get_json()["error"]["code"] == "conflict"
def test_employee_invalid_pan_and_rbac(client, hr_headers):
    payload = {"emp_code": "ORY-011", "name": "Bad Pan", "email": "bad@orynez.example",
               "department_id": "dept-eng", "designation": "Developer", "pan": "BAD"}
    assert client.post("/api/v1/employees", json=payload, headers=hr_headers).status_code == 400
    assert client.post("/api/v1/employees", json=payload,
        headers={"X-Actor-Id": "emp-003", "X-Actor-Role": "employee"}).status_code == 403
def test_pagination_shape(client, hr_headers):
    body = client.get("/api/v1/employees?page=1&limit=1", headers=hr_headers).get_json()
    assert body["success"] is True and body["limit"] == 1 and body["total"] >= 2 and body["has_next"] is True
def test_leave_overlap_balance_and_self_approval(client, hr_headers):
    client.patch("/api/v1/employees/emp-003", json={"leave_balance": 15}, headers=hr_headers)
    payload = {"employee_id": "emp-003", "leave_type": "casual", "start_date": "2026-12-22", "end_date": "2026-12-24"}
    r = client.post("/api/v1/leaves", json=payload, headers=hr_headers); assert r.status_code == 201
    leave_id = r.get_json()["data"]["id"]
    overlap = client.post("/api/v1/leaves", json={**payload, "start_date": "2026-12-24", "end_date": "2026-12-25"}, headers=hr_headers)
    assert overlap.status_code == 409
    too_much = client.post("/api/v1/leaves", json={**payload, "start_date": "2027-01-01", "end_date": "2027-02-01"}, headers=hr_headers)
    assert too_much.status_code == 409
    self_approve = client.post(f"/api/v1/leaves/{leave_id}/decision", json={"decision": "approved"},
        headers={"X-Actor-Id": "emp-003", "X-Actor-Role": "manager"})
    assert self_approve.status_code == 403
    approved = client.post(f"/api/v1/leaves/{leave_id}/decision", json={"decision": "approved"}, headers=hr_headers)
    assert approved.status_code == 200 and approved.get_json()["data"]["status"] == "approved"
def test_attendance_duplicate(client, hr_headers):
    payload = {"employee_id": "emp-003", "date": "2026-12-20", "status": "remote"}
    assert client.post("/api/v1/attendance", json=payload, headers=hr_headers).status_code == 201
    assert client.post("/api/v1/attendance", json=payload, headers=hr_headers).status_code == 409
def test_standard_error_shape(client):
    body = client.get("/api/v1/employees/missing").get_json()
    assert body["success"] is False and set(body["error"]) == {"code", "message", "details"}
