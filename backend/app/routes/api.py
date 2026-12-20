from flask import Blueprint, current_app, g, jsonify, request
from ..audit import audit
from ..auth import require_permission, require_roles
from ..errors import ApiError
from ..pagination import page_params, paginate
from ..services.validation import parse_date, require_fields, validate_employee, validate_leave
bp = Blueprint("api", __name__, url_prefix="/api/v1")
def repo(): return current_app.extensions["repository"]
def body():
    data = request.get_json(silent=True)
    if not isinstance(data, dict): raise ApiError(400, "validation_error", "JSON body required")
    return data
@bp.get("/health")
def health():
    return jsonify(success=True, data={"service": "unifloq-api", "status": "ok",
        "mode": "supabase" if current_app.extensions.get("supabase") else "demo-in-memory"})
@bp.get("/departments")
@require_roles("admin", "hr", "manager", "finance", "employee")
def list_departments():
    page, limit = page_params(); return jsonify(success=True, **paginate(repo().list_departments(), page, limit))
@bp.post("/departments")
@require_permission("departments", "create")
def create_department():
    data = body(); require_fields(data, ["name"])
    if any(d["name"].lower() == data["name"].lower() for d in repo().list_departments()):
        raise ApiError(409, "conflict", "Department already exists")
    row = repo().add_department({"name": data["name"].strip(), "head": data.get("head")})
    audit("create", "department", row["id"], new=row); return jsonify(success=True, data=row), 201
@bp.get("/employees")
@require_roles("admin", "hr", "manager", "finance", "employee")
def list_employees():
    rows = repo().list_employees(); q = request.args.get("search", "").lower()
    dept, status = request.args.get("department_id"), request.args.get("status")
    if q: rows = [e for e in rows if q in f"{e['name']} {e['emp_code']} {e['designation']}".lower()]
    if dept: rows = [e for e in rows if e["department_id"] == dept]
    if status: rows = [e for e in rows if e["status"] == status]
    rows.sort(key=lambda e: e["name"].lower())
    page, limit = page_params(); return jsonify(success=True, **paginate(rows, page, limit))
@bp.post("/employees")
@require_permission("employees", "create")
def create_employee():
    data = body(); validate_employee(data, repo().list_employees())
    allowed = {k: data.get(k) for k in ["emp_code", "name", "email", "department_id", "designation", "manager_id", "phone", "location", "joined_on"]}
    row = repo().add_employee(allowed); audit("create", "employee", row["id"], new=row)
    return jsonify(success=True, data=row), 201
@bp.get("/employees/<employee_id>")
@require_roles("admin", "hr", "manager", "finance", "employee")
def get_employee(employee_id):
    row = repo().get_employee(employee_id)
    if not row: raise ApiError(404, "not_found", "Employee not found")
    return jsonify(success=True, data=row)
@bp.patch("/employees/<employee_id>")
@require_permission("employees", "edit")
def update_employee(employee_id):
    existing = repo().get_employee(employee_id)
    if not existing: raise ApiError(404, "not_found", "Employee not found")
    data = {**existing, **body()}; validate_employee(data, repo().list_employees(), current_id=employee_id)
    allowed = {k: data.get(k) for k in ["emp_code", "name", "email", "department_id", "designation", "manager_id", "phone", "location", "status", "joined_on", "leave_balance"]}
    old, row = repo().update_employee(employee_id, allowed); audit("update", "employee", employee_id, old=old, new=row)
    return jsonify(success=True, data=row)
@bp.get("/attendance")
@require_roles("admin", "hr", "manager", "employee")
def list_attendance():
    rows = repo().list_attendance()
    if request.args.get("employee_id"): rows = [r for r in rows if r["employee_id"] == request.args["employee_id"]]
    page, limit = page_params(); return jsonify(success=True, **paginate(rows, page, limit))
@bp.post("/attendance")
@require_roles("admin", "hr", "manager", "employee")
def create_attendance():
    data = body(); require_fields(data, ["employee_id", "date", "status"])
    if not repo().get_employee(data["employee_id"]): raise ApiError(404, "not_found", "Employee not found")
    parse_date(data["date"], "date")
    if data["status"] not in {"present", "remote", "absent", "half_day", "on_leave"}:
        raise ApiError(400, "validation_error", "Invalid attendance status")
    if any(r["employee_id"] == data["employee_id"] and r["date"] == data["date"] for r in repo().list_attendance()):
        raise ApiError(409, "conflict", "Attendance already recorded for this date")
    row = repo().add_attendance({k: data.get(k) for k in ["employee_id", "date", "status", "check_in", "check_out"]})
    audit("create", "attendance", row["id"], new=row); return jsonify(success=True, data=row), 201
@bp.get("/leaves")
@require_roles("admin", "hr", "manager", "employee")
def list_leaves():
    rows = repo().list_leaves()
    if request.args.get("employee_id"): rows = [r for r in rows if r["employee_id"] == request.args["employee_id"]]
    if request.args.get("status"): rows = [r for r in rows if r["status"] == request.args["status"]]
    page, limit = page_params(); return jsonify(success=True, **paginate(rows, page, limit))
@bp.post("/leaves")
@require_roles("admin", "hr", "manager", "employee")
def create_leave():
    data = body(); employee = repo().get_employee(data.get("employee_id", ""))
    if not employee: raise ApiError(404, "not_found", "Employee not found")
    days = validate_leave(employee, data, repo().list_leaves())
    row = repo().add_leave({**{k: data.get(k) for k in ["employee_id", "leave_type", "start_date", "end_date", "reason"]}, "days": days})
    audit("create", "leave_request", row["id"], new=row); return jsonify(success=True, data=row), 201
@bp.post("/leaves/<leave_id>/decision")
@require_permission("leaves", "approve")
def decide_leave(leave_id):
    data = body(); require_fields(data, ["decision"])
    if data["decision"] not in {"approved", "rejected"}: raise ApiError(400, "validation_error", "Decision must be approved or rejected")
    leave = repo().get_leave(leave_id)
    if not leave: raise ApiError(404, "not_found", "Leave request not found")
    if g.actor["id"] == leave["employee_id"]: raise ApiError(403, "self_approval", "Employees cannot approve their own leave")
    if leave["status"] != "pending": raise ApiError(409, "conflict", "Leave request already decided")
    old, row = repo().update_leave(leave_id, {"status": data["decision"], "decided_by": g.actor["id"]})
    audit("decision", "leave_request", leave_id, old=old, new=row); return jsonify(success=True, data=row)
