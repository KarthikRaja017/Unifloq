import os
class Config:
    ENV = os.getenv("FLASK_ENV", "development")
    SECRET_KEY = os.getenv("FLASK_SECRET_KEY", "dev-only-change-me")
    CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",") if o.strip()]
    SUPABASE_URL = os.getenv("SUPABASE_URL", "")
    SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
    JWT_ACCESS_MINUTES = 15
    JWT_REFRESH_DAYS = 7
    MAX_CONTENT_LENGTH = 25 * 1024 * 1024
class TestConfig(Config):
    TESTING = True
    SUPABASE_URL = ""
    SUPABASE_SERVICE_ROLE_KEY = ""
