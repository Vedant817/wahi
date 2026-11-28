"""Backend boundaries; no model download, external network or microphone required."""

import asyncio
import io
import json
import unittest
import wave
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import HTTPException
from pydantic import ValidationError
from starlette.requests import Request

from backend import app as speech


def wav_bytes(seconds=0.25):
    output = io.BytesIO()
    with wave.open(output, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(16000)
        wav.writeframes(b"\0\0" * int(16000 * seconds))
    return output.getvalue()


def upload_request(data, language="en"):
    boundary = "wahi-test-boundary"
    body = (
        f'--{boundary}\r\nContent-Disposition: form-data; name="language"\r\n\r\n{language}\r\n'
        f'--{boundary}\r\nContent-Disposition: form-data; name="audio"; filename="sample.wav"\r\n'
        'Content-Type: audio/wav\r\n\r\n'
    ).encode() + data + f"\r\n--{boundary}--\r\n".encode()

    async def receive():
        return {"type": "http.request", "body": body, "more_body": False}

    return Request({
        "type": "http", "method": "POST", "path": "/api/transcribe",
        "headers": [(b"content-type", f"multipart/form-data; boundary={boundary}".encode())],
    }, receive)


class AudioBoundaries(unittest.TestCase):
    def test_valid_wav_decodes_to_float_16khz(self):
        result = speech.decode_bounded_audio(wav_bytes())
        self.assertEqual(result.dtype.name, "float32")
        self.assertEqual(result.size, 4000)

    def test_undecodable_input_is_rejected(self):
        with self.assertRaises(speech.AudioValidationError):
            speech.decode_bounded_audio(b"not audio")

    def test_decoded_duration_is_bounded(self):
        with self.assertRaisesRegex(speech.AudioValidationError, "60 seconds"):
            speech.decode_bounded_audio(wav_bytes(60.1))

    def test_empty_audio_is_rejected(self):
        with self.assertRaisesRegex(speech.AudioValidationError, "too short"):
            speech.decode_bounded_audio(wav_bytes(0))


class ApiBoundaries(unittest.IsolatedAsyncioTestCase):
    async def test_readiness_does_not_claim_available_while_loading(self):
        runtime = speech.SpeechRuntime()
        self.assertFalse(runtime.snapshot()["available"])
        self.assertEqual(runtime.snapshot()["status"], "loading")

    async def test_unavailable_model_returns_explicit_503(self):
        with patch.object(speech, "runtime", speech.SpeechRuntime()):
            with self.assertRaises(HTTPException) as raised:
                await speech.transcribe(upload_request(wav_bytes()))
            self.assertEqual(raised.exception.status_code, 503)

    async def test_transcribes_uploaded_audio_and_does_not_cache_it(self):
        runtime = speech.SpeechRuntime()
        runtime.status = "available"
        runtime.model = SimpleNamespace(transcribe=lambda *_args, **_opts: ([SimpleNamespace(text=" Hello ")], None))
        with patch.object(speech, "runtime", runtime):
            response = await speech.transcribe(upload_request(wav_bytes(), "en"))
        self.assertEqual(json.loads(response.body), {"text": "Hello", "language": "en"})
        self.assertEqual(response.headers["cache-control"], "no-store")

    async def test_language_and_size_limits(self):
        runtime = speech.SpeechRuntime()
        runtime.status = "available"
        runtime.model = object()
        with patch.object(speech, "runtime", runtime):
            for data, language, code in [(wav_bytes(), "xx", 400), (b"a" * (speech.MAX_AUDIO_BYTES + 1), "en", 413)]:
                with self.assertRaises(HTTPException) as raised:
                    await speech.transcribe(upload_request(data, language))
                self.assertEqual(raised.exception.status_code, code)

    async def test_busy_model_returns_429(self):
        runtime = speech.SpeechRuntime()
        runtime.status = "available"
        runtime.model = object()
        runtime.slot.acquire()
        with patch.object(speech, "runtime", runtime):
            with self.assertRaises(HTTPException) as raised:
                await speech.transcribe(upload_request(wav_bytes()))
            self.assertEqual(raised.exception.status_code, 429)
        runtime.slot.release()

    async def test_tts_uses_bounded_stdin_and_wav_response(self):
        with patch.object(speech.shutil, "which", return_value="/usr/bin/espeak-ng"), patch.object(speech, "synthesize_local", return_value=b"RIFFtest") as synth:
            response = await speech.speak_local(speech.SpeechText(text="Hello", language="en"))
        self.assertEqual(response.media_type, "audio/wav")
        self.assertEqual(response.body, b"RIFFtest")
        synth.assert_called_once_with("Hello", "en")
        with self.assertRaises(ValidationError):
            speech.SpeechText(text="a" * 1501)

    async def test_tts_repairs_streaming_wav_lengths(self):
        data = bytearray(wav_bytes())
        data[4:8] = b"\xff" * 4
        data[40:44] = b"\xff" * 4
        with patch.object(speech.subprocess, "run", return_value=SimpleNamespace(stdout=bytes(data))):
            result = speech.synthesize_local("Hello", "en")
        with wave.open(io.BytesIO(result), "rb") as wav:
            self.assertEqual(wav.getnframes(), 4000)

    async def test_chunked_request_bound_is_enforced_before_parsing(self):
        async def app(_scope, receive, _send):
            await receive()

        async def receive():
            return {"type": "http.request", "body": b"a" * (speech.MAX_REQUEST_BYTES + 1), "more_body": False}

        sent = []

        async def send(message):
            sent.append(message)

        await speech.BoundBodyMiddleware(app)({"type": "http"}, receive, send)
        self.assertEqual(sent[0]["status"], 413)


if __name__ == "__main__":
    unittest.main()
