
from pathlib import Path

import requests
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from database import (
    engine,
    Base,
    ensure_recording_progress_columns,
    ensure_summary_processing_column
)

from app.models.user import User
from app.models.recording import Recording
from app.models.transcription import Transcription
from app.models.summary import Summary

from app.routes.auth import router as auth_router
from app.routes.recordings import router as recordings_router
from app.routes.summaries import router as summaries_router
from app.services.summarization import OLLAMA_MODEL


# Lokasi folder project
BASE_DIR = Path(__file__).resolve().parent
FRONTEND_DIR = BASE_DIR / "frontend"


# Membuat tabel database jika belum tersedia
Base.metadata.create_all(bind=engine)
ensure_recording_progress_columns()
ensure_summary_processing_column()


# Inisialisasi aplikasi
app = FastAPI(
    title="LectureAI",
    description="Aplikasi transkripsi dan ringkasan materi perkuliahan menggunakan AI lokal.",
    version="1.0.0"
)


# Mendaftarkan API
app.include_router(auth_router)
app.include_router(recordings_router)
app.include_router(summaries_router)


# Endpoint pemeriksaan server
@app.get("/health")
def health_check():
    return {"status": "healthy"}


@app.get("/api/ai/status")
def get_ai_status():
    """Memeriksa koneksi Ollama dan ketersediaan model ringkasan."""
    try:
        response = requests.get(
            "http://localhost:11434/api/tags",
            timeout=3
        )
        response.raise_for_status()
        payload = response.json()
        models = payload.get("models")

        if not isinstance(models, list):
            return {"status": "unreachable"}

        model_names = {
            model.get("name")
            for model in models
            if isinstance(model, dict) and isinstance(model.get("name"), str)
        }

        if OLLAMA_MODEL in model_names:
            return {
                "status": "active",
                "model": OLLAMA_MODEL
            }

        return {
            "status": "model_unavailable",
            "model": OLLAMA_MODEL
        }

    except (requests.RequestException, TypeError, ValueError):
        return {"status": "unreachable"}


# Menyajikan frontend
# Letakkan paling akhir agar tidak mengambil alih endpoint API.
app.mount(
    "/",
    StaticFiles(directory=str(FRONTEND_DIR), html=True),
    name="frontend"
)
