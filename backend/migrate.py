"""Additive SQLite migration. Stop the single application worker before running."""

import sqlite3
from pathlib import Path
from uuid import uuid4

from sqlalchemy import create_engine, inspect

import app.models  # noqa: F401
from app.core.config import DB_PATH
from app.core.database import Base

VERSION = 3

V3_INDEXES = (
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_indicator_per_complaint ON indicators(complaint_id,indicator_type,normalized_value)",
    "CREATE INDEX IF NOT EXISTS ix_indicators_corr_cover ON indicators(indicator_type,normalized_value,complaint_id)",
    "CREATE INDEX IF NOT EXISTS ix_complaints_status_id ON complaints(status,id)",
    "CREATE INDEX IF NOT EXISTS ix_complaints_created_at ON complaints(created_at)",
    "CREATE INDEX IF NOT EXISTS ix_indicators_created_at ON indicators(created_at)",
    "CREATE INDEX IF NOT EXISTS ix_cases_status_review ON cases(status,review_status)",
    "CREATE INDEX IF NOT EXISTS ix_agent_runs_status_started ON agent_runs(status,started_at)",
    "CREATE INDEX IF NOT EXISTS ix_artifacts_created_at ON artifacts(created_at)",
    "CREATE INDEX IF NOT EXISTS ix_blacklist_lookup ON blacklist_entries(indicator_type,normalized_value,active)",
    "CREATE INDEX IF NOT EXISTS ix_infra_pivot ON infrastructure_relations(relation_type,pivot_value)",
    "CREATE INDEX IF NOT EXISTS ix_intel_cache_exp ON intelligence_cache(expires_at)",
    "CREATE INDEX IF NOT EXISTS ix_collection_jobs_status_created ON collection_jobs(status,created_at)",
    "CREATE INDEX IF NOT EXISTS ix_website_intel_complaint ON website_intelligence(complaint_id)",
    "CREATE INDEX IF NOT EXISTS ix_website_intel_domain ON website_intelligence(domain)",
    "CREATE INDEX IF NOT EXISTS ix_website_intel_risk ON website_intelligence(risk_level)",
    "CREATE INDEX IF NOT EXISTS ix_website_intel_verif ON website_intelligence(verification_status)",
    "CREATE INDEX IF NOT EXISTS ix_monitoring_next_run ON monitoring_targets(enabled,next_run_at)",
    "CREATE INDEX IF NOT EXISTS ix_monitoring_alerts_ack ON monitoring_alerts(acknowledged,created_at)",
)


def migrate(path: Path) -> Path | None:
    backup = None
    if path.exists():
        source = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)
        try:
            version = source.execute("PRAGMA user_version").fetchone()[0]
            if version == VERSION:
                return None
            if version not in (0, 1, 2):
                raise RuntimeError("Unsupported schema version")
            directory = path.parent / "backups"
            directory.mkdir(exist_ok=True)
            backup = directory / f"{path.stem}-v{version}-{uuid4().hex}.sqlite3"
            copy = sqlite3.connect(backup)
            try:
                source.backup(copy)
                if copy.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                    raise RuntimeError("Backup verification failed")
            finally:
                copy.close()
        finally:
            source.close()
    engine = create_engine("sqlite:///" + path.as_posix(), hide_parameters=True)
    try:
        with engine.connect() as connection:
            connection.exec_driver_sql("BEGIN IMMEDIATE")
            inspector = inspect(connection)
            for table in Base.metadata.sorted_tables:
                if inspector.has_table(table.name):
                    columns = {c["name"] for c in inspector.get_columns(table.name)}
                    missing = set(table.columns.keys()) - columns
                    if table.name == "complaints" and missing == {"source_metadata"}:
                        connection.exec_driver_sql(
                            "ALTER TABLE complaints ADD COLUMN source_metadata JSON"
                        )
                        continue
                    if table.name == "cases" and missing == {"created_by"}:
                        connection.exec_driver_sql(
                            "ALTER TABLE cases ADD COLUMN created_by VARCHAR(64)"
                        )
                        continue
                    if missing:
                        raise RuntimeError(
                            f"Unexpected existing schema for {table.name}"
                        )
            Base.metadata.create_all(connection)
            for ddl in V3_INDEXES:
                connection.exec_driver_sql(ddl)
            if connection.exec_driver_sql("PRAGMA foreign_key_check").first():
                raise RuntimeError("Foreign key check failed")
            connection.exec_driver_sql(f"PRAGMA user_version={VERSION}")
            connection.commit()
    finally:
        engine.dispose()
    return backup


if __name__ == "__main__":
    saved = migrate(DB_PATH)
    if saved:
        print("Verified backup", saved)
    print("Schema version", VERSION)
