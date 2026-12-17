
from sqlalchemy import Column, Integer, String, DateTime, Float, ForeignKey
from sqlalchemy.sql import func

from database import Base


class Recording(Base):
    __tablename__ = "recordings"

    id = Column(Integer, primary_key=True, index=True)

    user_id = Column(
        Integer,
        ForeignKey("users.id"),
        nullable=False,
        index=True
    )

    original_filename = Column(String(255), nullable=False)
    stored_filename = Column(String(255), nullable=False)
    file_path = Column(String(500), nullable=False)

    status = Column(
        String(30),
        nullable=False,
        default="uploaded"
    )

    transcription_progress = Column(
        Float,
        nullable=False,
        default=0
    )

    transcription_started_at = Column(
        DateTime(timezone=True),
        nullable=True
    )

    transcription_completed_at = Column(
        DateTime(timezone=True),
        nullable=True
    )

    transcription_elapsed_seconds = Column(
        Float,
        nullable=True
    )

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now()
    )
