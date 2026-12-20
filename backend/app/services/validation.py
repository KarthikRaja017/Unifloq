import re
from datetime import date
from ..errors import ApiError
PAN_RE = re.compile(r"^[A-Z]{5}[0-9]{4}[A-Z]$")
AADHAAR_RE = re.compile(r"^[2-9][0-9]{11}$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
def require_fields(data, fields):
    missing = [f for f in fields if data.get(f) in (None, "")]
    if missing: raise ApiError(400, "validation_error", "Missing required fields", {"fields": missing})
def validate_employee(data, existing, current_id=None):
    require_fields(data, ["emp_code", "name", "department_id", "designation"])
    if data.get("email") and not EMAIL_RE.match(data["email"]): raise ApiError(400, "validation_error", "Invalid email")
    if any(e["emp_code"].lower() == data["emp_code"].lower() and e["id"] != current_id for e in existing):
        raise ApiError(409, "conflict", "Employee code already exists")
    if data.get("email") and any(e.get("email") and e["email"].lower() == data["email"].lower() and e["id"] != current_id for e in existing):
        raise ApiError(409, "conflict", "Work email already exists")
    if data.get("pan") and not PAN_RE.match(data["pan"]): raise ApiError(400, "validation_error", "Invalid PAN format")
    if data.get("aadhaar") and not AADHAAR_RE.match(str(data["aadhaar"]).replace(" ", "")):
        raise ApiError(400, "validation_error", "Invalid Aadhaar format")
def parse_date(value, field):
    try: return date.fromisoformat(value)
    except (TypeError, ValueError): raise ApiError(400, "validation_error", f"Invalid {field}; use YYYY-MM-DD")
def validate_leave(employee, data, existing):
    require_fields(data, ["employee_id", "leave_type", "start_date", "end_date"])
    start, end = parse_date(data["start_date"], "start_date"), parse_date(data["end_date"], "end_date")
    if end < start: raise ApiError(400, "validation_error", "end_date cannot be before start_date")
    days = (end - start).days + 1
    if days > employee.get("leave_balance", 0):
        raise ApiError(409, "insufficient_balance", "Leave balance is insufficient", {"requested": days, "balance": employee.get("leave_balance", 0)})
    for leave in existing:
        if leave["employee_id"] != data["employee_id"] or leave["status"] == "rejected": continue
        ls, le = parse_date(leave["start_date"], "start_date"), parse_date(leave["end_date"], "end_date")
        if start <= le and ls <= end: raise ApiError(409, "leave_overlap", "Leave overlaps an existing request")
    return days
