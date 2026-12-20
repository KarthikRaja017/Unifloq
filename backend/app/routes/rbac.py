"""RBAC role management endpoints.

Reads need ``master/view``; every mutation (create/update/delete/clone/
assign) needs ``master/edit`` -- super_admin bypasses both, so role
management can never lock out the super admin. ``GET /me/permissions``
is open to any resolved actor and returns their effective matrix.
"""
from datetime import datetime, timezone

from flask import Blueprint, current_app, jsonify, request

from ..audit import audit
from ..auth import current_permissions, require_permission
from ..errors import ApiError
from ..rbac import (ACTIONS, PAGES, apply_matrix_patch, empty_matrix,
                    normalize_matrix, slugify, validate_colour,
                    validate_matrix_input)

bp = Blueprint("rbac", __name__, url_prefix="/api/v1")

_ROLE_FIELDS = {"name", "description", "colour", "color", "permissions", "matrix"}
_CLONE_FIELDS = {"name", "description", "colour", "color"}
_DEFAULT_COLOUR = "#64748B"


def repo():
    return current_app.extensions["repository"]


def body():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ApiError(400, "validation_error", "JSON body required")
    return data


def _now():
    return datetime.now(timezone.utc).isoformat()


def role_view(role):
    """Public role shape; ``color`` mirrors ``colour`` for convenience."""
    view = {**role, "color": role["colour"],
            "member_count": repo().role_member_count(role["id"])}
    return view


def _reject_unknown_fields(data, allowed):
    unknown = sorted(set(data) - allowed)
    if unknown:
        raise ApiError(400, "validation_error",
                       f"Unknown field(s): {', '.join(unknown)}",
                       {"unknown_fields": unknown})


def _validate_name(data, current_id=None, required=True):
    raw = data.get("name")
    if raw is None:
        if required:
            raise ApiError(400, "validation_error", "name is required",
                           {"field": "name"})
        return None
    if not isinstance(raw, str) or not raw.strip():
        raise ApiError(400, "validation_error", "name must be a non-empty string",
                       {"field": "name"})
    name = raw.strip()
    if len(name) > 80:
        raise ApiError(400, "validation_error", "name must be 80 characters or fewer",
                       {"field": "name"})
    clash = next((r for r in repo().list_roles()
                  if r["name"].lower() == name.lower() and r["id"] != current_id),
                 None)
    if clash:
        raise ApiError(409, "conflict", f"A role named '{name}' already exists",
                       {"field": "name", "role_id": clash["id"]})
    return name


def _validate_description(data):
    raw = data.get("description")
    if raw is None:
        return None
    if not isinstance(raw, str) or len(raw) > 500:
        raise ApiError(400, "validation_error",
                       "description must be a string of 500 characters or fewer",
                       {"field": "description"})
    return raw.strip()


def _validate_colour(data):
    raw = data.get("colour", data.get("color"))
    return validate_colour(raw) if raw is not None else None


def _unique_slug(name):
    taken = {r["slug"] for r in repo().list_roles()} | set(repo().roles)
    base, slug, suffix = slugify(name), slugify(name), 2
    while slug in taken:
        slug = f"{base}-{suffix}"
        suffix += 1
    return slug


def _get_role_or_404(role_id):
    role = repo().find_role(role_id)
    if not role:
        raise ApiError(404, "not_found", "Role not found")
    return role


def _guard_not_super_admin(role, verb):
    if role["is_protected"]:
        raise ApiError(403, "forbidden",
                       f"The Super Admin role cannot be {verb}",
                       {"role_id": role["id"], "reason": "protected_role"})


# --------------------------------------------------------------------- roles
@bp.get("/roles")
@require_permission("master", "view")
def list_roles():
    return jsonify(success=True, data={
        "roles": [role_view(r) for r in repo().list_roles()],
        "pages": list(PAGES), "actions": list(ACTIONS)})


@bp.post("/roles")
@require_permission("master", "edit")
def create_role():
    data = body()
    _reject_unknown_fields(data, _ROLE_FIELDS)
    name = _validate_name(data)
    matrix = apply_matrix_patch(
        empty_matrix(),
        validate_matrix_input(data.get("permissions", data.get("matrix", {}))))
    now = _now()
    role = repo().add_role({
        "slug": _unique_slug(name), "name": name,
        "description": _validate_description(data) or "",
        "colour": _validate_colour(data) or _DEFAULT_COLOUR,
        "is_preset": False, "is_protected": False,
        "permissions": matrix, "created_at": now, "updated_at": now})
    audit("create", "role", role["id"], new=role)
    return jsonify(success=True, data=role_view(role)), 201


@bp.get("/roles/<role_id>")
@require_permission("master", "view")
def get_role(role_id):
    return jsonify(success=True, data=role_view(_get_role_or_404(role_id)))


@bp.patch("/roles/<role_id>")
@require_permission("master", "edit")
def update_role(role_id):
    role = _get_role_or_404(role_id)
    _guard_not_super_admin(role, "edited")
    data = body()
    _reject_unknown_fields(data, _ROLE_FIELDS)
    patch = {"updated_at": _now()}
    name = _validate_name(data, current_id=role["id"], required=False)
    if name is not None:
        patch["name"] = name  # slug/id stay stable so assignments don't break
    description = _validate_description(data)
    if description is not None:
        patch["description"] = description
    colour = _validate_colour(data)
    if colour is not None:
        patch["colour"] = colour
    if "permissions" in data or "matrix" in data:
        # Deep-merge: omitted cells keep their current value, so a single
        # grant/revoke toggle is a one-cell PATCH. Sending the full
        # matrix therefore replaces it. Normalization re-adds view
        # wherever a non-view action remains granted.
        patch["permissions"] = apply_matrix_patch(
            role["permissions"],
            validate_matrix_input(data.get("permissions", data.get("matrix"))))
    old, updated = repo().update_role(role["id"], patch)
    audit("update", "role", role["id"], old=old, new=updated)
    return jsonify(success=True, data=role_view(updated))


@bp.delete("/roles/<role_id>")
@require_permission("master", "edit")
def delete_role(role_id):
    role = _get_role_or_404(role_id)
    _guard_not_super_admin(role, "deleted")
    if role["is_preset"]:
        raise ApiError(403, "forbidden",
                       "Preset roles cannot be deleted; clone the role to customize it",
                       {"role_id": role["id"], "reason": "preset_role"})
    deleted = repo().delete_role(role["id"])  # also strips assignments
    audit("delete", "role", role["id"], old=deleted)
    return jsonify(success=True, data={**role_view(deleted), "deleted": True})


@bp.post("/roles/<role_id>/clone")
@require_permission("master", "edit")
def clone_role(role_id):
    source = _get_role_or_404(role_id)
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        raise ApiError(400, "validation_error", "JSON body must be an object")
    _reject_unknown_fields(data, _CLONE_FIELDS)
    if data.get("name") is not None:
        name = _validate_name(data)
    else:
        name, suffix = f"{source['name']} copy", 2
        existing = {r["name"].lower() for r in repo().list_roles()}
        while name.lower() in existing:
            name = f"{source['name']} copy {suffix}"
            suffix += 1
    now = _now()
    clone = repo().add_role({
        "slug": _unique_slug(name), "name": name,
        "description": _validate_description(data)
                       if data.get("description") is not None
                       else source["description"],
        "colour": _validate_colour(data) or source["colour"],
        "is_preset": False, "is_protected": False,
        "permissions": normalize_matrix(source["permissions"]),
        "created_at": now, "updated_at": now})
    audit("clone", "role", clone["id"], old=source, new=clone)
    return jsonify(success=True, data=role_view(clone)), 201


# --------------------------------------------------------------- assignments
@bp.get("/employees/<employee_id>/roles")
@require_permission("master", "view")
def get_employee_roles(employee_id):
    if not repo().get_employee(employee_id):
        raise ApiError(404, "not_found", "Employee not found")
    roles = repo().get_employee_roles(employee_id)
    return jsonify(success=True, data={
        "employee_id": employee_id,
        "role_ids": [r["id"] for r in roles],
        "roles": [role_view(r) for r in roles]})


@bp.put("/employees/<employee_id>/roles")
@require_permission("master", "edit")
def set_employee_roles(employee_id):
    if not repo().get_employee(employee_id):
        raise ApiError(404, "not_found", "Employee not found")
    data = body()
    _reject_unknown_fields(data, {"role_ids", "roles"})
    raw_ids = data.get("role_ids", data.get("roles"))
    if not isinstance(raw_ids, list) or not all(
            isinstance(r, str) for r in raw_ids):
        raise ApiError(400, "validation_error",
                       "role_ids must be a list of role ids",
                       {"field": "role_ids"})
    role_ids, unknown = [], []
    for raw_id in raw_ids:
        role = repo().find_role(raw_id)
        if role is None:
            unknown.append(raw_id)
        elif role["id"] not in role_ids:
            role_ids.append(role["id"])
    if unknown:
        raise ApiError(400, "validation_error", "Unknown role id(s)",
                       {"field": "role_ids", "unknown_role_ids": unknown})
    old_ids = repo().get_employee_role_ids(employee_id)
    # Lockout guard: the last super admin assignment cannot be removed.
    if "super_admin" in old_ids and "super_admin" not in role_ids and \
            repo().role_member_count("super_admin") <= 1:
        raise ApiError(409, "conflict",
                       "Cannot remove the last Super Admin assignment",
                       {"reason": "last_super_admin"})
    old, new = repo().set_employee_roles(employee_id, role_ids)
    audit("assign", "employee_roles", employee_id,
          old={"employee_id": employee_id, "role_ids": old},
          new={"employee_id": employee_id, "role_ids": new})
    roles = repo().get_employee_roles(employee_id)
    return jsonify(success=True, data={
        "employee_id": employee_id, "role_ids": new,
        "roles": [role_view(r) for r in roles]})


# ------------------------------------------------------------------------ me
@bp.get("/me/permissions")
def me_permissions():
    context = current_permissions()  # 401 on unknown X-Actor-Role header
    return jsonify(success=True, data={
        "actor_id": context["actor"]["id"],
        "role_source": context["source"],
        "is_super_admin": context["is_super_admin"],
        "roles": [{"id": r["id"], "slug": r["slug"], "name": r["name"],
                   "colour": r["colour"], "color": r["colour"],
                   "is_preset": r["is_preset"]} for r in context["roles"]],
        "pages": list(PAGES), "actions": list(ACTIONS),
        "permissions": context["permissions"]})
