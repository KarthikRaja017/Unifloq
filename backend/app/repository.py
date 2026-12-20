"""Repository boundary. In-memory demo implementation; swap with Supabase queries.

When SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set, create_supabase_client()
returns a client for the production repository implementation. Service-role keys
must stay server-side only.
"""
from copy import deepcopy
import uuid

from .rbac import LEGACY_ROLE_ALIASES, preset_roles
from .services.payroll import DEFAULT_PAYROLL_RULES
from .services.pin import hash_pin

# No seeded PINs: each employee sets their own (PUT /employees/<id>/pin).


def default_master():
    """Master settings defaults (mutable per-repository copy).

    Production source of truth: public.master_settings (key -> jsonb) plus
    salary_components / office_locations tables (migration 002).
    """
    return {
        "company": {
            "name": "Orynez", "legal_name": "Orynez",
            "address": "Chennai, Tamil Nadu, India",
            "email": "", "phone": "", "website": "orynez.com",
            "gstin": "", "pan": "", "currency": "INR",
        },
        "payroll_rules": deepcopy(DEFAULT_PAYROLL_RULES),
        "salary_components": [
            {"code": "BASIC", "name": "Basic", "type": "earning", "taxable": True},
            {"code": "HRA", "name": "House Rent Allowance", "type": "earning", "taxable": True},
            {"code": "SPECIAL", "name": "Special Allowance", "type": "earning", "taxable": True},
            {"code": "PF", "name": "Provident Fund", "type": "deduction", "taxable": False},
            {"code": "ESI", "name": "Employee State Insurance", "type": "deduction", "taxable": False},
            {"code": "PT", "name": "Professional Tax", "type": "deduction", "taxable": False},
            {"code": "TDS", "name": "Tax Deducted at Source", "type": "deduction", "taxable": False},
        ],
        "attendance": {
            "office_name": "",
            "office_lat": None, "office_lng": None, "radius_m": 200,
            "require_location": True, "require_pin": True,
            "methods": ["pin", "geofence", "webauthn"],
            "webauthn_rp_id": "localhost", "webauthn_rp_name": "Unifloq",
        },
        "invoice": {"prefix": "INV", "next_number": 1, "gst_rate": 18.0,
                    "inter_state": False, "currency": "INR"},
        "leave_types": [
            {"name": "Casual leave", "annual_days": 12},
            {"name": "Sick leave", "annual_days": 12},
            {"name": "Earned leave", "annual_days": 18},
        ],
        "roles": ["admin", "hr", "manager", "finance", "employee"],
    }


def deep_merge(base, patch):
    """Recursively merge dict patch into base (in place); lists replace."""
    for key, value in patch.items():
        if isinstance(value, dict) and isinstance(base.get(key), dict):
            deep_merge(base[key], value)
        else:
            base[key] = deepcopy(value)
    return base

def create_supabase_client(app):
    url, key = app.config.get("SUPABASE_URL"), app.config.get("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key: return None
    try:
        from supabase import create_client
        return create_client(url, key)
    except Exception:
        app.logger.exception("Supabase client initialisation failed; using demo repository")
        return None

class InMemoryRepository:
    def __init__(self):
        self.departments = [
            {"id": "dept-eng", "name": "Engineering", "head": "Satheesh"},
            {"id": "dept-ops", "name": "Operations", "head": "Varshan"},
            {"id": "dept-fin", "name": "Finance", "head": "Mythu"},
            {"id": "dept-hr", "name": "Sales & HR", "head": "Madhu"},
            {"id": "dept-growth", "name": "Growth", "head": "Harish"},
        ]
        # Exactly the 7 core team members. No demo data; unknown fields blank.
        self.employees = [
            {"id": "emp-001", "emp_code": "ORY-001", "name": "Karthik Raja", "email": "",
             "department_id": "dept-ops", "designation": "Chief Executive Officer", "manager_id": None, "status": "active", "leave_balance": 0},
            {"id": "emp-002", "emp_code": "ORY-002", "name": "Joe", "email": "",
             "department_id": "dept-ops", "designation": "Business Consultant", "manager_id": 'emp-001', "status": "active", "leave_balance": 0},
            {"id": "emp-003", "emp_code": "ORY-003", "name": "Varshan", "email": "",
             "department_id": "dept-ops", "designation": "Chief Operating Officer", "manager_id": 'emp-001', "status": "active", "leave_balance": 0},
            {"id": "emp-004", "emp_code": "ORY-004", "name": "Satheesh", "email": "",
             "department_id": "dept-eng", "designation": "Chief Technology Officer", "manager_id": 'emp-001', "status": "active", "leave_balance": 0},
            {"id": "emp-005", "emp_code": "ORY-005", "name": "Mythu", "email": "",
             "department_id": "dept-fin", "designation": "Head of Finance & Fundraising", "manager_id": 'emp-001', "status": "active", "leave_balance": 0},
            {"id": "emp-006", "emp_code": "ORY-006", "name": "Madhu", "email": "",
             "department_id": "dept-hr", "designation": "Head of Sales & HR", "manager_id": 'emp-001', "status": "active", "leave_balance": 0},
            {"id": "emp-007", "emp_code": "ORY-007", "name": "Harish", "email": "",
             "department_id": "dept-growth", "designation": "Head of Customer Acquisition & Growth Strategy", "manager_id": 'emp-001', "status": "active", "leave_balance": 0},
        ]
        self.attendance = []
        self.leaves = []
        # --- Master / payroll / attendance-clock demo storage ---
        self.master = default_master()
        self.employee_salaries = {}  # set per employee via API/Master, never seeded
        self.employee_pin_hashes = {}
        self.attendance_records = []   # clock-in/out records (geo + PIN)
        self.payroll_runs = []
        self.payslips = []
        self.invoices = []
        self.webauthn_challenges = {}
        # Product connectors (demo data labelled; keys stored masked only)
        self.connectors = [
            {"id": pid, "product": name, "enabled": False,
             "endpoint": "", "api_key_masked": "",
             "status": "Not connected",
             "last_sync": None, "allowed_roles": ["super_admin"]}
            for pid, name in [("nahiq", "NahiQ"), ("easybillz", "EasyBillz"),
                              ("trivon", "Trivon"), ("rivaa", "Rivaa"),
                              ("learn", "ORYNEZ LEARN"), ("unifloq", "Unifloq")]
        ]  # employee_id -> {challenge, expires_at}
        # --- RBAC demo storage (production: roles/permissions/
        # role_permissions/employee_roles tables, migration 003) ---
        self.roles = {role["id"]: role for role in preset_roles()}
        self.employee_roles = {
            "emp-001": ["super_admin"], "emp-002": ["employee"],
            "emp-003": ["manager"], "emp-004": ["manager"],
            "emp-005": ["finance"], "emp-006": ["hr"], "emp-007": ["manager"],
        }
    @staticmethod
    def new_id(prefix): return f"{prefix}-{uuid.uuid4().hex[:10]}"
    def list_departments(self): return deepcopy(self.departments)
    def add_department(self, data):
        row = {"id": self.new_id("dept"), **data}; self.departments.append(row); return deepcopy(row)
    def list_employees(self): return deepcopy(self.employees)
    def get_employee(self, employee_id):
        row = next((e for e in self.employees if e["id"] == employee_id), None)
        return deepcopy(row) if row else None
    def add_employee(self, data):
        row = {"id": self.new_id("emp"), "status": "active", "leave_balance": 0, **data}
        self.employees.append(row); return deepcopy(row)
    def update_employee(self, employee_id, data):
        for row in self.employees:
            if row["id"] == employee_id:
                old = deepcopy(row); row.update(data); return old, deepcopy(row)
        return None, None
    def list_attendance(self): return deepcopy(self.attendance)
    def add_attendance(self, data):
        row = {"id": self.new_id("att"), **data}; self.attendance.append(row); return deepcopy(row)
    def list_leaves(self): return deepcopy(self.leaves)
    def add_leave(self, data):
        row = {"id": self.new_id("leave"), "status": "pending", **data}; self.leaves.append(row); return deepcopy(row)
    def get_leave(self, leave_id):
        row = next((x for x in self.leaves if x["id"] == leave_id), None)
        return deepcopy(row) if row else None
    def update_leave(self, leave_id, data):
        for row in self.leaves:
            if row["id"] == leave_id:
                old = deepcopy(row); row.update(data); return old, deepcopy(row)
        return None, None

    # --- Master settings ---
    def get_master(self): return deepcopy(self.master)
    def update_master(self, patch):
        old = deepcopy(self.master); deep_merge(self.master, patch)
        return old, deepcopy(self.master)
    def get_payroll_rules(self): return deepcopy(self.master["payroll_rules"])
    def update_payroll_rules(self, patch):
        old = deepcopy(self.master["payroll_rules"])
        deep_merge(self.master["payroll_rules"], patch)
        return old, deepcopy(self.master["payroll_rules"])
    def next_document_number(self):
        """Allocate the next invoice/payslip number from master invoice settings."""
        inv = self.master["invoice"]
        number = f"{inv.get('prefix', 'INV')}-{int(inv.get('next_number', 1)):04d}"
        inv["next_number"] = int(inv.get("next_number", 1)) + 1
        return number
    # --- Salaries / PINs ---
    def get_employee_salary(self, employee_id):
        row = self.employee_salaries.get(employee_id)
        return deepcopy(row) if row else None
    def set_employee_salary(self, employee_id, gross_monthly, effective_from=None):
        row = {"employee_id": employee_id, "gross_monthly": float(gross_monthly),
               "effective_from": effective_from}
        self.employee_salaries[employee_id] = row; return deepcopy(row)
    def get_pin_hash(self, employee_id): return self.employee_pin_hashes.get(employee_id)
    def set_pin_hash(self, employee_id, pin_hash): self.employee_pin_hashes[employee_id] = pin_hash
    # --- Payroll runs / payslips / invoices ---
    def add_payroll_run(self, data):
        row = {"id": self.new_id("run"), **data}; self.payroll_runs.append(row); return deepcopy(row)
    def list_payroll_runs(self): return deepcopy(self.payroll_runs)
    def get_payroll_run(self, run_id):
        row = next((r for r in self.payroll_runs if r["id"] == run_id), None)
        return deepcopy(row) if row else None
    def add_payslip(self, data):
        row = {"id": self.new_id("pay"), **data}; self.payslips.append(row); return deepcopy(row)
    def list_payslips(self): return deepcopy(self.payslips)
    def get_payslip(self, payslip_id):
        row = next((p for p in self.payslips if p["id"] == payslip_id), None)
        return deepcopy(row) if row else None
    def add_invoice(self, data):
        row = {"id": self.new_id("inv"), **data}; self.invoices.append(row); return deepcopy(row)
    def list_invoices(self): return deepcopy(self.invoices)
    def get_invoice(self, invoice_id):
        row = next((i for i in self.invoices if i["id"] == invoice_id), None)
        return deepcopy(row) if row else None
    # --- Clock-in/out attendance records ---
    def add_attendance_record(self, data):
        row = {"id": self.new_id("clock"), **data}
        self.attendance_records.append(row); return deepcopy(row)
    def list_attendance_records(self): return deepcopy(self.attendance_records)
    def update_attendance_record(self, record_id, data):
        for row in self.attendance_records:
            if row["id"] == record_id:
                old = deepcopy(row); row.update(data); return old, deepcopy(row)
        return None, None
    # --- RBAC roles / assignments ---
    def list_roles(self):
        # Presets first (seed order), then custom roles by name.
        rows = sorted(self.roles.values(),
                      key=lambda r: (not r["is_preset"], r["name"].lower()))
        return deepcopy(rows)
    def get_role(self, role_id):
        row = self.roles.get(role_id)
        return deepcopy(row) if row else None
    def find_role(self, identifier):
        """Resolve a role by id, slug, name (case-insensitive) or legacy alias."""
        if not identifier:
            return None
        key = LEGACY_ROLE_ALIASES.get(str(identifier).strip().lower(),
                                      str(identifier).strip().lower())
        for row in self.roles.values():
            if key in (row["id"].lower(), row["slug"].lower(), row["name"].lower()):
                return deepcopy(row)
        return None
    def add_role(self, data):
        row = {"id": self.new_id("role"), **deepcopy(data)}
        self.roles[row["id"]] = row
        return deepcopy(row)
    def update_role(self, role_id, data):
        row = self.roles.get(role_id)
        if not row:
            return None, None
        old = deepcopy(row); row.update(deepcopy(data))
        return old, deepcopy(row)
    def delete_role(self, role_id):
        row = self.roles.pop(role_id, None)
        if not row:
            return None
        for employee_id, role_ids in self.employee_roles.items():
            self.employee_roles[employee_id] = [r for r in role_ids if r != role_id]
        return deepcopy(row)
    def role_member_count(self, role_id):
        return sum(1 for role_ids in self.employee_roles.values()
                   if role_id in role_ids)
    def get_employee_role_ids(self, employee_id):
        return list(self.employee_roles.get(employee_id, []))
    def get_employee_roles(self, employee_id):
        return [deepcopy(self.roles[r]) for r in self.get_employee_role_ids(employee_id)
                if r in self.roles]
    def set_employee_roles(self, employee_id, role_ids):
        old = self.get_employee_role_ids(employee_id)
        self.employee_roles[employee_id] = list(role_ids)
        return old, list(role_ids)
