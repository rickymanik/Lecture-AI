
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import declarative_base, sessionmaker

# Lokasi database SQLite
DATABASE_URL = "sqlite:///./lectureai.db"

# Membuat koneksi database
engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False}
)

# Membuat pengelola sesi database
SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine
)

# Basis untuk model database
Base = declarative_base()


def ensure_recording_progress_columns():
    """Menambahkan kolom progres pada database SQLite yang sudah ada."""

    inspector = inspect(engine)

    if not inspector.has_table("recordings"):
        return

    existing_columns = {
        column["name"]
        for column in inspector.get_columns("recordings")
    }

    columns_to_add = {
        "transcription_progress": (
            "ALTER TABLE recordings "
            "ADD COLUMN transcription_progress FLOAT NOT NULL DEFAULT 0"
        ),
        "transcription_started_at": (
            "ALTER TABLE recordings "
            "ADD COLUMN transcription_started_at DATETIME"
        ),
        "transcription_completed_at": (
            "ALTER TABLE recordings "
            "ADD COLUMN transcription_completed_at DATETIME"
        ),
        "transcription_elapsed_seconds": (
            "ALTER TABLE recordings "
            "ADD COLUMN transcription_elapsed_seconds FLOAT"
        )
    }

    with engine.begin() as connection:
        for column_name, statement in columns_to_add.items():
            if column_name not in existing_columns:
                connection.execute(text(statement))


def ensure_summary_processing_column():
    """Menambahkan durasi proses ringkasan pada database SQLite yang sudah ada."""
    inspector = inspect(engine)

    if not inspector.has_table("summaries"):
        return

    existing_columns = {
        column["name"]
        for column in inspector.get_columns("summaries")
    }

    if "processing_seconds" not in existing_columns:
        with engine.begin() as connection:
            connection.execute(
                text(
                    "ALTER TABLE summaries "
                    "ADD COLUMN processing_seconds FLOAT"
                )
            )
