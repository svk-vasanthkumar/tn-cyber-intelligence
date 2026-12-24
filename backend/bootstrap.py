import sys
from getpass import getpass

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import select

from app.core.database import SessionLocal
from app.core.security import NewOfficer, enroll
from app.models.workflow import Officer


def main() -> None:
    if not sys.stdin.isatty():
        raise SystemExit("Use an interactive terminal")
    with SessionLocal() as db:
        db.connection().exec_driver_sql("BEGIN IMMEDIATE")
        if db.scalar(select(Officer).filter_by(role="administrator")):
            raise SystemExit("Administrator already configured")
        username = input("Administrator username: ")
        password = getpass("Passphrase (14+ characters): ")
        if password != getpass("Confirm passphrase: "):
            raise SystemExit("Passphrases differ")
        try:
            enroll(
                db,
                NewOfficer(username=username, password=password, role="administrator"),
                "bootstrap",
            )
        except (ValidationError, HTTPException):
            raise SystemExit("Invalid username or passphrase") from None
        print("Administrator created")


if __name__ == "__main__":
    main()
