from flask import jsonify
class ApiError(Exception):
    def __init__(self, status, code, message, details=None):
        super().__init__(message); self.status, self.code, self.message, self.details = status, code, message, details or {}
def error_response(error):
    return jsonify(success=False, error={"code": error.code, "message": error.message, "details": error.details}), error.status
def register_error_handlers(app):
    @app.errorhandler(ApiError)
    def handle_api(error): return error_response(error)
    @app.errorhandler(404)
    def handle_404(_): return error_response(ApiError(404, "not_found", "Resource not found"))
    @app.errorhandler(405)
    def handle_405(_): return error_response(ApiError(405, "method_not_allowed", "Method not allowed"))
    @app.errorhandler(Exception)
    def handle_500(error):
        app.logger.exception("Unhandled error")
        if app.config.get("TESTING"): raise error
        return error_response(ApiError(500, "internal_error", "Something went wrong"))
