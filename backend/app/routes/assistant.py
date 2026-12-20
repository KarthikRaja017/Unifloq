"""Unifloq Assistant API — free in-house rule engine, NO API keys,
NO external LLM/network calls. Mirror of frontend lib/assistant/engine
core intents over repository data, RBAC-aware via current_permissions().
"""
import re
from datetime import date, timedelta

from flask import Blueprint, current_app, jsonify, request

from ..audit import audit
from ..auth import current_permissions
from ..errors import ApiError
from ..services.payroll import compute_payroll

bp = Blueprint("assistant", __name__, url_prefix="/api/v1")


def repo():
    return current_app.extensions["repository"]


def _find_employee(text, employees):
    t = text.lower()
    for e in sorted(employees, key=lambda x: -len(x["name"])):
        if e["name"].lower() in t or e["emp_code"].lower() in t:
            return e
        if any(len(p) > 3 and re.search(rf"\b{re.escape(p)}\b", t)
               for p in e["name"].lower().split()):
            return e
    return None


def _parse_date(text, today):
    t = text.lower()
    if "day after tomorrow" in t:
        return today + timedelta(days=2)
    if "tomorrow" in t:
        return today + timedelta(days=1)
    if "today" in t:
        return today
    m = re.search(r"(\d{4})-(\d{1,2})-(\d{1,2})", t)
    if m:
        return date(int(m[1]), int(m[2]), int(m[3]))
    months = {m: i + 1 for i, m in enumerate(
        ["jan", "feb", "mar", "apr", "may", "jun",
         "jul", "aug", "sep", "oct", "nov", "dec"])}
    m = re.search(r"(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)", t)
    if m:
        d = date(today.year, months[m[2]], int(m[1]))
        return d if d >= today else date(today.year + 1, months[m[2]], int(m[1]))
    return None


@bp.post("/assistant/message")
def assistant_message():
    data = request.get_json(silent=True) or {}
    message = str(data.get("message", "")).strip()
    if not message:
        raise ApiError(400, "validation_error", "message is required")
    t = message.lower()
    ctx = current_permissions()
    perms = ctx["permissions"]
    actor_id = ctx["actor"]["id"]
    employees = repo().list_employees()
    me = next((e for e in employees if e["id"] == actor_id), employees[0] if employees else None)
    today = date.today()

    def reply(intent, text, card=None, action=None, status=200):
        return jsonify(success=True, data={
            "intent": intent, "reply": text, "card": card, "action": action,
            "engine": "unifloq-rule-engine", "external_calls": False,
        }), status

    def denied(page, action, what):
        return reply("permission_denied",
                     f"Your role doesn't have {action} permission for {what}.",
                     status=403)

    role_slugs = set(ctx["actor"].get("roles", []))
    can_sensitive = bool(role_slugs & {"super_admin", "hr", "finance"}) \
        or perms["payroll"]["approve"] or perms["payroll"]["edit"]

    # Confidential fields: never disclose in chat.
    if any(w in t for w in ("pan card", "pan number", "aadhaar", "aadhar",
                            "bank account", "account number", "ifsc")):
        return reply("confidential_refused",
                     "That's confidential. I can't share PAN/Aadhaar/bank details in chat.",
                     status=403)

    # Cross-product connectors, permission-checked per role.
    demo_data = {
        "easybillz": "EasyBillz today (demo data): 127 orders, revenue ₹48,250.",
        "trivon": "Trivon (demo data): 15 of 18 beds occupied (83%).",
        "nahiq": "NahiQ (demo data): 38 restaurants, 214 pickup orders this week.",
        "rivaa": "Rivaa (demo data): 26 appointments today, revenue ₹31,400.",
        "learn": "ORYNEZ LEARN (demo data): 1,240 students, 18 courses.",
    }
    for conn in repo().connectors:
        if conn["id"] in t or conn["product"].lower() in t:
            if conn["id"] == "unifloq":
                break
            if not conn["enabled"]:
                return reply("connector_disabled",
                             f"{conn['product']} isn't connected yet. Enable it in Master → Connectors.")
            if "super_admin" not in role_slugs and not (role_slugs & set(conn["allowed_roles"])):
                return reply("confidential_refused",
                             f"Your role doesn't have {conn['product']} connector permission.",
                             status=403)
            return reply("connector_query", demo_data.get(conn["id"], "No data."),
                         card={"product": conn["product"], "status": conn["status"],
                               "demo": "demo" in conn["status"]})

    if any(w in t for w in ("help", "what can you do")):
        return reply("help", "Try: apply casual leave tomorrow, my leave balance, "
                             "who is on leave today, attendance today, payroll net, pending approvals.")

    # Apply leave (single-shot when slots present; frontend does multi-turn)
    if re.search(r"\b(take|apply|need|want)\b[^.]*\bleave\b", t) \
            and "balance" not in t:
        if not perms["leaves"]["create"]:
            return denied("leaves", "create", "Leaves")
        leave_type = ("Casual leave" if "casual" in t else
                      "Sick leave" if "sick" in t else
                      "Earned leave" if "earned" in t else None)
        when = _parse_date(t, today)
        missing = [n for n, v in (("leave type", leave_type), ("date", when)) if not v]
        if missing:
            return reply("leave_clarify",
                         f"I can apply leave. I still need: {', '.join(missing)}.",
                         card={"missing": missing})
        reason_m = re.search(r"\bfor\s+(.+)$", message, re.I)
        reason = reason_m[1].strip() if reason_m else "Personal"
        row = repo().add_leave({
            "employee_id": me["id"], "employee": me["name"], "type": leave_type,
            "from_date": when.isoformat(), "to_date": when.isoformat(),
            "days": 1, "reason": reason,
        })
        audit("create", "leave", row["id"], new=row)
        return reply("leave_applied",
                     f"Leave submitted: {leave_type} on {when.isoformat()} "
                     f"({row['id']}), pending approval. Balance {me.get('leave_balance', 0)} day(s).",
                     card=row, action={"type": "leave_created", "id": row["id"]}, status=201)

    if "leave balance" in t or "how many leaves" in t:
        emp = _find_employee(t, employees) or me
        return reply("leave_balance",
                     f"{emp['name']} has {emp.get('leave_balance', 0)} day(s) leave balance.",
                     card={"employee": emp["name"], "balance": emp.get("leave_balance", 0)})

    if "on leave today" in t or "who is on leave" in t:
        rows = [l for l in repo().list_leaves()
                if l.get("status") == "approved"
                and str(l.get("from_date", "")) <= today.isoformat() <= str(l.get("to_date", ""))]
        names = ", ".join(l.get("employee", l.get("employee_id", "")) for l in rows)
        return reply("on_leave_today",
                     f"On approved leave today: {names}." if rows else "No approved leave covering today.",
                     card={"leaves": rows})

    if "pending" in t and "approv" in t:
        rows = [l for l in repo().list_leaves() if l.get("status") == "pending"]
        return reply("pending_approvals", f"{len(rows)} leave request(s) pending.",
                     card={"leaves": rows})

    if "attendance" in t and any(w in t for w in ("today", "present", "absent")):
        records = [r for r in repo().list_attendance_records()
                   if str(r.get("date", r.get("clock_in", "")))[:10] == today.isoformat()]
        return reply("attendance_today",
                     f"{len(records)} clock-in(s) recorded today of {len(employees)} employees.",
                     card={"records": records})

    if any(w in t for w in ("payslip", "payroll", "net pay", "salary")):
        if not perms["payroll"]["view"]:
            return denied("payroll", "view", "Payroll")
        emp = _find_employee(t, employees) or me
        if emp["id"] != me["id"] and not can_sensitive:
            return reply("confidential_refused",
                         f"That's confidential. I can't share {emp['name']}'s salary/payroll. "
                         "Finance, HR or Super Admin can view it through permitted pages.",
                         status=403)
        salary = repo().get_employee_salary(emp["id"]) or {"gross_monthly": 0}
        calc = compute_payroll(salary["gross_monthly"], repo().get_payroll_rules())
        net = calc.get("net_pay", calc.get("net", 0))
        return reply("payroll_summary",
                     f"{emp['name']}: gross ₹{salary['gross_monthly']:,.0f}, net ₹{net:,.0f}.",
                     card={"employee": emp["name"], "gross": salary["gross_monthly"],
                           "net": net, "breakup": calc})

    emp = _find_employee(t, employees)
    if emp and any(w in t for w in ("phone", "email", "contact", "who is", "department")):
        if not perms["employees"]["view"]:
            return denied("employees", "view", "Employees")
        return reply("employee_lookup",
                     f"{emp['name']} — {emp.get('designation')}, {emp.get('email')}.",
                     card=emp)

    return reply("unknown",
                 "I didn't catch that — I'm a trained in-house assistant. "
                 "Try 'apply casual leave tomorrow' or 'help'.")


@bp.get("/connectors")
def list_connectors():
    ctx = current_permissions()
    if not ctx["permissions"]["master"]["view"]:
        raise ApiError(403, "forbidden", "Missing permission: master / view")
    return jsonify(success=True, data=repo().connectors)


@bp.put("/connectors/<connector_id>")
def update_connector(connector_id):
    ctx = current_permissions()
    if not ctx["permissions"]["master"]["edit"]:
        raise ApiError(403, "forbidden", "Missing permission: master / edit")
    conn = next((c for c in repo().connectors if c["id"] == connector_id), None)
    if conn is None:
        raise ApiError(404, "not_found", "Connector not found")
    data = request.get_json(silent=True) or {}
    for field in ("enabled", "endpoint", "allowed_roles"):
        if field in data:
            conn[field] = data[field]
    if data.get("api_key"):
        key = str(data["api_key"])
        conn["api_key_masked"] = "••••••••" + key[-4:]  # never store/show raw key
    if conn["enabled"]:
        from datetime import datetime, timezone
        conn["status"] = "Connected" if conn["endpoint"] and conn["api_key_masked"] else "Connected (demo)"
        conn["last_sync"] = datetime.now(timezone.utc).isoformat()
    else:
        conn["status"] = "Not connected"
    audit("update", "connector", connector_id, new={k: v for k, v in conn.items()})
    return jsonify(success=True, data=conn)
