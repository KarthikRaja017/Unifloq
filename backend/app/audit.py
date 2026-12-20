from datetime import datetime, timezone
from flask import current_app, g, request
def audit(action, entity, entity_id, old=None, new=None):
    entry = {"actor": getattr(g, "actor", {"id": "system"}), "action": action, "entity": entity,
             "entity_id": entity_id, "old": old, "new": new, "ip": request.remote_addr,
             "created_at": datetime.now(timezone.utc).isoformat()}
    current_app.extensions.setdefault("audit_log", []).append(entry)
    return entry
