import pytest
from app import create_app
from app.config import TestConfig
@pytest.fixture()
def client():
    app = create_app(TestConfig)
    return app.test_client()
@pytest.fixture()
def hr_headers(): return {"X-Actor-Id": "emp-001", "X-Actor-Role": "hr"}
