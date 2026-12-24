
from sqlalchemy import event
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, DeclarativeBase

from app.core.config import DATABASE_URL


engine = create_engine(
    DATABASE_URL,hide_parameters=True,
    connect_args={"check_same_thread": False}
)

@event.listens_for(engine, "connect")
def enable_foreign_keys(dbapi_connection, connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine
)


from datetime import datetime,UTC
from sqlalchemy import DateTime,TypeDecorator
class UTCDate(TypeDecorator):
    impl=DateTime
    cache_ok=True
    def process_result_value(self,value,dialect):
        return value.replace(tzinfo=UTC) if value is not None else None

class Base(DeclarativeBase):
    type_annotation_map={datetime:UTCDate()}


def get_db():
    db = SessionLocal()

    try:
        yield db
    finally:
        db.close()
