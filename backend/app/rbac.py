"""Role-based access control definitions (page x action permission matrix).

Pure definitions + validation helpers; no Flask request handling here.
The ``require_permission`` decorator lives in ``app.auth`` and the role
CRUD endpoints in ``app.routes.rbac``. The Supabase mirror of these
definitions is ``supabase/migrations/003_rbac.sql`` -- keep preset
matrices in sync between the two.

Matrix shape: ``{page: {action: bool}}`` covering every page/action.
Granting any non-view action implies ``view`` (see ``normalize_matrix``).
"""
import re
from copy import deepcopy
from datetime import datetime, timezone

from .errors import ApiError

PAGES = ("dashboard", "employees", "attendance", "leaves", "departments",
         "payroll", "projects", "chat", "master")
ACTIONS = ("view", "create", "edit", "delete", "approve", "export")

SUPER_ADMIN_SLUG = "super_admin"
# Legacy demo header value kept working: "admin" == super_admin.
LEGACY_ROLE_ALIASES = {"admin": SUPER_ADMIN_SLUG}

_COLOUR_RE = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")
_SLUG_RE = re.compile(r"[^a-z0-9]+")


def empty_matrix():
    return {page: {action: False for action in ACTIONS} for page in PAGES}


def full_matrix():
    return {page: {action: True for action in ACTIONS} for page in PAGES}


def matrix_from_grants(grants):
    """Build a full matrix from ``{page: [action, ...]}`` grants."""
    matrix = empty_matrix()
    for page, actions in grants.items():
        for action in actions:
            matrix[page][action] = True
    return normalize_matrix(matrix)


def normalize_matrix(matrix):
    """Fill missing cells with False; non-view grants imply view."""
    normalized = empty_matrix()
    for page in PAGES:
        row = matrix.get(page) or {}
        for action in ACTIONS:
            normalized[page][action] = bool(row.get(action, False))
        if any(normalized[page][a] for a in ACTIONS if a != "view"):
            normalized[page]["view"] = True
    return normalized


def merge_matrices(matrices):
    """Union (OR) of several matrices, e.g. an employee's assigned roles."""
    merged = empty_matrix()
    for matrix in matrices:
        for page in PAGES:
            for action in ACTIONS:
                merged[page][action] = merged[page][action] or bool(
                    (matrix.get(page) or {}).get(action, False))
    return normalize_matrix(merged)


def validate_matrix_input(data, field="permissions"):
    """Validate a client-supplied (partial) matrix; return it unchanged.

    Raises ApiError(400) on unknown pages/actions or non-boolean values.
    Partial matrices are allowed: callers merge onto a base matrix.
    """
    if not isinstance(data, dict):
        raise ApiError(400, "validation_error",
                       f"{field} must be an object of page -> action -> boolean",
                       {"field": field})
    for page, row in data.items():
        if page not in PAGES:
            raise ApiError(400, "validation_error", f"Unknown page: {page}",
                           {"field": field, "page": page, "pages": list(PAGES)})
        if not isinstance(row, dict):
            raise ApiError(400, "validation_error",
                           f"{field}.{page} must be an object of action -> boolean",
                           {"field": field, "page": page})
        for action, value in row.items():
            if action not in ACTIONS:
                raise ApiError(400, "validation_error", f"Unknown action: {action}",
                               {"field": field, "page": page, "action": action,
                                "actions": list(ACTIONS)})
            if not isinstance(value, bool):
                raise ApiError(400, "validation_error",
                               f"{field}.{page}.{action} must be true or false",
                               {"field": field, "page": page, "action": action})
    return data


def apply_matrix_patch(base, patch):
    """Deep-merge a validated partial matrix onto ``base`` and normalize."""
    merged = normalize_matrix(base)
    for page, row in patch.items():
        for action, value in row.items():
            merged[page][action] = value
    return normalize_matrix(merged)


def validate_colour(value, field="colour"):
    """Validate a hex colour; return normalized ``#RRGGBB`` uppercase."""
    if not isinstance(value, str) or not _COLOUR_RE.match(value.strip()):
        raise ApiError(400, "validation_error",
                       f"{field} must be a hex colour like #2563EB",
                       {"field": field})
    hex_digits = value.strip()[1:].upper()
    if len(hex_digits) == 3:
        hex_digits = "".join(c * 2 for c in hex_digits)
    return f"#{hex_digits}"


def slugify(name):
    return _SLUG_RE.sub("-", name.strip().lower()).strip("-") or "role"


def is_super_admin(role):
    return bool(role) and role.get("slug") == SUPER_ADMIN_SLUG


def effective_matrix(roles):
    """Effective permissions for a list of role dicts (super_admin = all)."""
    if any(is_super_admin(role) for role in roles):
        return full_matrix()
    return merge_matrices([role.get("permissions") or {} for role in roles])


# ------------------------------------------------------------------ presets
# Sensible defaults; non-super presets may be edited (but not deleted) via
# the API, and can be cloned to customize without touching the preset.
_PRESET_DEFS = [
    {
        "slug": SUPER_ADMIN_SLUG, "name": "Super Admin", "colour": "#7C3AED",
        "description": "Full access to every page and action. Protected: cannot be edited or deleted.",
        "permissions": full_matrix(),
    },
    {
        "slug": "hr", "name": "HR", "colour": "#DB2777",
        "description": "People operations: employees, attendance, leaves and departments.",
        "permissions": matrix_from_grants({
            "dashboard": ["view"],
            "employees": ["view", "create", "edit", "export"],
            "attendance": ["view", "create", "edit", "export"],
            "leaves": ["view", "create", "edit", "approve", "export"],
            "departments": ["view", "create", "edit"],
            "payroll": ["view", "export"],
            "projects": ["view"],
            "chat": ["view", "create", "edit"],
            "master": ["view"],
        }),
    },
    {
        "slug": "finance", "name": "Finance", "colour": "#059669",
        "description": "Payroll and money: runs, payslips, invoices and exports.",
        "permissions": matrix_from_grants({
            "dashboard": ["view"],
            "employees": ["view", "export"],
            "attendance": ["view"],
            "leaves": ["view"],
            "departments": ["view"],
            "payroll": ["view", "create", "edit", "approve", "export"],
            "projects": ["view"],
            "chat": ["view", "create", "edit"],
            "master": ["view"],
        }),
    },
    {
        "slug": "manager", "name": "Manager", "colour": "#2563EB",
        "description": "Team lead: approves attendance/leaves, owns projects.",
        "permissions": matrix_from_grants({
            "dashboard": ["view"],
            "employees": ["view"],
            "attendance": ["view", "edit", "approve", "export"],
            "leaves": ["view", "approve", "export"],
            "departments": ["view"],
            "payroll": ["view"],
            "projects": ["view", "create", "edit", "delete", "approve", "export"],
            "chat": ["view", "create", "edit"],
        }),
    },
    {
        "slug": "employee", "name": "Employee", "colour": "#64748B",
        "description": "Self-service: own attendance, leaves, payslips, projects and chat.",
        "permissions": matrix_from_grants({
            "dashboard": ["view"],
            "employees": ["view"],
            "attendance": ["view", "create"],
            "leaves": ["view", "create", "edit"],
            "departments": ["view"],
            "payroll": ["view"],
            "projects": ["view", "create", "edit"],
            "chat": ["view", "create", "edit"],
        }),
    },
]


def preset_roles():
    """Fresh copies of the preset role dicts (seed data for the repository).

    Preset ids equal their slugs (``super_admin``, ``hr``, ...) so demo
    headers and assignments stay readable. ``is_protected`` is only true
    for super_admin (no edit/delete); other presets are delete-protected
    via ``is_preset``.
    """
    now = datetime.now(timezone.utc).isoformat()
    roles = []
    for definition in _PRESET_DEFS:
        role = deepcopy(definition)
        role.update({
            "id": role["slug"],
            "is_preset": True,
            "is_protected": role["slug"] == SUPER_ADMIN_SLUG,
            "created_at": now,
            "updated_at": now,
        })
        roles.append(role)
    return roles
