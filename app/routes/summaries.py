
import json
import re
import time
import unicodedata
from io import BytesIO

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.dependencies import get_db, get_current_user
from app.models.user import User
from app.models.recording import Recording
from app.models.transcription import Transcription
from app.models.summary import Summary

from app.services.summarization import (
    is_refusal_response,
    summarize_text,
    stream_summary_events
)
from app.services.export import (
    build_summary_docx,
    build_summary_pdf
)


router = APIRouter(
    prefix="/api/recordings",
    tags=["Summaries"]
)


INTERNAL_PROMPT_MARKER_PATTERN = re.compile(
    r"\b(?:RINGKASAN|TRANSKRIPSI)(?:[\s_:\-]+)(?:SUMBER|BAGIAN)"
    r"(?![A-Za-zÀ-ÿ])"
    r"|\bSUMBER(?:[\s_:\-]+)INTERNAL(?![A-Za-zÀ-ÿ])",
    re.IGNORECASE
)


# ==========================================
# 1. PEMISAHAN BAGIAN RINGKASAN
# ==========================================

def get_summary_section_name(line: str):
    """Mengembalikan nama bagian jika satu baris adalah heading ringkasan."""
    normalized_heading = re.sub(r"[*_#`]", "", line)
    normalized_heading = re.sub(
        r"[\s\-–—_:;,.!?]+",
        " ",
        normalized_heading
    ).strip().casefold()

    headings = {
        "ringkasan materi": "summary",
        "poin poin penting": "key_points",
        "poin penting": "key_points",
        "kesimpulan": "conclusion"
    }

    return headings.get(normalized_heading)


def split_summary_sections(summary_text: str):
    """Memisahkan hasil Ollama yang memiliki tiga heading standar.

    Jika format tiga bagian tidak lengkap, teks dipertahankan sebagai ringkasan
    lama agar data tersimpan tetap kompatibel tanpa perlu diubah.
    """
    original_text = summary_text.strip() if isinstance(summary_text, str) else ""
    section_lines = {
        "summary": [],
        "key_points": [],
        "conclusion": []
    }
    found_sections = set()
    active_section = None

    for line in original_text.splitlines():
        section_name = get_summary_section_name(line)

        if section_name is not None:
            found_sections.add(section_name)
            active_section = section_name
            continue

        if active_section is not None:
            section_lines[active_section].append(line)

    is_structured = found_sections == set(section_lines)

    if not is_structured:
        return {
            "summary": original_text,
            "key_points_text": "",
            "conclusion": "",
            "is_structured": False
        }

    return {
        "summary": "\n".join(section_lines["summary"]).strip(),
        "key_points_text": "\n".join(
            section_lines["key_points"]
        ).strip(),
        "conclusion": "\n".join(
            section_lines["conclusion"]
        ).strip(),
        "is_structured": True
    }


def extract_key_points(summary_text: str):
    key_points = []
    seen_points = set()
    sections = split_summary_sections(summary_text)

    if not sections["is_structured"]:
        return key_points

    for line in sections["key_points_text"].splitlines():

        match = re.match(
            r"^\s*(?:[-*•]\s+|\d+[.)]\s+)(.+?)\s*$",
            line
        )

        if match is None:
            continue

        point = re.sub(r"\s+", " ", match.group(1)).strip()

        if not point:
            continue

        point_key = point.casefold()

        if point_key in seen_points:
            continue

        seen_points.add(point_key)
        key_points.append(point)

    return key_points


def load_stored_key_points(raw_key_points: str):
    try:
        key_points = json.loads(raw_key_points) if raw_key_points else []
    except (json.JSONDecodeError, TypeError):
        return []

    return key_points if isinstance(key_points, list) else []


def build_summary_response(
    recording_id: int,
    summary_text: str,
    stored_key_points: str,
    created_at: str,
    processing_seconds: float | None
):
    """Menyiapkan respons terpisah sambil mempertahankan teks asli di database."""
    sections = split_summary_sections(summary_text)

    key_points = (
        extract_key_points(summary_text)
        if sections["is_structured"]
        else load_stored_key_points(stored_key_points)
    )

    return {
        "recording_id": recording_id,
        "summary": sections["summary"],
        "key_points": key_points,
        "conclusion": sections["conclusion"],
        "processing_seconds": processing_seconds,
        "created_at": created_at
    }


def contains_internal_prompt_marker(summary_text: str) -> bool:
    if not isinstance(summary_text, str):
        return False

    return INTERNAL_PROMPT_MARKER_PATTERN.search(summary_text) is not None


def is_valid_summary(summary_text: str) -> bool:
    if not isinstance(summary_text, str):
        return False

    normalized_text = summary_text.strip()

    return (
        bool(normalized_text) and
        not is_refusal_response(normalized_text) and
        not contains_internal_prompt_marker(normalized_text)
    )


def build_export_filename(recording_name: str, export_format: str) -> str:
    """Membuat nama file unduhan ASCII yang aman untuk header HTTP."""
    base_name = recording_name.rsplit(".", 1)[0]
    normalized_name = unicodedata.normalize("NFKD", base_name)
    ascii_name = normalized_name.encode("ascii", "ignore").decode("ascii")
    safe_name = re.sub(r"[^A-Za-z0-9]+", "-", ascii_name).strip("-")

    if not safe_name:
        safe_name = "Rekaman"

    return f"LectureAI_Ringkasan_{safe_name}.{export_format}"


# ==========================================
# 2. SIMPAN RINGKASAN
# ==========================================

def save_summary(
    db: Session,
    recording_id: int,
    user_id: int,
    summary_text: str,
    key_points: list,
    processing_seconds: float
):
    if not is_valid_summary(summary_text):
        raise ValueError(
            "AI tidak menghasilkan ringkasan yang valid."
        )

    summary = db.query(Summary).filter(
        Summary.recording_id == recording_id,
        Summary.user_id == user_id
    ).first()

    if summary is None:
        summary = Summary(
            recording_id=recording_id,
            user_id=user_id,
            summary_text=summary_text,
            key_points=json.dumps(
                key_points,
                ensure_ascii=False
            ),
            processing_seconds=processing_seconds
        )

        db.add(summary)

    else:
        summary.summary_text = summary_text
        summary.key_points = json.dumps(
            key_points,
            ensure_ascii=False
        )
        summary.processing_seconds = processing_seconds

    db.commit()
    db.refresh(summary)

    return summary


# ==========================================
# 3. BUAT RINGKASAN TANPA STREAMING
# ==========================================

@router.post("/{recording_id}/summarize")
def create_summary(
    recording_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Periksa kepemilikan rekaman.
    recording = db.query(Recording).filter(
        Recording.id == recording_id,
        Recording.user_id == current_user.id
    ).first()

    if recording is None:
        raise HTTPException(
            status_code=404,
            detail="Rekaman tidak ditemukan."
        )

    # Ambil transkripsi.
    transcription = db.query(Transcription).filter(
        Transcription.recording_id == recording_id,
        Transcription.user_id == current_user.id
    ).first()

    if transcription is None:
        raise HTTPException(
            status_code=404,
            detail="Transkripsi belum tersedia."
        )

    try:
        process_started_at = time.perf_counter()

        summary_text = summarize_text(
            transcription.full_text
        )

        processing_seconds = round(
            time.perf_counter() - process_started_at,
            1
        )

        summary_text = summary_text.strip()

        if not is_valid_summary(summary_text):
            raise ValueError(
                "AI tidak menghasilkan ringkasan yang valid."
            )

        key_points = extract_key_points(summary_text)

        summary = save_summary(
            db=db,
            recording_id=recording_id,
            user_id=current_user.id,
            summary_text=summary_text,
            key_points=key_points,
            processing_seconds=processing_seconds
        )

        response_data = build_summary_response(
            recording_id=recording_id,
            summary_text=summary.summary_text,
            stored_key_points=summary.key_points,
            created_at=summary.created_at.isoformat(),
            processing_seconds=summary.processing_seconds
        )

        return {
            "message": "Ringkasan berhasil dibuat.",
            **response_data
        }

    except Exception as error:
        db.rollback()

        print(f"Kesalahan membuat ringkasan: {error}")

        raise HTTPException(
            status_code=500,
            detail="Gagal membuat ringkasan menggunakan AI lokal."
        )


# ==========================================
# 4. BUAT RINGKASAN DENGAN STREAMING
# ==========================================

@router.post("/{recording_id}/summarize/stream")
def create_summary_stream(
    recording_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Periksa kepemilikan rekaman.
    recording = db.query(Recording).filter(
        Recording.id == recording_id,
        Recording.user_id == current_user.id
    ).first()

    if recording is None:
        raise HTTPException(
            status_code=404,
            detail="Rekaman tidak ditemukan."
        )

    # Ambil transkripsi.
    transcription = db.query(Transcription).filter(
        Transcription.recording_id == recording_id,
        Transcription.user_id == current_user.id
    ).first()

    if transcription is None:
        raise HTTPException(
            status_code=404,
            detail="Transkripsi belum tersedia."
        )

    def generate_stream():

        collected_chunks = []

        try:
            process_started_at = time.perf_counter()

            # Jalankan proses Map-Reduce.
            for event in stream_summary_events(
                transcription.full_text
            ):

                # ----------------------------------
                # PROGRES PROSES
                # ----------------------------------

                if event["type"] == "progress":

                    progress_event = {
                        **event,
                        "elapsed_seconds": round(
                            time.perf_counter() - process_started_at,
                            1
                        )
                    }

                    yield (
                        json.dumps(
                            progress_event,
                            ensure_ascii=False
                        ) + "\n"
                    )

                # ----------------------------------
                # TOKEN RINGKASAN AKHIR
                # ----------------------------------

                elif event["type"] == "token":

                    content = event.get("content", "")

                    if content:
                        collected_chunks.append(content)

                        yield (
                            json.dumps(
                                {
                                    "type": "token",
                                    "content": content
                                },
                                ensure_ascii=False
                            ) + "\n"
                        )

            # ----------------------------------
            # VALIDASI HASIL
            # ----------------------------------

            summary_text = "".join(
                collected_chunks
            ).strip()

            processing_seconds = round(
                time.perf_counter() - process_started_at,
                1
            )

            if not is_valid_summary(summary_text):
                raise ValueError(
                    "Ollama tidak menghasilkan ringkasan yang valid."
                )

            # ----------------------------------
            # SIMPAN HASIL
            # ----------------------------------

            key_points = extract_key_points(
                summary_text
            )

            summary = save_summary(
                db=db,
                recording_id=recording_id,
                user_id=current_user.id,
                summary_text=summary_text,
                key_points=key_points,
                processing_seconds=processing_seconds
            )

            # ----------------------------------
            # KIRIM STATUS SELESAI
            # ----------------------------------

            response_data = build_summary_response(
                recording_id=recording_id,
                summary_text=summary.summary_text,
                stored_key_points=summary.key_points,
                created_at=summary.created_at.isoformat(),
                processing_seconds=summary.processing_seconds
            )

            yield (
                json.dumps(
                    {
                        "type": "complete",
                        **response_data
                    },
                    ensure_ascii=False
                ) + "\n"
            )

        except Exception as error:

            db.rollback()

            print(
                f"Kesalahan streaming ringkasan: {error}"
            )

            yield (
                json.dumps(
                    {
                        "type": "error",
                        "detail": (
                            "Gagal membuat ringkasan menggunakan AI lokal."
                        )
                    },
                    ensure_ascii=False
                ) + "\n"
            )

    return StreamingResponse(
        generate_stream(),
        media_type="application/x-ndjson",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no"
        }
    )


# ==========================================
# 5. AMBIL RINGKASAN YANG SUDAH TERSIMPAN
# ==========================================

@router.get("/{recording_id}/summary")
def get_summary(
    recording_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Periksa kepemilikan rekaman.
    recording = db.query(Recording).filter(
        Recording.id == recording_id,
        Recording.user_id == current_user.id
    ).first()

    if recording is None:
        raise HTTPException(
            status_code=404,
            detail="Rekaman tidak ditemukan."
        )

    summary = db.query(Summary).filter(
        Summary.recording_id == recording_id,
        Summary.user_id == current_user.id
    ).first()

    if summary is None:
        raise HTTPException(
            status_code=404,
            detail="Ringkasan belum tersedia."
        )

    if not is_valid_summary(summary.summary_text):
        raise HTTPException(
            status_code=404,
            detail="Ringkasan belum tersedia."
        )

    return build_summary_response(
        recording_id=recording_id,
        summary_text=summary.summary_text,
        stored_key_points=summary.key_points,
        created_at=summary.created_at.isoformat(),
        processing_seconds=summary.processing_seconds
    )


# ==========================================
# 6. EKSPOR RINGKASAN
# ==========================================

@router.get("/{recording_id}/summary/export")
def export_summary(
    recording_id: int,
    format: str = "pdf",
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    export_format = format.strip().lower()

    if export_format not in {"pdf", "docx"}:
        raise HTTPException(
            status_code=400,
            detail="Format ekspor harus berupa pdf atau docx."
        )

    recording = db.query(Recording).filter(
        Recording.id == recording_id,
        Recording.user_id == current_user.id
    ).first()

    if recording is None:
        raise HTTPException(
            status_code=404,
            detail="Rekaman tidak ditemukan."
        )

    summary = db.query(Summary).filter(
        Summary.recording_id == recording_id,
        Summary.user_id == current_user.id
    ).first()

    if summary is None or not is_valid_summary(summary.summary_text):
        raise HTTPException(
            status_code=404,
            detail="Ringkasan belum tersedia."
        )

    summary_data = build_summary_response(
        recording_id=recording_id,
        summary_text=summary.summary_text,
        stored_key_points=summary.key_points,
        created_at=summary.created_at.isoformat(),
        processing_seconds=summary.processing_seconds
    )

    if not any((
        summary_data["summary"],
        summary_data["key_points"],
        summary_data["conclusion"]
    )):
        raise HTTPException(
            status_code=404,
            detail="Ringkasan belum tersedia."
        )

    document_data = {
        **summary_data,
        "recording_name": recording.original_filename
    }

    if export_format == "pdf":
        file_content = build_summary_pdf(document_data)
        media_type = "application/pdf"
    else:
        file_content = build_summary_docx(document_data)
        media_type = (
            "application/vnd.openxmlformats-officedocument."
            "wordprocessingml.document"
        )

    filename = build_export_filename(
        recording.original_filename,
        export_format
    )

    return StreamingResponse(
        BytesIO(file_content),
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"'
        }
    )
