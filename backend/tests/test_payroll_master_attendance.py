"""Payroll engine, master settings, invoices, geofence/PIN attendance."""
import pytest

from app.services.geo import check_geofence, haversine_m
from app.services.payroll import amount_in_words, compute_payroll, invoice_totals
from app.services.pin import hash_pin, verify_pin

ADMIN = {"X-Actor-Id": "emp-001", "X-Actor-Role": "admin"}

import pytest
@pytest.fixture(autouse=True)
def _setup(client):
    # No seeded demo data: configure office, PIN and salary via real APIs.
    client.put("/api/v1/master", headers=ADMIN, json={"attendance": {
        "office_name": "Test Office", "office_lat": 13.0827, "office_lng": 80.2707}})
    client.put("/api/v1/employees/emp-003/pin",
               headers={"X-Actor-Id": "emp-003", "X-Actor-Role": "employee"},
               json={"pin": "1234"})
    client.put("/api/v1/employees/emp-003/salary", headers=ADMIN,
               json={"gross_monthly": 100000, "effective_from": "2026-12-01"})
EMPLOYEE = {"X-Actor-Id": "emp-003", "X-Actor-Role": "employee"}
OFFICE = {"lat": 13.0827, "lng": 80.2707}          # master default office
FAR = {"lat": 13.0900, "lng": 80.2707}             # ~812 m north of office


# --------------------------------------------------------------- engine
def test_pf_capped_at_1800_and_wage_cap():
    calc = compute_payroll(100000)  # basic 50000, PF wage capped at 15000
    assert calc["earnings"] == {"basic": 50000, "hra": 20000, "special_allowance": 30000}
    assert calc["deductions"]["pf"] == 1800
    assert calc["employer"]["pf"] == 1800
    assert compute_payroll(20000)["deductions"]["pf"] == 1200  # 12% of basic 10000


def test_esi_threshold():
    at_limit = compute_payroll(21000)
    assert at_limit["esi_applicable"] is True
    assert at_limit["deductions"]["esi"] == 157.50          # 0.75%
    assert at_limit["employer"]["esi"] == 682.50            # 3.25%
    above = compute_payroll(21001)
    assert above["esi_applicable"] is False
    assert above["deductions"]["esi"] == 0 and above["employer"]["esi"] == 0


def test_professional_tax_slabs():
    assert compute_payroll(21000)["deductions"]["professional_tax"] == 0
    assert compute_payroll(25000)["deductions"]["professional_tax"] == 17
    assert compute_payroll(50000)["deductions"]["professional_tax"] == 85
    assert compute_payroll(100000)["deductions"]["professional_tax"] == 183


def test_tds_new_regime_and_rebate():
    assert compute_payroll(50000)["deductions"]["tds"] == 0       # 87A rebate
    # 12,00,000 - 75,000 std ded = 11,25,000 taxable -> 68,750 + 4% cess = 71,500/yr
    assert compute_payroll(100000)["deductions"]["tds"] == 5958.33
    assert compute_payroll(100000, tds_monthly=5000)["deductions"]["tds"] == 5000


def test_lop_prorata_and_net():
    calc = compute_payroll(60000, lop_days=3)  # 27/30 paid
    assert calc["paid_gross"] == 54000 and calc["lop_deduction"] == 6000
    assert calc["earnings"]["basic"] == 27000
    assert calc["net_pay"] == 54000 - calc["total_deductions"] == 52115
    with pytest.raises(ValueError):
        compute_payroll(60000, lop_days=31)


def test_net_ctc_and_words():
    calc = compute_payroll(18000)
    assert calc["net_pay"] == 16785  # 18000 - PF 1080 - ESI 135
    assert calc["ctc_monthly"] == 18000 + 1080 + 585  # + employer PF/ESI
    assert amount_in_words(123456.50) == (
        "Rupees One Lakh Twenty Three Thousand Four Hundred Fifty Six "
        "and Fifty Paise Only")
    assert amount_in_words(10000000) == "Rupees One Crore Only"
    assert calc["net_in_words"].endswith("Only")


def test_invoice_gst_totals():
    intra = invoice_totals(amount=10000, gst_rate=18)
    assert (intra["cgst"], intra["sgst"], intra["igst"], intra["total"]) == (900, 900, 0, 11800)
    inter = invoice_totals(items=[{"description": "Dev", "qty": 2, "rate": 5000}],
                           gst_rate=18, inter_state=True)
    assert (inter["subtotal"], inter["igst"], inter["total"]) == (10000, 1800, 11800)


def test_geo_and_pin_units():
    assert haversine_m(OFFICE["lat"], OFFICE["lng"], OFFICE["lat"], OFFICE["lng"]) == 0
    assert check_geofence(**OFFICE, office_lat=OFFICE["lat"], office_lng=OFFICE["lng"],
                          radius_m=200)["within"] is True
    far = check_geofence(**FAR, office_lat=OFFICE["lat"], office_lng=OFFICE["lng"], radius_m=200)
    assert far["within"] is False and far["distance_m"] > 800
    hashed = hash_pin("1234")
    assert hashed != "1234" and verify_pin(hashed, "1234") and not verify_pin(hashed, "0000")


# --------------------------------------------------------------- API: master + payroll
def _run(client, gross=100000, employee_id="emp-003", **extra):
    return client.post("/api/v1/payroll/run", headers=ADMIN,
                       json={"month": "2026-12",
                             "items": [{"employee_id": employee_id, "gross": gross, **extra}]})


def test_master_get_and_admin_only_write(client):
    master = client.get("/api/v1/master", headers=EMPLOYEE).get_json()["data"]
    assert master["company"]["name"] == "Orynez"
    assert master["payroll_rules"]["pf_rate"] == 12
    assert master["attendance"]["radius_m"] == 200
    assert master["invoice"]["prefix"] == "INV"
    denied = client.put("/api/v1/master", headers=EMPLOYEE, json={"company": {"name": "X"}})
    assert denied.status_code == 403
    bad = client.put("/api/v1/master", headers=ADMIN, json={"nope": {}})
    assert bad.status_code == 400


def test_master_pf_rate_change_changes_payslip(client):
    before = _run(client).get_json()["data"]["payslips"][0]
    assert before["calculation"]["deductions"]["pf"] == 1800
    r = client.put("/api/v1/master/payroll-rules", headers=ADMIN,
                   json={"pf_rate": 10, "pf_max": 1500})
    assert r.status_code == 200 and r.get_json()["data"]["pf_rate"] == 10
    after = _run(client).get_json()["data"]["payslips"][0]
    assert after["calculation"]["deductions"]["pf"] == 1500  # 10% of capped 15000
    assert after["net_pay"] == before["net_pay"] + 300
    assert client.put("/api/v1/master/payroll-rules", headers=EMPLOYEE,
                      json={"pf_rate": 1}).status_code == 403


def test_payroll_run_payslip_document_and_rbac(client):
    r = _run(client, lop_days=0)
    assert r.status_code == 201
    run = r.get_json()["data"]
    assert run["total_net"] == run["payslips"][0]["net_pay"]
    payslip = run["payslips"][0]
    assert payslip["invoice_number"] == "INV-0001"
    assert payslip["net_in_words"].startswith("Rupees ")
    fetched = client.get(f"/api/v1/payslips/{payslip['id']}", headers=EMPLOYEE)
    assert fetched.status_code == 200  # own payslip
    other = client.get(f"/api/v1/payslips/{payslip['id']}",
                       headers={"X-Actor-Id": "emp-001", "X-Actor-Role": "employee"})
    assert other.status_code == 403
    runs = client.get("/api/v1/payroll/runs", headers=ADMIN).get_json()
    assert runs["total"] == 1 and runs["data"][0]["month"] == "2026-12"
    assert client.post("/api/v1/payroll/run", headers=EMPLOYEE,
                       json={"month": "2026-12", "items": []}).status_code == 403
    assert client.post("/api/v1/payroll/run", headers=ADMIN,
                       json={"month": "Dec", "items": [{"employee_id": "emp-003"}]}
                       ).status_code == 400
    # Saved-salary fallback when gross omitted.
    saved = client.post("/api/v1/payroll/run", headers=ADMIN,
                        json={"month": "2027-01", "items": [{"employee_id": "emp-003"}]})
    assert saved.status_code == 201
    assert saved.get_json()["data"]["payslips"][0]["calculation"]["gross_monthly"] == 100000


def test_invoice_prefix_change_and_gst(client):
    client.put("/api/v1/master", headers=ADMIN,
               json={"invoice": {"prefix": "ORY", "next_number": 7, "gst_rate": 18}})
    r = client.post("/api/v1/invoices", headers=ADMIN,
                    json={"amount": 10000, "customer_name": "Client"})
    assert r.status_code == 201
    invoice = r.get_json()["data"]
    assert invoice["invoice_number"] == "ORY-0007"
    assert (invoice["cgst"], invoice["sgst"], invoice["total"]) == (900, 900, 11800)
    # From a payslip: amount defaults to net pay, counter keeps advancing.
    payslip = _run(client).get_json()["data"]["payslips"][0]
    from_payslip = client.post("/api/v1/invoices", headers=ADMIN,
                               json={"payslip_id": payslip["id"]}).get_json()["data"]
    assert from_payslip["subtotal"] == payslip["net_pay"]
    assert from_payslip["invoice_number"] != invoice["invoice_number"]


# --------------------------------------------------------------- API: attendance
def test_clock_in_out_flow_inside_geofence(client):
    r = client.post("/api/v1/attendance/clock-in", headers=EMPLOYEE,
                    json={"employee_id": "emp-003", "pin": "1234", **OFFICE})
    assert r.status_code == 201
    record = r.get_json()["data"]
    assert record["pin_verified"] is True and record["within_geofence"] is True
    assert record["distance_m"] == 0 and record["same_location_verified"] is True
    dup = client.post("/api/v1/attendance/clock-in", headers=EMPLOYEE,
                      json={"employee_id": "emp-003", "pin": "1234", **OFFICE})
    assert dup.status_code == 409
    today = client.get("/api/v1/attendance/today?employee_id=emp-003",
                       headers=ADMIN).get_json()["data"]
    assert today["same_location_verified"] is True and len(today["records"]) == 1
    out = client.post("/api/v1/attendance/clock-out", headers=EMPLOYEE,
                      json={"employee_id": "emp-003", "pin": "1234", **OFFICE})
    assert out.status_code == 200
    assert out.get_json()["data"]["clock_out"] is not None
    assert out.get_json()["data"]["worked_minutes"] is not None
    again = client.post("/api/v1/attendance/clock-out", headers=EMPLOYEE,
                        json={"employee_id": "emp-003", "pin": "1234", **OFFICE})
    assert again.status_code == 409


def test_clock_in_wrong_pin_and_outside_geofence(client):
    wrong = client.post("/api/v1/attendance/clock-in", headers=EMPLOYEE,
                        json={"employee_id": "emp-003", "pin": "0000", **OFFICE})
    assert wrong.status_code == 401 and wrong.get_json()["error"]["code"] == "pin_invalid"
    outside = client.post("/api/v1/attendance/clock-in", headers=EMPLOYEE,
                          json={"employee_id": "emp-003", "pin": "1234", **FAR})
    assert outside.status_code == 422
    error = outside.get_json()["error"]
    assert error["code"] == "outside_geofence" and error["details"]["distance_m"] > 800
    missing_loc = client.post("/api/v1/attendance/clock-in", headers=EMPLOYEE,
                              json={"employee_id": "emp-003", "pin": "1234"})
    assert missing_loc.status_code == 422
    # Relaxing master require_location lets the same far clock-in through,
    # still recording distance + within_geofence=False.
    client.put("/api/v1/master", headers=ADMIN, json={"attendance": {"require_location": False}})
    relaxed = client.post("/api/v1/attendance/clock-in", headers=EMPLOYEE,
                          json={"employee_id": "emp-003", "pin": "1234", **FAR})
    assert relaxed.status_code == 201
    assert relaxed.get_json()["data"]["within_geofence"] is False


def test_webauthn_stub(client):
    r = client.post("/api/v1/webauthn/challenge", headers=EMPLOYEE,
                    json={"employee_id": "emp-003"})
    assert r.status_code == 200
    data = r.get_json()["data"]
    assert data["challenge"] and data["stub"] is True and "py_webauthn" in data["note"]
    verify = client.post("/api/v1/webauthn/verify", headers=EMPLOYEE,
                         json={"employee_id": "emp-003", "assertion": {}})
    assert verify.status_code == 501
    assert verify.get_json()["error"]["code"] == "not_implemented"
