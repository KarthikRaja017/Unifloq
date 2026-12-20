"""Repository boundary. In-memory demo implementation; swap with Supabase queries.

When SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set, create_supabase_client()
returns a client for the production repository implementation. Service-role keys
must stay server-side only.
"""
from copy import deepcopy
import uuid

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
        self.employees = [
            {"id": "emp-001", "emp_code": "ORY-001", "name": "Karthik Raja", "email": "karthik@orynez.example",
             "department_id": "dept-ops", "designation": "CEO", "manager_id": None, "status": "active", "leave_balance": 18},
            {"id": "emp-003", "emp_code": "ORY-003", "name": "Satheesh", "email": "satheesh@orynez.example",
             "department_id": "dept-eng", "designation": "CTO", "manager_id": "emp-001", "status": "active", "leave_balance": 15},
        ]
        self.attendance = []
        self.leaves = []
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
        row = {"id": self.new_id("emp"), "status": "active", "leave_balance": 12, **data}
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
