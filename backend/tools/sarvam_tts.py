import os
import io
import wave
import base64
from backend.tools.logger import log_api, log_error

try:
    from sarvamai import SarvamAI
except ImportError:  # SDK not installed
    SarvamAI = None

SARVAM_API_KEY = os.getenv("SARVAM_API_KEY", "")

MODEL = "bulbul:v3"
DEFAULT_SPEAKER = "priya"            # professional female voice (bulbul:v3)
DEFAULT_LANGUAGE = "en-IN"
CHAR_LIMIT = 1400                    # stay under bulbul:v3's per-request text cap

# Reuse a single client across calls.
_client = None


def _get_client():
    global _client
    if _client is None:
        if SarvamAI is None or not SARVAM_API_KEY:
            return None
        _client = SarvamAI(api_subscription_key=SARVAM_API_KEY)
    return _client


def _chunk(text: str, size: int = CHAR_LIMIT):
    """Split long text on word boundaries so each request stays within the cap."""
    text = text.strip()
    if len(text) <= size:
        return [text] if text else []
    chunks, current = [], ""
    for word in text.split():
        if len(current) + len(word) + 1 > size:
            chunks.append(current)
            current = word
        else:
            current = f"{current} {word}".strip()
    if current:
        chunks.append(current)
    return chunks


def text_to_speech(text: str, speaker: str = DEFAULT_SPEAKER,
                   language: str = DEFAULT_LANGUAGE) -> bytes:
    """
    Converts text to speech via the Sarvam AI SDK (bulbul:v3) and returns raw WAV
    audio bytes. Returns b"" on any failure so the caller can fall back to browser speech.
    """
    client = _get_client()
    if client is None:
        log_error("SarvamTTS", "Sarvam SDK unavailable or SARVAM_API_KEY not set.")
        return b""

    text = (text or "").strip()
    if not text:
        return b""

    audio_parts: list[bytes] = []
    try:
        for part in _chunk(text):
            log_api("SarvamTTS", f"Synthesizing {len(part)} chars (speaker={speaker}, {MODEL})...")
            resp = client.text_to_speech.convert(
                model=MODEL,
                text=part,
                target_language_code=language,
                speaker=speaker,
            )
            # Sarvam may split one request's audio across several segments — keep ALL of
            # them (taking only the first drops the middle/end of the sentence).
            for seg in (getattr(resp, "audios", None) or []):
                audio_parts.append(base64.b64decode(seg))

        if not audio_parts:
            return b""
        return audio_parts[0] if len(audio_parts) == 1 else _concat_wavs(audio_parts)
    except Exception as e:
        log_error("SarvamTTS", f"Failed to synthesize speech: {e}")
        return b""


def _concat_wavs(parts: list[bytes]) -> bytes:
    """Concatenate multiple WAV byte-blobs into one by keeping the first header and
    appending the PCM frames of the rest."""
    out = io.BytesIO()
    writer = None
    try:
        for p in parts:
            with wave.open(io.BytesIO(p), "rb") as w:
                if writer is None:
                    writer = wave.open(out, "wb")
                    writer.setnchannels(w.getnchannels())
                    writer.setsampwidth(w.getsampwidth())
                    writer.setframerate(w.getframerate())
                writer.writeframes(w.readframes(w.getnframes()))
        if writer:
            writer.close()
        return out.getvalue()
    except Exception as e:
        log_error("SarvamTTS", f"WAV concat failed, returning first chunk: {e}")
        return parts[0]
