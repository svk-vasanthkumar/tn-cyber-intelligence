"""Additive SQLite migration. Stop the single application worker before running."""

import sqlite3
from pathlib import Path
from uuid import uuid4

from sqlalchemy import create_engine, inspect

import app.models  # noqa: F401
from app.core.config import DB_PATH
from app.core.database import Base

VERSION = 1


def migrate(path: Path) -> Path | None:
    backup = None
    if path.exists():
        source = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)
        try:
            version = source.execute("PRAGMA user_version").fetchone()[0]
            if version == VERSION:
                return None
            if version:
                raise RuntimeError("Unsupported schema version")
            directory = path.parent / "backups"
            directory.mkdir(exist_ok=True)
            backup = directory / f"{path.stem}-{uuid4().hex}.sqlite3"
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
                    if set(table.columns.keys()) - columns:
                        raise RuntimeError(
                            f"Unexpected existing schema for {table.name}"
                        )
            Base.metadata.create_all(connection)
            connection.exec_driver_sql(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_indicator_per_complaint ON indicators(complaint_id,indicator_type,normalized_value)"
            )
            if connection.exec_driver_sql("PRAGMA foreign_key_check").first():
                raise RuntimeError("Foreign key check failed")
            connection.exec_driver_sql("PRAGMA user_version=1")
            connection.commit()
    finally:
        engine.dispose()
    return backup


if __name__ == "__main__":
    saved = migrate(DB_PATH)
    if saved:
        print("Verified backup", saved)
    print("Schema version", VERSION)
