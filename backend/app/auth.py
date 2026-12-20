"""RBAC stub. Production: verify Supabase JWT, load employee role, enforce RLS too."""
from functools import wraps
from flask import g, request
from .errors import ApiError
ROLES = {"admin", "hr", "manager", "finance", "employee"}
def current_actor():
    # Demo headers make local testing explicit; never trust these in production.
    return {"id": request.headers.get("X-Actor-Id", "demo-admin"), "role": request.headers.get("X-Actor-Role", "admin")}
def require_roles(*roles):
    def decorator(fn):
        @wraps(fn)
        def wrapped(*args, **kwargs):
            actor = current_actor(); g.actor = actor
            if actor["role"] not in ROLES: raise ApiError(401, "unauthorized", "Unknown role")
            if roles and actor["role"] not in roles: raise ApiError(403, "forbidden", "Insufficient permission")
            return fn(*args, **kwargs)
        return wrapped
    return decorator
