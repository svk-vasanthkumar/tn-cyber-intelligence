import unittest,secrets
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from fastapi.testclient import TestClient
from app.core.security import enroll,NewOfficer,attempts
from app.core.database import get_db,Base
from sqlalchemy.pool import StaticPool
from main import app

class Auth(unittest.TestCase):
    def setUp(self):
        engine=create_engine("sqlite://",poolclass=StaticPool,connect_args={"check_same_thread":False})
        Base.metadata.create_all(engine)
        self.addCleanup(engine.dispose)
        def database():
            with Session(engine) as db:
                yield db
        app.dependency_overrides[get_db]=database
        self.addCleanup(app.dependency_overrides.clear)
        self.client=TestClient(app)
        self.addCleanup(self.client.close)
        attempts.clear()
        self.creds={"username":"viewer","password":secrets.token_urlsafe(24)}
        with Session(engine) as db:
            enroll(db,NewOfficer(**self.creds,role="analyst"),"test")
    def test_rbac(self):
        c=self.client
        self.assertEqual(c.get("/api/v1/complaints/").status_code,401)
        token=c.post("/api/v1/auth/login",json=self.creds).json()["access_token"]
        c.headers["Authorization"]="Bearer "+token
        self.assertEqual(c.get("/api/v1/complaints/").status_code,200)
        self.assertEqual(c.post("/api/v1/complaints/",json={}).status_code,403)
        self.assertEqual(c.post("/api/v1/auth/logout").status_code,200)
        self.assertEqual(c.get("/api/v1/indicators/").status_code,401)
