
import os
import tempfile
import wave

from collections.abc import Callable
from pathlib import Path

import av
import numpy as np

from faster_whisper import WhisperModel
from faster_whisper.audio import decode_audio


# ============================================================
# WHISPER MODEL CONFIGURATION
# ============================================================

DEFAULT_MODEL_PATH = (
    Path.home()
    / ".cache"
    / "huggingface"
    / "hub"
    / "models--mobiuslabsgmbh--faster-whisper-large-v3-turbo"
    / "snapshots"
    / "0a363e9161cbc7ed1431c9597a8ceaf0c4f78fcf"
)

MODEL_PATH = Path(
    os.getenv("LECTUREAI_WHISPER_MODEL_PATH", str(DEFAULT_MODEL_PATH))
)

NOISE_REDUCTION_FILTER = "afftdn=nr=10:nf=-50:tn=1"


def load_whisper_model():
    if not MODEL_PATH.exists():
        raise FileNotFoundError(
            f"Model Whisper tidak ditemukan: {MODEL_PATH}"
        )

    model = WhisperModel(
        str(MODEL_PATH),
        device="cpu",
        compute_type="int8",
        local_files_only=True
    )

    return model


# ============================================================
# AUDIO PREPROCESSING
# ============================================================

SAMPLE_RATE = 16000
NOISE_REDUCTION_FILTER = "nr=10:nf=-50:tn=1"


def preprocess_audio(audio_path: str, output_path: str):
    """Noise Reduction PyAV, mengikuti eksperimen F."""

    # Decode audio menjadi float32 mono 16 kHz.
    audio = decode_audio(
        str(audio_path),
        sampling_rate=SAMPLE_RATE,
    )

    graph = av.filter.Graph()

    source = graph.add(
        "abuffer",
        args=(
            f"time_base=1/{SAMPLE_RATE}:"
            f"sample_rate={SAMPLE_RATE}:"
            "sample_fmt=flt:channel_layout=mono"
        ),
    )

    denoise = graph.add(
        "afftdn",
        args=NOISE_REDUCTION_FILTER,
    )

    aformat = graph.add(
        "aformat",
        args=(
            f"sample_rates={SAMPLE_RATE}:"
            "sample_fmts=flt:channel_layouts=mono"
        ),
    )

    sink = graph.add("abuffersink")

    source.link_to(denoise)
    denoise.link_to(aformat)
    aformat.link_to(sink)
    graph.configure()

    chunks = []

    # Proses audio per 1.600 sampel.
    for offset in range(0, len(audio), 1600):
        block = audio[offset:offset + 1600]

        frame = av.AudioFrame.from_ndarray(
            block[np.newaxis, :],
            format="flt",
            layout="mono",
        )
        frame.sample_rate = SAMPLE_RATE

        source.push(frame)

        while True:
            try:
                result = sink.pull()
                chunks.append(
                    result.to_ndarray().reshape(-1)
                )
            except (
                av.error.BlockingIOError,
                av.error.EOFError,
            ):
                break

    # Flush sisa buffer filter.
    source.push(None)

    while True:
        try:
            result = sink.pull()
            chunks.append(
                result.to_ndarray().reshape(-1)
            )
        except (
            av.error.BlockingIOError,
            av.error.EOFError,
        ):
            break

    if not chunks:
        raise RuntimeError(
            "Noise Reduction tidak menghasilkan audio."
        )

    processed_audio = np.concatenate(chunks).astype(
        np.float32
    )

    if len(processed_audio) != len(audio):
        raise RuntimeError(
            f"Durasi audio berubah: {len(audio)} menjadi "
            f"{len(processed_audio)} sampel."
        )

    if not np.isfinite(processed_audio).all():
        raise RuntimeError(
            "Audio hasil preprocessing mengandung NaN atau Inf."
        )

    # Simpan dengan konversi PCM yang sama dengan eksperimen.
    pcm = (
        np.clip(processed_audio, -1.0, 1.0) * 32767.0
    ).astype("<i2")

    with wave.open(str(output_path), "wb") as output:
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(SAMPLE_RATE)
        output.writeframes(pcm.tobytes())

# ============================================================
# TRANSCRIPTION
# ============================================================

def transcribe_audio(
    model: WhisperModel,
    audio_path: str,
    on_segment_processed: Callable[[float], None] | None = None
):
    with tempfile.TemporaryDirectory() as temp_dir:
        processed_audio_path = (
            Path(temp_dir) / "processed_audio.wav"
        )

        # Noise Reduction
        preprocess_audio(
            audio_path,
            str(processed_audio_path)
        )

        # Whisper Large-v3-Turbo
        segments, info = model.transcribe(
            str(processed_audio_path),
            language="id",
            beam_size=5,
            temperature=[0.0, 0.2, 0.4, 0.6, 0.8, 1.0],
            condition_on_previous_text=False,
            vad_filter=False
        )

        transcription = []

        for segment in segments:
            transcription.append({
                "start": segment.start,
                "end": segment.end,
                "text": segment.text.strip()
            })

            if on_segment_processed is not None:
                on_segment_processed(segment.end)

        full_text = " ".join(
            segment["text"] for segment in transcription
        )

    return {
        "language": info.language,
        "language_probability": info.language_probability,
        "segments": transcription,
        "full_text": full_text
    }
