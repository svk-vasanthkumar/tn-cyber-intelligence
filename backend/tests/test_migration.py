import sqlite3
import tempfile
import unittest
from pathlib import Path

from sqlalchemy import create_engine

from app.models import Complaint
from migrate import migrate


class Migration(unittest.TestCase):
    def test_old_records(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "demo.db"
            engine = create_engine("sqlite:///" + p.as_posix())
            Complaint.__table__.create(engine)
            with engine.begin() as c:
                c.execute(
                    Complaint.__table__.insert().values(
                        complaint_ref="TEST", description="Synthetic case"
                    )
                )
            engine.dispose()
            backup = migrate(p)
            for file in (p, backup):
                c = sqlite3.connect(file)
                self.assertEqual(
                    c.execute("select complaint_ref from complaints").fetchone()[0],
                    "TEST",
                )
                c.close()
            self.assertIsNone(migrate(p))

    def test_new(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "fresh.db"
            migrate(p)
            c = sqlite3.connect(p)
            self.assertEqual(c.execute("pragma user_version").fetchone()[0], 3)
            self.assertTrue(
                any(row[2] for row in c.execute("pragma index_list(indicators)"))
            )
            tables = {
                r[0]
                for r in c.execute(
                    "select name from sqlite_master where type='table'"
                ).fetchall()
            }
            for expected in (
                "indicator_statuses",
                "blacklist_entries",
                "intelligence_cache",
                "infrastructure_relations",
                "collection_jobs",
                "scoring_configs",
                "website_intelligence",
                "classification_records",
                "review_actions",
                "notice_templates",
                "draft_notices",
                "monitoring_targets",
                "monitoring_snapshots",
                "monitoring_alerts",
            ):
                self.assertIn(expected, tables)
            c.close()

    def test_v1_to_v2_upgrade(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "v1.db"
            migrate(p)
            # Simulate an existing v1 database upgraded to v3
            c = sqlite3.connect(p)
            c.execute("PRAGMA user_version=1")
            c.execute("INSERT INTO complaints (complaint_ref, description, source, status, created_at) VALUES ('V1-001', 'Legacy v1 record', 'manual', 'pending', '2026-01-01 00:00:00')")
            c.commit()
            c.close()
            backup = migrate(p)
            self.assertIsNotNone(backup)
            c = sqlite3.connect(p)
            self.assertEqual(c.execute("pragma user_version").fetchone()[0], 3)
            self.assertEqual(
                c.execute("select complaint_ref from complaints").fetchone()[0],
                "V1-001",
            )
            c.close()
            self.assertIsNone(migrate(p))

    def test_unsupported_shape(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "bad.db"
            c = sqlite3.connect(p)
            c.execute("create table complaints (id integer primary key)")
            c.close()
            with self.assertRaises(RuntimeError):
                migrate(p)
            c = sqlite3.connect(p)
            self.assertEqual(c.execute("pragma user_version").fetchone()[0], 0)
            self.assertEqual(
                c.execute(
                    "select count(*) from sqlite_master where type='table'"
                ).fetchone()[0],
                1,
            )
            c.close()
