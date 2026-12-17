
import os
import uuid
import json
import threading
import time
from datetime import datetime
import av

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    UploadFile,
    File,
    BackgroundTasks,
    status
)
from sqlalchemy.orm import Session

from database import SessionLocal
from app.core.dependencies import get_db, get_current_user
from app.models.user import User
from app.models.recording import Recording
from app.models.transcription import Transcription
from app.services.transcription import (
    load_whisper_model,
    transcribe_audio
)


router = APIRouter(
    prefix="/api/recordings",
    tags=["Recordings"]
)


# ==========================================
# KONFIGURASI
# ==========================================

AUDIO_DIR = "storage/audio"
os.makedirs(AUDIO_DIR, exist_ok=True)

ALLOWED_EXTENSIONS = {
    ".mp3",
    ".wav",
    ".m4a",
    ".ogg",
    ".flac"
}

MAX_FILE_SIZE = 200 * 1024 * 1024

# Model Whisper dimuat sekali dan digunakan kembali
whisper_model = None

# Memastikan transkripsi berjalan satu per satu
transcription_lock = threading.Lock()


def get_elapsed_seconds(recording: Recording) -> float | None:
    if recording.transcription_started_at is None:
        return recording.transcription_elapsed_seconds

    finished_at = recording.transcription_completed_at
    current_time = finished_at or datetime.utcnow()

    return max(
        0,
        round(
            (current_time - recording.transcription_started_at).total_seconds(),
            1
        )
    )


# ==========================================
# BACKGROUND TRANSCRIPTION
# ==========================================

def process_transcription(recording_id: int):

    db = SessionLocal()

    try:
        with transcription_lock:

            recording = (
                db.query(Recording)
                .filter(Recording.id == recording_id)
                .first()
            )

            if recording is None:
                return

            # Memeriksa keberadaan file audio
            if not os.path.exists(recording.file_path):
                recording.status = "failed"
                db.commit()
                return

            # Membaca durasi audio
            with av.open(recording.file_path) as audio:
                duration = audio.duration / av.time_base

            # Memuat model Whisper jika belum tersedia
            global whisper_model

            if whisper_model is None:
                whisper_model = load_whisper_model()

            # Menjalankan transkripsi
            last_progress_commit = 0.0

            def update_transcription_progress(
                processed_seconds: float
            ):
                nonlocal last_progress_commit

                if duration <= 0:
                    return

                progress = min(
                    99.0,
                    round((processed_seconds / duration) * 100, 1)
                )

                recording.transcription_progress = max(
                    recording.transcription_progress or 0,
                    progress
                )
                recording.transcription_elapsed_seconds = (
                    get_elapsed_seconds(recording)
                )

                current_monotonic_time = time.monotonic()

                if current_monotonic_time - last_progress_commit >= 0.5:
                    db.commit()
                    last_progress_commit = current_monotonic_time

            result = transcribe_audio(
                whisper_model,
                recording.file_path,
                update_transcription_progress
            )

            # Mengubah segmen menjadi JSON
            segments_json = json.dumps(
                result["segments"],
                ensure_ascii=False
            )

            # Memeriksa apakah hasil transkripsi sudah ada
            transcription = (
                db.query(Transcription)
                .filter(
                    Transcription.recording_id == recording.id
                )
                .first()
            )

            if transcription is None:

                transcription = Transcription(
                    recording_id=recording.id,
                    user_id=recording.user_id,
                    full_text=result["full_text"],
                    segments=segments_json,
                    language=result["language"],
                    duration=duration
                )

                db.add(transcription)

            else:

                transcription.full_text = result["full_text"]
                transcription.segments = segments_json
                transcription.language = result["language"]
                transcription.duration = duration

            # Menandai proses selesai
            recording.status = "completed"
            recording.transcription_progress = 100
            recording.transcription_completed_at = datetime.utcnow()
            recording.transcription_elapsed_seconds = (
                get_elapsed_seconds(recording)
            )

            db.commit()

    except Exception as error:

        db.rollback()

        print(
            f"Transkripsi recording {recording_id} gagal: {error}"
        )

        recording = (
            db.query(Recording)
            .filter(Recording.id == recording_id)
            .first()
        )

        if recording is not None:
            recording.status = "failed"
            recording.transcription_completed_at = datetime.utcnow()
            recording.transcription_elapsed_seconds = (
                get_elapsed_seconds(recording)
            )
            db.commit()

    finally:
        db.close()


# ==========================================
# UPLOAD RECORDING
# ==========================================

@router.post("/upload", status_code=status.HTTP_201_CREATED)
def upload_recording(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):

    original_filename = os.path.basename(
        file.filename or ""
    )

    extension = os.path.splitext(
        original_filename
    )[1].lower()

    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Format audio tidak didukung."
        )

    stored_filename = f"{uuid.uuid4().hex}{extension}"

    file_path = os.path.join(
        AUDIO_DIR,
        stored_filename
    )

    total_size = 0

    try:

        with open(file_path, "wb") as audio_file:

            while True:

                chunk = file.file.read(1024 * 1024)

                if not chunk:
                    break

                total_size += len(chunk)

                if total_size > MAX_FILE_SIZE:
                    raise HTTPException(
                        status_code=413,
                        detail="Ukuran file melebihi batas 200 MB."
                    )

                audio_file.write(chunk)

        if total_size == 0:
            raise HTTPException(
                status_code=400,
                detail="File audio kosong."
            )

        new_recording = Recording(
            user_id=current_user.id,
            original_filename=original_filename,
            stored_filename=stored_filename,
            file_path=file_path,
            status="uploaded"
        )

        db.add(new_recording)
        db.commit()
        db.refresh(new_recording)

        return {
            "message": "Rekaman berhasil diunggah.",
            "recording_id": new_recording.id,
            "filename": new_recording.original_filename,
            "status": new_recording.status
        }

    except Exception:

        db.rollback()

        if os.path.exists(file_path):
            os.remove(file_path)

        raise

    finally:
        file.file.close()


# ==========================================
# GET ALL RECORDINGS
# ==========================================

@router.get("/")
def get_recordings(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):

    recordings = (
        db.query(Recording)
        .filter(Recording.user_id == current_user.id)
        .order_by(Recording.created_at.desc())
        .all()
    )

    return [
        {
            "id": recording.id,
            "filename": recording.original_filename,
            "status": recording.status,
            "transcription_progress": (
                recording.transcription_progress or 0
            ),
            "elapsed_seconds": get_elapsed_seconds(recording),
            "total_processing_seconds": (
                recording.transcription_elapsed_seconds
                if recording.status in {"completed", "failed"}
                else None
            ),
            "created_at": recording.created_at
        }
        for recording in recordings
    ]


# ==========================================
# START TRANSCRIPTION
# ==========================================

@router.post("/{recording_id}/transcribe")
def start_transcription(
    recording_id: int,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):

    recording = (
        db.query(Recording)
        .filter(
            Recording.id == recording_id,
            Recording.user_id == current_user.id
        )
        .first()
    )

    if recording is None:
        raise HTTPException(
            status_code=404,
            detail="Rekaman tidak ditemukan."
        )

    if recording.status == "processing":
        raise HTTPException(
            status_code=409,
            detail="Rekaman sedang diproses."
        )

    if not os.path.exists(recording.file_path):
        raise HTTPException(
            status_code=404,
            detail="File audio tidak ditemukan."
        )

    # Mengubah status sebelum proses background dimulai
    recording.status = "processing"
    recording.transcription_progress = 0
    recording.transcription_started_at = datetime.utcnow()
    recording.transcription_completed_at = None
    recording.transcription_elapsed_seconds = 0
    db.commit()

    # Menjalankan transkripsi di background
    background_tasks.add_task(
        process_transcription,
        recording.id
    )

    return {
        "message": "Transkripsi berhasil dimulai.",
        "recording_id": recording.id,
        "status": "processing",
        "progress": recording.transcription_progress,
        "elapsed_seconds": recording.transcription_elapsed_seconds
    }


# ==========================================
# GET TRANSCRIPTION PROGRESS
# ==========================================

@router.get("/{recording_id}/progress")
def get_transcription_progress(
    recording_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):

    recording = (
        db.query(Recording)
        .filter(
            Recording.id == recording_id,
            Recording.user_id == current_user.id
        )
        .first()
    )

    if recording is None:
        raise HTTPException(
            status_code=404,
            detail="Rekaman tidak ditemukan."
        )

    elapsed_seconds = get_elapsed_seconds(recording)

    return {
        "recording_id": recording.id,
        "status": recording.status,
        "progress": recording.transcription_progress or 0,
        "elapsed_seconds": elapsed_seconds,
        "total_processing_seconds": (
            recording.transcription_elapsed_seconds
            if recording.status in {"completed", "failed"}
            else None
        ),
        "started_at": recording.transcription_started_at,
        "completed_at": recording.transcription_completed_at
    }


# ==========================================
# GET TRANSCRIPTION RESULT
# ==========================================

@router.get("/{recording_id}/transcription")
def get_transcription(
    recording_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):

    recording = (
        db.query(Recording)
        .filter(
            Recording.id == recording_id,
            Recording.user_id == current_user.id
        )
        .first()
    )

    if recording is None:
        raise HTTPException(
            status_code=404,
            detail="Rekaman tidak ditemukan."
        )

    if recording.status == "processing":
        return {
            "message": "Transkripsi masih diproses.",
            "status": "processing"
        }

    if recording.status == "failed":
        return {
            "message": "Transkripsi gagal diproses.",
            "status": "failed"
        }

    transcription = (
        db.query(Transcription)
        .filter(
            Transcription.recording_id == recording.id,
            Transcription.user_id == current_user.id
        )
        .first()
    )

    if transcription is None:
        raise HTTPException(
            status_code=404,
            detail="Hasil transkripsi belum tersedia."
        )

    return {
        "recording_id": recording.id,
        "filename": recording.original_filename,
        "status": recording.status,
        "language": transcription.language,
        "duration": transcription.duration,
        "full_text": transcription.full_text,
        "segments": json.loads(transcription.segments),
        "created_at": transcription.created_at
    }


# ==========================================
# GET RECORDING DETAIL
# ==========================================

@router.get("/{recording_id}")
def get_recording_detail(
    recording_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):

    recording = (
        db.query(Recording)
        .filter(
            Recording.id == recording_id,
            Recording.user_id == current_user.id
        )
        .first()
    )

    if recording is None:
        raise HTTPException(
            status_code=404,
            detail="Rekaman tidak ditemukan."
        )

    return {
        "id": recording.id,
        "filename": recording.original_filename,
        "status": recording.status,
        "created_at": recording.created_at
    }


# ==========================================
# DELETE RECORDING
# ==========================================

@router.delete("/{recording_id}")
def delete_recording(
    recording_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):

    recording = (
        db.query(Recording)
        .filter(
            Recording.id == recording_id,
            Recording.user_id == current_user.id
        )
        .first()
    )

    if recording is None:
        raise HTTPException(
            status_code=404,
            detail="Rekaman tidak ditemukan."
        )

    if recording.status == "processing":
        raise HTTPException(
            status_code=409,
            detail="Rekaman sedang diproses dan belum dapat dihapus."
        )

    if os.path.exists(recording.file_path):
        os.remove(recording.file_path)

    db.delete(recording)
    db.commit()

    return {
        "message": "Rekaman berhasil dihapus."
    }
