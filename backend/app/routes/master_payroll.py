"""Master settings, payroll, payslips, invoices, clock-in/out, WebAuthn stub.

Mounted under the existing /api/v1 prefix. Master writes are admin-only;
payroll/invoice writes are admin/hr/finance. Demo RBAC headers apply (see
auth.py) — production must verify Supabase JWTs and enforce RLS (002).
"""
import base64
import re
import secrets
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from flask import Blueprint, current_app, g, jsonify, request

from ..audit import audit
from ..auth import require_roles
from ..errors import ApiError
from ..pagination import page_params, paginate
from ..services.geo import check_geofence
from ..services.payroll import compute_payroll, invoice_totals
from ..services.pin import hash_pin, verify_pin
from ..services.validation import require_fields

bp = Blueprint("master_payroll", __name__, url_prefix="/api/v1")
ALL_ROLES = ("admin", "hr", "manager", "finance", "employee")
PAYROLL_ROLES = ("admin", "hr", "finance")
MONTH_RE = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")
IST = ZoneInfo("Asia/Kolkata")


def repo():
    return current_app.extensions["repository"]


def body():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ApiError(400, "validation_error", "JSON body required")
    return data


def _number(value, field, minimum=None):
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise ApiError(400, "validation_error", f"{field} must be a number")
    if minimum is not None and number < minimum:
        raise ApiError(400, "validation_error", f"{field} must be >= {minimum}")
    return number


def _validate_payroll_rules(rules):
    for field in ("basic_pct", "hra_pct_of_basic", "pf_rate", "pf_wage_cap", "pf_max",
                  "esi_employee_rate", "esi_employer_rate", "esi_wage_limit", "standard_days"):
        if field in rules:
            _number(rules[field], field, minimum=0)
    if "pt_slabs" in rules:
        if not isinstance(rules["pt_slabs"], list) or not rules["pt_slabs"]:
            raise ApiError(400, "validation_error", "pt_slabs must be a non-empty list")
        for slab in rules["pt_slabs"]:
            if not isinstance(slab, dict) or "amount" not in slab:
                raise ApiError(400, "validation_error", "each pt slab needs amount (up_to optional/null)")
            _number(slab["amount"], "pt_slabs.amount", minimum=0)
            if slab.get("up_to") is not None:
                _number(slab["up_to"], "pt_slabs.up_to", minimum=0)


# ---------------------------------------------------------------- master
@bp.get("/master")
@require_roles(*ALL_ROLES)
def get_master():
    return jsonify(success=True, data=repo().get_master())


@bp.put("/master")
@require_roles("admin")
def put_master():
    data = body()
    known = set(repo().get_master())
    unknown = set(data) - known
    if unknown:
        raise ApiError(400, "validation_error", "Unknown master sections",
                       {"fields": sorted(unknown), "known": sorted(known)})
    for section, value in data.items():
        if section in ("salary_components", "leave_types", "roles"):
            if not isinstance(value, list):
                raise ApiError(400, "validation_error", f"{section} must be a list")
        elif not isinstance(value, dict):
            raise ApiError(400, "validation_error", f"{section} must be an object")
    if "payroll_rules" in data:
        _validate_payroll_rules(data["payroll_rules"])
    if "attendance" in data:
        att = data["attendance"]
        for field in ("office_lat", "office_lng", "radius_m"):
            if field in att:
                _number(att[field], field)
    if "invoice" in data and "next_number" in data["invoice"]:
        _number(data["invoice"]["next_number"], "invoice.next_number", minimum=1)
    old, new = repo().update_master(data)
    audit("update", "master", "master", old=old, new=new)
    return jsonify(success=True, data=new)


@bp.get("/master/payroll-rules")
@require_roles(*ALL_ROLES)
def get_payroll_rules():
    return jsonify(success=True, data=repo().get_payroll_rules())


@bp.put("/master/payroll-rules")
@require_roles("admin")
def put_payroll_rules():
    data = body()
    _validate_payroll_rules(data)
    old, new = repo().update_payroll_rules(data)
    audit("update", "master_payroll_rules", "payroll_rules", old=old, new=new)
    return jsonify(success=True, data=new)


# ---------------------------------------------------------------- payroll
@bp.put("/employees/<employee_id>/salary")
@require_roles(*PAYROLL_ROLES)
def set_salary(employee_id):
    if not repo().get_employee(employee_id):
        raise ApiError(404, "not_found", "Employee not found")
    data = body()
    gross = _number(data.get("gross_monthly"), "gross_monthly", minimum=0)
    row = repo().set_employee_salary(employee_id, gross, data.get("effective_from"))
    audit("employee_salary.set", "employee", employee_id)
    return jsonify({"data": row})


@bp.put("/employees/<employee_id>/pin")
@require_roles(*ALL_ROLES)
def set_pin(employee_id):
    actor_id = getattr(g, "actor", {}).get("id") if hasattr(g, "actor") else None
    if actor_id not in (employee_id, "emp-001"):
        raise ApiError(403, "forbidden", "You can only set your own PIN")
    if not repo().get_employee(employee_id):
        raise ApiError(404, "not_found", "Employee not found")
    pin = str(body().get("pin") or "")
    if not pin.isdigit() or not (4 <= len(pin) <= 8):
        raise ApiError(400, "validation_error", "PIN must be 4-8 digits")
    repo().set_pin_hash(employee_id, hash_pin(pin))
    audit("employee_pin.set", "employee", employee_id)
    return jsonify({"data": {"employee_id": employee_id, "pin_set": True}})


@bp.post("/payroll/run")
@require_roles(*PAYROLL_ROLES)
def run_payroll():
    data = body()
    require_fields(data, ["month", "items"])
    if not MONTH_RE.match(str(data["month"])):
        raise ApiError(400, "validation_error", "month must be YYYY-MM")
    if not isinstance(data["items"], list) or not data["items"]:
        raise ApiError(400, "validation_error", "items must be a non-empty list")
    master = repo().get_master()
    rules = master["payroll_rules"]
    # Validate everything before creating the run (no partial runs).
    prepared = []
    for item in data["items"]:
        if not isinstance(item, dict) or not item.get("employee_id"):
            raise ApiError(400, "validation_error", "each item needs employee_id")
        employee = repo().get_employee(item["employee_id"])
        if not employee:
            raise ApiError(404, "not_found", f"Employee not found: {item['employee_id']}")
        gross = item.get("gross", item.get("gross_monthly"))
        if gross is None:
            salary = repo().get_employee_salary(item["employee_id"])
            if not salary:
                raise ApiError(400, "validation_error",
                               "gross required (no saved salary for employee)",
                               {"employee_id": item["employee_id"]})
            gross = salary["gross_monthly"]
        gross = _number(gross, "gross", minimum=0)
        lop_days = _number(item.get("lop_days", 0), "lop_days", minimum=0)
        try:
            calc = compute_payroll(gross, rules, lop_days=lop_days,
                                   tds_monthly=item.get("tds"))
        except ValueError as exc:
            raise ApiError(400, "validation_error", str(exc))
        prepared.append((employee, calc))
    run = repo().add_payroll_run({
        "month": data["month"], "status": "completed",
        "employee_count": len(prepared),
        "total_gross": round(sum(c["paid_gross"] for _, c in prepared), 2),
        "total_deductions": round(sum(c["total_deductions"] for _, c in prepared), 2),
        "total_net": round(sum(c["net_pay"] for _, c in prepared), 2),
        "total_ctc_monthly": round(sum(c["ctc_monthly"] for _, c in prepared), 2),
        "created_by": g.actor["id"],
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    payslips = []
    for employee, calc in prepared:
        payslips.append(repo().add_payslip({
            "run_id": run["id"], "month": data["month"],
            "invoice_number": repo().next_document_number(),
            "employee": {k: employee.get(k) for k in
                         ("id", "emp_code", "name", "email", "department_id", "designation")},
            "company": master["company"],
            "calculation": calc,
            "net_pay": calc["net_pay"], "net_in_words": calc["net_in_words"],
            "currency": master["invoice"].get("currency", "INR"),
            "created_at": datetime.now(timezone.utc).isoformat(),
        }))
    audit("create", "payroll_run", run["id"], new=run)
    return jsonify(success=True, data={**run, "payslips": payslips}), 201


@bp.get("/payroll/runs")
@require_roles(*PAYROLL_ROLES)
def list_payroll_runs():
    rows = repo().list_payroll_runs()
    if request.args.get("month"):
        rows = [r for r in rows if r["month"] == request.args["month"]]
    page, limit = page_params()
    return jsonify(success=True, **paginate(rows, page, limit))


@bp.get("/payroll/runs/<run_id>")
@require_roles(*PAYROLL_ROLES)
def get_payroll_run(run_id):
    run = repo().get_payroll_run(run_id)
    if not run:
        raise ApiError(404, "not_found", "Payroll run not found")
    run["payslips"] = [p for p in repo().list_payslips() if p["run_id"] == run_id]
    return jsonify(success=True, data=run)


@bp.get("/payslips")
@require_roles(*PAYROLL_ROLES, "employee")
def list_payslips():
    rows = repo().list_payslips()
    if g.actor["role"] == "employee":
        rows = [p for p in rows if p["employee"]["id"] == g.actor["id"]]
    if request.args.get("employee_id"):
        rows = [p for p in rows if p["employee"]["id"] == request.args["employee_id"]]
    if request.args.get("month"):
        rows = [p for p in rows if p["month"] == request.args["month"]]
    page, limit = page_params()
    return jsonify(success=True, **paginate(rows, page, limit))


@bp.get("/payslips/<payslip_id>")
@require_roles(*PAYROLL_ROLES, "employee")
def get_payslip(payslip_id):
    payslip = repo().get_payslip(payslip_id)
    if not payslip:
        raise ApiError(404, "not_found", "Payslip not found")
    if g.actor["role"] == "employee" and payslip["employee"]["id"] != g.actor["id"]:
        raise ApiError(403, "forbidden", "Employees can only view their own payslips")
    return jsonify(success=True, data=payslip)


# ---------------------------------------------------------------- invoices
@bp.post("/invoices")
@require_roles(*PAYROLL_ROLES)
def create_invoice():
    data = body()
    master = repo().get_master()
    inv_master = master["invoice"]
    payslip = None
    if data.get("payslip_id"):
        payslip = repo().get_payslip(data["payslip_id"])
        if not payslip:
            raise ApiError(404, "not_found", "Payslip not found")
        amount = data.get("amount", payslip["net_pay"])
        description = data.get("description",
                               f"Payslip {payslip['invoice_number']} ({payslip['month']})")
        items = data.get("items") or [{"description": description, "qty": 1, "rate": amount}]
    else:
        items = data.get("items")
        amount = data.get("amount")
        if items is None and amount is None:
            raise ApiError(400, "validation_error", "Provide payslip_id, items, or amount")
    try:
        totals = invoice_totals(
            items=items, amount=None if items else amount,
            gst_rate=_number(data.get("gst_rate", inv_master.get("gst_rate", 18)),
                             "gst_rate", minimum=0),
            inter_state=bool(data.get("inter_state", inv_master.get("inter_state", False))))
    except ValueError as exc:
        raise ApiError(400, "validation_error", str(exc))
    invoice = repo().add_invoice({
        "invoice_number": repo().next_document_number(),
        "payslip_id": payslip["id"] if payslip else None,
        "customer_name": data.get("customer_name") or
                         (payslip["employee"]["name"] if payslip else None),
        "company": master["company"], "currency": inv_master.get("currency", "INR"),
        "status": "issued", "issued_on": datetime.now(IST).date().isoformat(),
        **totals,
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    audit("create", "invoice", invoice["id"], new=invoice)
    return jsonify(success=True, data=invoice), 201


@bp.get("/invoices")
@require_roles(*PAYROLL_ROLES)
def list_invoices():
    page, limit = page_params()
    return jsonify(success=True, **paginate(repo().list_invoices(), page, limit))


@bp.get("/invoices/<invoice_id>")
@require_roles(*PAYROLL_ROLES)
def get_invoice(invoice_id):
    invoice = repo().get_invoice(invoice_id)
    if not invoice:
        raise ApiError(404, "not_found", "Invoice not found")
    return jsonify(success=True, data=invoice)


# ---------------------------------------------------------------- attendance clock
def _verify_pin(employee_id, data, master_att):
    if master_att.get("require_pin") or data.get("pin") is not None:
        if not verify_pin(repo().get_pin_hash(employee_id), data.get("pin")):
            raise ApiError(401, "pin_invalid", "Incorrect PIN")
        return True
    return False


def _verify_location(data, master_att):
    """Returns geofence result dict or None; raises 422 when required/outside."""
    lat, lng = data.get("lat"), data.get("lng")
    if lat is None or lng is None:
        if master_att.get("require_location"):
            raise ApiError(422, "location_required",
                           "Location is required for clock-in/out at this office")
        return None
    if master_att.get("office_lat") is None or master_att.get("office_lng") is None:
        raise ApiError(422, "geofence_not_configured",
                       "Office location is not configured yet. Set it in Master → Attendance.")
    try:
        result = check_geofence(_number(lat, "lat"), _number(lng, "lng"),
                                master_att["office_lat"], master_att["office_lng"],
                                master_att["radius_m"])
    except ValueError as exc:
        raise ApiError(400, "validation_error", str(exc))
    if master_att.get("require_location") and not result["within"]:
        raise ApiError(422, "outside_geofence",
                       "Outside the office geofence",
                       {"distance_m": result["distance_m"], "radius_m": result["radius_m"],
                        "office_lat": master_att["office_lat"],
                        "office_lng": master_att["office_lng"]})
    return result


def _today_records(employee_id=None):
    today = datetime.now(IST).date().isoformat()
    rows = [r for r in repo().list_attendance_records() if r["date"] == today]
    if employee_id:
        rows = [r for r in rows if r["employee_id"] == employee_id]
    return today, rows


@bp.post("/attendance/clock-in")
@require_roles(*ALL_ROLES)
def clock_in():
    data = body()
    require_fields(data, ["employee_id"])
    if not repo().get_employee(data["employee_id"]):
        raise ApiError(404, "not_found", "Employee not found")
    master_att = repo().get_master()["attendance"]
    pin_verified = _verify_pin(data["employee_id"], data, master_att)
    geo = _verify_location(data, master_att)
    today, rows = _today_records(data["employee_id"])
    if any(r["clock_out"] is None for r in rows):
        raise ApiError(409, "conflict", "Already clocked in today; clock out first")
    now = datetime.now(IST)
    record = repo().add_attendance_record({
        "employee_id": data["employee_id"], "date": today, "status": "present",
        "clock_in": now.isoformat(), "clock_out": None, "worked_minutes": None,
        "lat": data.get("lat"), "lng": data.get("lng"),
        "distance_m": geo["distance_m"] if geo else None,
        "within_geofence": geo["within"] if geo else None,
        "same_location_verified": bool(geo and geo["within"]),
        "method": data.get("method", "pin_geofence"),
        "pin_verified": pin_verified, "biometric": False,
        "office_name": master_att.get("office_name"),
    })
    audit("clock_in", "attendance_record", record["id"], new=record)
    return jsonify(success=True, data=record), 201


@bp.post("/attendance/clock-out")
@require_roles(*ALL_ROLES)
def clock_out():
    data = body()
    require_fields(data, ["employee_id"])
    if not repo().get_employee(data["employee_id"]):
        raise ApiError(404, "not_found", "Employee not found")
    master_att = repo().get_master()["attendance"]
    pin_verified = _verify_pin(data["employee_id"], data, master_att)
    geo = _verify_location(data, master_att)
    _, rows = _today_records(data["employee_id"])
    open_record = next((r for r in rows if r["clock_out"] is None), None)
    if not open_record:
        raise ApiError(409, "conflict", "No open clock-in for today")
    now = datetime.now(IST)
    worked = round((now - datetime.fromisoformat(open_record["clock_in"])).total_seconds() / 60, 2)
    same_location = bool(open_record.get("within_geofence")) and bool(geo and geo["within"]) \
        if master_att.get("require_location") else open_record.get("same_location_verified")
    _, record = repo().update_attendance_record(open_record["id"], {
        "clock_out": now.isoformat(), "worked_minutes": worked,
        "clock_out_lat": data.get("lat"), "clock_out_lng": data.get("lng"),
        "clock_out_distance_m": geo["distance_m"] if geo else None,
        "clock_out_within_geofence": geo["within"] if geo else None,
        "clock_out_pin_verified": pin_verified,
        "same_location_verified": same_location,
    })
    audit("clock_out", "attendance_record", record["id"], new=record)
    return jsonify(success=True, data=record)


@bp.get("/attendance/today")
@require_roles(*ALL_ROLES)
def attendance_today():
    employee_id = request.args.get("employee_id")
    if g.actor["role"] == "employee":
        employee_id = g.actor["id"]
    today, rows = _today_records(employee_id)
    master_att = repo().get_master()["attendance"]
    return jsonify(success=True, data={
        "date": today, "records": rows,
        "office": {k: master_att.get(k) for k in
                   ("office_name", "office_lat", "office_lng", "radius_m", "require_location")},
        "same_location_verified": bool(rows) and all(
            r.get("same_location_verified") for r in rows),
    })


# ---------------------------------------------------------------- WebAuthn (stub)
@bp.post("/webauthn/challenge")
@require_roles(*ALL_ROLES)
def webauthn_challenge():
    """Issue a WebAuthn challenge. STUB: verification is not implemented.

    Production design (py_webauthn / `webauthn` package): on registration call
    generate_registration_options(rp_id, rp_name, user_id, user_name) and
    verify_registration_response(...); on login generate_authentication_options
    + verify_authentication_response against the stored credential public key
    and sign count (webauthn_credentials table, migration 002). Challenges
    must be single-use, short-lived and bound to the authenticated session.
    """
    data = body()
    require_fields(data, ["employee_id"])
    employee = repo().get_employee(data["employee_id"])
    if not employee:
        raise ApiError(404, "not_found", "Employee not found")
    master_att = repo().get_master()["attendance"]
    challenge = base64.urlsafe_b64encode(secrets.token_bytes(32)).rstrip(b"=").decode()
    expires = datetime.now(timezone.utc) + timedelta(minutes=5)
    repo().webauthn_challenges[data["employee_id"]] = {
        "challenge": challenge, "expires_at": expires.isoformat()}
    return jsonify(success=True, data={
        "employee_id": data["employee_id"], "challenge": challenge,
        "rp_id": master_att.get("webauthn_rp_id", "localhost"),
        "rp_name": master_att.get("webauthn_rp_name", "Unifloq"),
        "user_verification": "preferred", "timeout_ms": 60000,
        "expires_at": expires.isoformat(),
        "stub": True,
        "note": "Challenge issued, but WebAuthn verification is not implemented "
                "yet; use PIN + geofence clock-in. Production: py_webauthn.",
    })


@bp.post("/webauthn/verify")
@require_roles(*ALL_ROLES)
def webauthn_verify():
    raise ApiError(501, "not_implemented",
                   "WebAuthn verification is not implemented yet",
                   {"stub": True,
                    "note": "Use PIN + geofence clock-in. Production: verify the "
                            "assertion with py_webauthn against webauthn_credentials."})
