"""Regression test for concurrent ensure_default_templates initialization."""

from __future__ import annotations

import threading
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker

from app.core.database import Base
from app.models.processing import NoticeTemplate
from app.services.notices import SAMPLE_TEMPLATES, ensure_default_templates


class NoticeTemplateConcurrencyTests(unittest.TestCase):
    def test_concurrent_independent_sessions_idempotent(self) -> None:
        with TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "race.sqlite3"
            engine = create_engine(
                f"sqlite:///{db_path}",
                connect_args={"check_same_thread": False, "timeout": 30},
            )
            Base.metadata.create_all(bind=engine)
            SessionFactory = sessionmaker(bind=engine, autoflush=False, autocommit=False)

            n = 8
            barrier = threading.Barrier(n)
            errors: list[Exception] = []

            def worker() -> None:
                try:
                    with SessionFactory() as db:
                        barrier.wait(timeout=10)
                        ensure_default_templates(db)
                        rows = list(db.scalars(select(NoticeTemplate)))
                        assert len(rows) == len(SAMPLE_TEMPLATES)
                except Exception as exc:  # pragma: no cover - captured for assertion
                    errors.append(exc)

            threads = [threading.Thread(target=worker) for _ in range(n)]
            for t in threads:
                t.start()
            for t in threads:
                t.join(timeout=20)

            self.assertEqual(errors, [], f"Unexpected concurrency errors: {errors}")
            with SessionFactory() as db:
                total = db.scalar(select(func.count()).select_from(NoticeTemplate))
                self.assertEqual(total, len(SAMPLE_TEMPLATES))
            engine.dispose()

    def test_ensure_default_templates_twice_is_idempotent(self) -> None:
        with TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "idem.sqlite3"
            engine = create_engine(
                f"sqlite:///{db_path}",
                connect_args={"check_same_thread": False, "timeout": 30},
            )
            Base.metadata.create_all(bind=engine)
            SessionFactory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
            with SessionFactory() as db:
                ensure_default_templates(db)
                ensure_default_templates(db)
                total = db.scalar(select(func.count()).select_from(NoticeTemplate))
                self.assertEqual(total, len(SAMPLE_TEMPLATES))
            engine.dispose()


if __name__ == "__main__":
    unittest.main()
