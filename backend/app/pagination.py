from flask import request
from .errors import ApiError
def page_params(default_limit=20, max_limit=100):
    try:
        page, limit = int(request.args.get("page", 1)), int(request.args.get("limit", default_limit))
    except ValueError: raise ApiError(400, "validation_error", "page and limit must be integers")
    if page < 1 or limit < 1: raise ApiError(400, "validation_error", "page and limit must be positive")
    return page, min(limit, max_limit)
def paginate(items, page, limit):
    total = len(items); start = (page - 1) * limit
    return {"data": items[start:start + limit], "total": total, "page": page, "limit": limit, "has_next": start + limit < total}
