"""Demo auth + RBAC enforcement.

Production: verify Supabase JWT, load the employee's assigned roles from
``employee_roles`` (migration 003), enforce RLS too. Demo mode resolves
the actor from headers:

- ``X-Actor-Role`` present: that single role applies (preset slug, custom
  role id/slug/name, or legacy ``admin`` == super_admin). This explicit
  demo override wins over assignments so role-switcher testing is exact.
- Only ``X-Actor-Id``: the employee's assigned roles apply (union).
- Neither: no roles for ``require_permission`` (fail closed). Legacy
  ``require_roles`` keeps its historical default of ``admin`` so existing
  routes/tests are unchanged.
"""
from functools import wraps

from flask import current_app, g, request

from .errors import ApiError
from .rbac import (ACTIONS, LEGACY_ROLE_ALIASES, PAGES, effective_matrix,
                   is_super_admin)

ROLES = {"admin", "super_admin", "hr", "manager", "finance", "employee"}


def _repo():
    return current_app.extensions.get("repository")


def current_actor():
    # Demo headers make local testing explicit; never trust these in production.
    return {"id": request.headers.get("X-Actor-Id", "demo-admin"),
            "role": request.headers.get("X-Actor-Role", "admin")}


def _find_role(identifier):
    repo = _repo()
    return repo.find_role(identifier) if repo is not None else None


def resolve_actor_roles():
    """Return ``(actor, roles, source)`` for the current request.

    ``source`` is ``"header"``, ``"assignment"`` or ``"none"``. An unknown
    ``X-Actor-Role`` header raises ApiError(401), matching require_roles.
    """
    actor_id = request.headers.get("X-Actor-Id")
    header_role = request.headers.get("X-Actor-Role")
    if header_role:
        role = _find_role(header_role)
        if role is None:
            raise ApiError(401, "unauthorized", "Unknown role",
                           {"role": header_role})
        actor = {"id": actor_id or "demo-admin", "role": header_role,
                 "roles": [role["slug"]], "role_source": "header"}
        return actor, [role], "header"
    repo = _repo()
    roles = repo.get_employee_roles(actor_id) if (repo and actor_id) else []
    actor = {"id": actor_id or "demo-admin",
             "role": roles[0]["slug"] if roles else None,
             "roles": [role["slug"] for role in roles],
             "role_source": "assignment" if roles else "none"}
    return actor, roles, actor["role_source"]


def current_permissions():
    """Effective matrix + role context for the actor (used by /me)."""
    actor, roles, source = resolve_actor_roles()
    g.actor, g.actor_roles = actor, roles
    matrix = effective_matrix(roles)
    g.permissions = matrix
    return {"actor": actor, "roles": roles, "source": source,
            "is_super_admin": any(is_super_admin(r) for r in roles),
            "permissions": matrix}


def require_roles(*roles):
    """Legacy coarse check by header role name (kept for existing routes).

    ``admin`` and ``super_admin`` are equivalent. A known custom role is
    authenticated but never in the legacy list, so it gets 403, not 401.
    Prefer ``require_permission`` for new/migrated endpoints.
    """
    allowed = {LEGACY_ROLE_ALIASES.get(r, r) for r in roles}

    def decorator(fn):
        @wraps(fn)
        def wrapped(*args, **kwargs):
            actor = current_actor()
            g.actor = actor
            normalized = LEGACY_ROLE_ALIASES.get(actor["role"], actor["role"])
            if actor["role"] not in ROLES and _find_role(actor["role"]) is None:
                raise ApiError(401, "unauthorized", "Unknown role")
            if roles and normalized not in allowed:
                raise ApiError(403, "forbidden", "Insufficient permission")
            return fn(*args, **kwargs)
        return wrapped
    return decorator


def require_permission(page, action):
    """Enforce one cell of the permission matrix for the actor.

    Super admin bypasses. Denial is the standard error shape with
    ``details={"page": page, "action": action}``.
    """
    if page not in PAGES or action not in ACTIONS:
        raise ValueError(f"Unknown permission: {page}/{action}")

    def decorator(fn):
        @wraps(fn)
        def wrapped(*args, **kwargs):
            context = current_permissions()
            if not context["permissions"][page][action]:
                raise ApiError(403, "forbidden",
                               f"Missing permission: {page} / {action}",
                               {"page": page, "action": action})
            return fn(*args, **kwargs)
        return wrapped
    return decorator
