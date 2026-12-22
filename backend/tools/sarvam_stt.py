import os
import io
from backend.tools.logger import log_api, log_error

try:
    from sarvamai import SarvamAI
except ImportError:  # SDK not installed
    SarvamAI = None

SARVAM_API_KEY = os.getenv("SARVAM_API_KEY", "")

MODEL = "saaras:v3"

_client = None


def _get_client():
    global _client
    if _client is None:
        if SarvamAI is None or not SARVAM_API_KEY:
            return None
        _client = SarvamAI(api_subscription_key=SARVAM_API_KEY)
    return _client


def audio_to_text(audio_bytes: bytes, filename: str = "audio.webm") -> str:
    """
    Sends audio to the Sarvam AI SDK (saaras:v3) and returns the transcript.
    """
    client = _get_client()
    if client is None:
        log_error("SarvamSTT", "Sarvam SDK unavailable or SARVAM_API_KEY not set.")
        return "[STT Error: Missing API Key]"

    # The SDK detects the format from the file's name, so preserve the extension.
    buf = io.BytesIO(audio_bytes)
    buf.name = filename or "audio.webm"

    try:
        log_api("SarvamSTT", f"Sending audio ({len(audio_bytes)//1024}KB) to Sarvam AI ({MODEL})...")
        resp = client.speech_to_text.transcribe(file=buf, model=MODEL, mode="transcribe")
        transcript = getattr(resp, "transcript", "") or ""
        log_api("SarvamSTT", f"Transcript received: {transcript[:80]}...")
        return transcript
    except Exception as e:
        log_error("SarvamSTT", f"Failed to transcribe audio: {e}")
        return f"[STT Error: {str(e)}]"
