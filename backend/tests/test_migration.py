import unittest,sqlite3,tempfile
from pathlib import Path
from sqlalchemy import create_engine
from app.models import Complaint,Indicator
from migrate import migrate
class Migration(unittest.TestCase):
    def test_old_records(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/"demo.db"
            engine=create_engine("sqlite:///"+p.as_posix())
            Complaint.__table__.create(engine)
            with engine.begin() as c:
                c.execute(Complaint.__table__.insert().values(complaint_ref="TEST",description="Synthetic case"))
            engine.dispose()
            backup=migrate(p)
            for file in (p,backup):
                c=sqlite3.connect(file)
                self.assertEqual(c.execute("select complaint_ref from complaints").fetchone()[0],"TEST")
                c.close()
            self.assertIsNone(migrate(p))
    def test_new(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/"fresh.db"
            migrate(p)
            c=sqlite3.connect(p)
            self.assertEqual(c.execute("pragma user_version").fetchone()[0],1)
            self.assertTrue(any(row[2] for row in c.execute("pragma index_list(indicators)")))
            c.close()
