"""Free, local-only speech transcription, synthesis, and ephemeral room sync.
Audio remains in memory for one request and is never persisted."""

import io
import os
import re
import secrets
import shutil
import struct
import subprocess
import threading
import time
from contextlib import asynccontextmanager
from typing import Any, Literal

import av
import numpy as np
from fastapi import FastAPI, HTTPException, Request, Response
from pydantic import BaseModel, Field, field_validator
from starlette.concurrency import run_in_threadpool
from starlette.formparsers import MultiPartParser
from starlette.responses import JSONResponse

MODEL_NAME = os.environ.get("WAHI_WHISPER_MODEL", "small")
MAX_AUDIO_BYTES = 8 * 1024 * 1024
MAX_REQUEST_BYTES = MAX_AUDIO_BYTES + 64 * 1024
MAX_SECONDS = 60
SAMPLE_RATE = 16000
MAX_ROOMS = 200
ROOM_TTL_SECONDS = 24 * 3600
MAX_ROOM_BYTES = 128 * 1024
ROOM_RE = re.compile(r"^[a-f0-9]{32}$")

# Starlette normally spools uploads >1MB to disk. Our ASGI bound is below this
# threshold, so the original audio never creates a temporary file.
MultiPartParser.spool_max_size = MAX_REQUEST_BYTES + 1


class AudioValidationError(ValueError):
    pass


class BodyTooLarge(Exception):
    pass


class BoundBodyMiddleware:
    """Bound chunked and Content-Length bodies before multipart parsing."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        size = 0

        async def bounded_receive():
            nonlocal size
            message = await receive()
            size += len(message.get("body", b""))
            if size > MAX_REQUEST_BYTES:
                raise BodyTooLarge()
            return message

        try:
            await self.app(scope, bounded_receive, send)
        except BodyTooLarge:
            await JSONResponse({"detail": "Audio request exceeds the 8 MiB upload limit."}, status_code=413)(scope, receive, send)


class SpeechRuntime:
    def __init__(self):
        self.status = "loading"
        self.error = None
        self.model = None
        self.slot = threading.BoundedSemaphore(1)

    def load(self):
        try:
            from faster_whisper import WhisperModel

            self.model = WhisperModel(
                MODEL_NAME,
                device="cpu",
                compute_type="int8",
                cpu_threads=int(os.environ.get("WAHI_CPU_THREADS", "2")),
                num_workers=1,
                download_root=os.environ.get("WHISPER_CACHE", "/models"),
            )
            self.status = "available"
        except Exception as error:
            self.model = None
            self.error = (
                f"Local model download/load failed ({type(error).__name__}). "
                f"The first startup needs internet to download the free {MODEL_NAME} model. "
                "Check connectivity and restart the speech service."
            )
            self.status = "error"

    def snapshot(self):
        return {
            "status": self.status,
            "available": self.status == "available" and self.model is not None,
            "model": MODEL_NAME,
            "engine": "faster-whisper",
            "error": self.error,
            "ttsAvailable": shutil.which("espeak-ng") is not None,
        }


runtime = SpeechRuntime()


class RoomStore:
    """Bounded in-memory room state for optional cross-device sync (no auth/accounts).

    Every room carries a generation token that changes whenever the room is
    recreated after expiry. A client that kept an old revision cannot
    overwrite a freshly recreated snapshot it never reviewed. A full relay
    refuses a new room instead of evicting one that is still in use.
    """

    def __init__(self):
        self._lock = threading.Lock()
        # room -> (last_seen, generation, revision, state)
        self._rooms: dict[str, tuple[float, int, int, dict[str, Any]]] = {}
        self._next_generation = 1

    def _issue_generation(self) -> int:
        # Generations must stay unique for clients that still hold one after
        # this process restarts. 1 is reserved as "not seeded". The value stays
        # inside the safe integers the browser accepts.
        if self._next_generation <= 1:
            self._next_generation = int(time.time() * 1000) * 1000 + secrets.randbelow(1000) + 1
        generation = self._next_generation
        self._next_generation += 1
        if self._next_generation >= 9_007_199_254_740_991:
            self._next_generation = 1
        return generation

    def _prune(self, now: float) -> None:
        expired = [k for k, (ts, _, _, _) in self._rooms.items() if now - ts > ROOM_TTL_SECONDS]
        for k in expired:
            del self._rooms[k]

    def get(self, room: str) -> tuple[int, int, dict[str, Any] | None]:
        now = time.time()
        with self._lock:
            self._prune(now)
            entry = self._rooms.get(room)
            if entry is None:
                return (0, 0, None)
            return (entry[2], entry[1], entry[3])

    def put(
        self,
        room: str,
        state: dict[str, Any],
        expected_revision: int,
        expected_generation: int | None,
    ) -> tuple[bool, int, int, dict[str, Any] | None]:
        now = time.time()
        sanitized = {**state, "voiceProfile": None}
        with self._lock:
            self._prune(now)
            existing = self._rooms.get(room)
            if existing is not None:
                _ts, generation, revision, current = existing
                if expected_generation != generation or expected_revision != revision:
                    return False, revision, generation, current
                self._rooms[room] = (now, generation, revision + 1, sanitized)
                return True, revision + 1, generation, sanitized
            # Creating a room requires a clean slate; a recreated room always
            # receives a generation that has never been used before.
            if expected_revision != 0 or expected_generation is not None:
                return False, 0, 0, None
            # A full relay refuses the new room. Evicting the oldest room would
            # drop an order another browser is still using.
            if len(self._rooms) >= MAX_ROOMS:
                return False, 0, 0, None
            generation = self._issue_generation()
            self._rooms[room] = (now, generation, 1, sanitized)
            return True, 1, generation, sanitized


rooms = RoomStore()


@asynccontextmanager
async def lifespan(_app):
    # Do not block the main screen or process-health check on a model download.
    threading.Thread(target=runtime.load, daemon=True, name="speech-model-loader").start()
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(BoundBodyMiddleware)


@app.get("/healthz")
async def health():
    return {"status": "ok"}


@app.get("/api/speech-status")
async def speech_status():
    return runtime.snapshot()


class SpeechText(BaseModel):
    text: str = Field(min_length=1, max_length=1500)
    language: Literal["hi", "en"] = "hi"

    @field_validator("text")
    @classmethod
    def non_blank(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Speech text cannot be blank.")
        return stripped


tts_slot = threading.BoundedSemaphore(1)


def synthesize_local(text: str, language: str) -> bytes:
    result = subprocess.run(
        ["espeak-ng", "--stdout", "--stdin", "-v", language, "-s", "145"],
        input=text.encode("utf-8"),
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        check=True,
        timeout=10,
    )
    # espeak writes a streaming WAV with placeholder lengths to stdout. Repair
    # those lengths so browser decoders see a finite, self-contained recording.
    wav = bytearray(result.stdout)
    if len(wav) < 44 or wav[:4] != b"RIFF" or wav[8:12] != b"WAVE":
        raise OSError("Invalid synthesized audio")
    struct.pack_into("<I", wav, 4, len(wav) - 8)
    offset = 12
    while offset + 8 <= len(wav):
        chunk_size = struct.unpack_from("<I", wav, offset + 4)[0]
        if wav[offset:offset + 4] == b"data":
            struct.pack_into("<I", wav, offset + 4, len(wav) - offset - 8)
            break
        offset += 8 + chunk_size + (chunk_size % 2)
    return bytes(wav)


@app.post("/api/speak")
async def speak_local(speech: SpeechText):
    if shutil.which("espeak-ng") is None:
        raise HTTPException(status_code=503, detail="Local speech synthesis is unavailable.")
    acquired = await run_in_threadpool(tts_slot.acquire, True, 1.5)
    if not acquired:
        raise HTTPException(status_code=429, detail="Local speech synthesis is busy. Retry shortly.")
    try:
        try:
            wav = await run_in_threadpool(synthesize_local, speech.text, speech.language)
        except (OSError, subprocess.SubprocessError):
            raise HTTPException(status_code=503, detail="Local speech synthesis failed. Retry or restart the speech service.") from None
        return Response(wav, media_type="audio/wav", headers={"Cache-Control": "no-store"})
    finally:
        tts_slot.release()


def decode_bounded_audio(data: bytes) -> np.ndarray:
    """Decode incrementally: compressed uploads cannot expand beyond 60 seconds."""
    samples = []
    count = 0
    # Force a self-contained recording container. Do not auto-open playlists or
    # arbitrary media formats that can reference other files/network resources.
    if data.startswith(b"RIFF") and data[8:12] == b"WAVE":
        input_format = "wav"
    elif data.startswith(b"OggS"):
        input_format = "ogg"
    elif data.startswith(b"\x1aE\xdf\xa3"):
        input_format = "matroska,webm"
    elif len(data) >= 12 and data[4:8] == b"ftyp":
        input_format = "mov,mp4,m4a,3gp,3g2,mj2"
    else:
        raise AudioValidationError("Record using WebM, OGG, MP4 or WAV audio.")
    try:
        with av.open(io.BytesIO(data), format=input_format) as container:
            if not container.streams.audio:
                raise AudioValidationError("The upload contains no audio stream.")
            resampler = av.AudioResampler(format="fltp", layout="mono", rate=SAMPLE_RATE)

            def append(frame):
                nonlocal count
                values = frame.to_ndarray().reshape(-1)
                count += values.size
                if count > SAMPLE_RATE * MAX_SECONDS:
                    raise AudioValidationError("Recordings must be 60 seconds or shorter.")
                samples.append(values)

            for frame in container.decode(audio=0):
                for converted in resampler.resample(frame):
                    append(converted)
            for converted in resampler.resample(None):
                append(converted)
    except AudioValidationError:
        raise
    except Exception:
        raise AudioValidationError("Audio could not be decoded. Record again using WebM, OGG, MP4 or WAV.") from None
    if count < SAMPLE_RATE // 10:
        raise AudioValidationError("The recording is empty or too short.")
    return np.concatenate(samples).astype(np.float32, copy=False)


def transcribe_bytes(data: bytes, language: str):
    audio = decode_bounded_audio(data)
    segments, info = runtime.model.transcribe(
        audio,
        language=None if language == "auto" else language,
        beam_size=1,
        best_of=1,
        temperature=0,
        vad_filter=True,
        condition_on_previous_text=False,
        repetition_penalty=1.15,
        no_repeat_ngram_size=3,
        hallucination_silence_threshold=1.5,
    )
    # Return text to the requesting browser only; never print or persist it.
    text = " ".join(segment.text.strip() for segment in segments).strip()
    detected = getattr(info, "language", language) if info else language
    return {"text": text, "language": language, "detectedLanguage": detected}


@app.post("/api/transcribe")
async def transcribe(request: Request):
    if runtime.status != "available" or runtime.model is None:
        detail = runtime.error or "The local speech model is downloading/loading. Wait for readiness and retry."
        raise HTTPException(status_code=503, detail=detail)
    async with request.form(max_files=1, max_fields=1, max_part_size=MAX_REQUEST_BYTES) as form:
        language = form.get("language", "hi")
        if language not in ("hi", "en", "auto"):
            raise HTTPException(status_code=400, detail="Language must be hi, en or auto.")
        audio = form.get("audio")
        if audio is None or not hasattr(audio, "read"):
            raise HTTPException(status_code=400, detail="Provide a recorded audio file in the audio field.")
        data = await audio.read(MAX_AUDIO_BYTES + 1)
        if len(data) > MAX_AUDIO_BYTES:
            raise HTTPException(status_code=413, detail="Recording exceeds the 8 MiB upload limit.")
        if not data:
            raise HTTPException(status_code=400, detail="The recording is empty.")
        # Acquire inference slot only after upload bytes are buffered in memory.
        if not runtime.slot.acquire(blocking=False):
            raise HTTPException(status_code=429, detail="Another transcription is running. Wait and retry.")
        try:
            result = await run_in_threadpool(transcribe_bytes, data, language)
            return JSONResponse(result, headers={"Cache-Control": "no-store"})
        except AudioValidationError as error:
            raise HTTPException(status_code=400, detail=str(error)) from None
        except Exception as error:
            raise HTTPException(status_code=500, detail=f"Local transcription failed ({type(error).__name__}). Retry or restart the speech service.") from None
        finally:
            runtime.slot.release()


def _validate_room(room: str) -> str:
    clean = room.strip().lower()
    if not ROOM_RE.fullmatch(clean):
        raise HTTPException(status_code=400, detail="Use a valid 32-character WAHI room code.")
    return clean


@app.get("/api/rooms/{room}")
async def get_room(room: str):
    clean = _validate_room(room)
    revision, generation, state = rooms.get(clean)
    if state is None:
        raise HTTPException(status_code=404, detail="Room has no saved state yet.")
    return JSONResponse(
        {"revision": revision, "generation": generation, "state": state},
        headers={"Cache-Control": "no-store"},
    )


@app.put("/api/rooms/{room}")
async def put_room(room: str, request: Request):
    clean = _validate_room(room)
    raw = await request.body()
    if len(raw) > MAX_ROOM_BYTES:
        raise HTTPException(status_code=413, detail="Room payload exceeds the 128 KiB limit.")
    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload.") from None
    state = payload.get("state") if isinstance(payload, dict) else None
    if (
        not isinstance(state, dict)
        or state.get("version") != 1
        or state.get("room") != clean
        or not isinstance(state.get("jobs"), list)
        or len(state["jobs"]) > 1
        or type(state.get("updatedAt")) is not int
    ):
        raise HTTPException(status_code=400, detail="Invalid workspace state.")
    expected_revision = payload.get("expectedRevision")
    if type(expected_revision) is not int or expected_revision < 0:
        raise HTTPException(status_code=400, detail="Supply the room revision you reviewed.")
    expected_generation = payload.get("expectedGeneration")
    if expected_generation is not None and type(expected_generation) is not int:
        raise HTTPException(status_code=400, detail="Supply the room generation you reviewed.")
    written, revision, generation, stored = rooms.put(clean, state, expected_revision, expected_generation)
    return JSONResponse(
        {"revision": revision, "generation": generation, "state": stored},
        status_code=200 if written else 409,
        headers={"Cache-Control": "no-store"},
    )
