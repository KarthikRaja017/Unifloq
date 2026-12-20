from flask import Flask
from flask_cors import CORS
from flask_socketio import SocketIO
from .config import Config
from .errors import register_error_handlers
from .repository import InMemoryRepository, create_supabase_client
from .routes.api import bp as api_bp
socketio = SocketIO(cors_allowed_origins="*", async_mode="threading")
def create_app(config_object=Config):
    app = Flask(__name__); app.config.from_object(config_object)
    CORS(app, origins=app.config["CORS_ORIGINS"], supports_credentials=True)
    app.extensions["repository"] = InMemoryRepository()
    app.extensions["supabase"] = create_supabase_client(app)
    app.extensions["audit_log"] = []
    register_error_handlers(app); app.register_blueprint(api_bp)
    socketio.init_app(app, cors_allowed_origins=app.config["CORS_ORIGINS"])
    @socketio.on("connect")
    def on_connect(): app.logger.info("Socket connected (chat module arrives in Phase 4)")
    return app
