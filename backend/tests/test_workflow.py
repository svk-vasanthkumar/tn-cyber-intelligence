import unittest
from unittest.mock import patch

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.core.database import Base
from app.models import Complaint
from app.models.workflow import Case, Step
from app.services.workflow import execute


class GraphTests(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://")
        Base.metadata.create_all(engine)
        self.db = Session(engine)
        self.addCleanup(engine.dispose)
        self.addCleanup(self.db.close)
        self.db.add(
            Complaint(
                complaint_ref="DEMO",
                description="Visit https://demo.example and pay demo@ybl",
            )
        )
        self.db.commit()
        self.case = Case(complaint_id=1)
        self.db.add(self.case)
        self.db.commit()

    @patch.dict("os.environ", {"TN_OLLAMA_ENABLED": "0"})
    def test_run(self):
        execute(self.db, self.case.id)
        execute(self.db, self.case.id)
        self.assertEqual(self.case.status, "completed")
        self.assertIn("domain", self.case.result)
        names = [s.name for s in self.db.scalars(select(Step))]
        self.assertEqual(names.count("payment"), 1)

    @patch("app.services.workflow.analyze", side_effect=TimeoutError)
    def test_partial(self, mock):
        execute(self.db, self.case.id)
        self.assertEqual(self.case.status, "partial")
        self.assertIn("context", self.case.result["failed_agents"])

    @patch.dict("os.environ", {"TN_OLLAMA_ENABLED": "0"})
    @patch("app.services.workflow.analyze", side_effect=ConnectionError)
    def test_retry(self, mock):
        execute(self.db, self.case.id)
        self.assertEqual(mock.call_count, 2)
        self.assertEqual(
            self.db.scalar(select(Step).filter_by(name="context")).attempts, 2
        )

    @patch("app.services.workflow.extract_complaint_indicators", side_effect=ValueError)
    def test_failed(self, mock):
        execute(self.db, self.case.id)
        self.assertEqual(self.case.status, "failed")
