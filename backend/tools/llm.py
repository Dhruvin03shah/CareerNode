import json
import math
import os
import re
import threading
import time
from contextvars import ContextVar
from email.utils import parsedate_to_datetime
from pathlib import Path

from dotenv import load_dotenv
from groq import APIConnectionError, APIStatusError, APITimeoutError, Groq

from backend.tools.logger import log_event

load_dotenv(Path(__file__).resolve().parents[2] / ".env")
GROQ_MODEL = os.getenv("GROQ_MODEL", "").strip() or "openai/gpt-oss-20b"
FALLBACK_MODELS = os.getenv("GROQ_FALLBACK_MODELS", "openai/gpt-oss-120b")
MAX_RETRIES = 2
MAX_WAIT = 5
turn_deadline = ContextVar("turn_deadline", default=None)
client = Groq(max_retries=0, timeout=15.0) if os.getenv("GROQ_API_KEY") else None
_cooldowns = {}
_lock = threading.Lock()


class InterviewError(Exception):
    """Only public, safe messages may cross the graph/API boundary."""
    def __init__(self, code, detail, status=502, retry_after=None):
        super().__init__(detail)
        self.code = code
        self.status = status
        self.retry_after = retry_after


def require_text(value):
    value = value.strip() if isinstance(value, str) else ""
    if not value or value == "Dummy response." or value.endswith("(Fallback)"):
        raise InterviewError("empty_response", "The AI returned no usable response. Please try again.")
    return value


def response_object(value):
    text = require_text(value)
    match = re.fullmatch(r"```(?:json)?\s*(.*?)\s*```", text, re.S | re.I)
    if match:
        text = match[1].strip()
    if text.startswith("{") and text.endswith("}"):
        try:
            return json.loads(text)
        except ValueError:
            pass
    raise InterviewError("invalid_response", "The AI returned incomplete resume data. Please try again.")


def _retry_seconds(header):
    if header:
        try:
            return max(0, math.ceil(float(header)))
        except (ValueError, OverflowError):
            try:
                return max(0, math.ceil(parsedate_to_datetime(header).timestamp() - time.time()))
            except (TypeError, ValueError, OverflowError):
                pass
    return None


def _duration(text):
    parts = re.findall(r"(\d+(?:\.\d+)?)(ms|h|m|s)", text)
    units = {"h": 3600, "m": 60, "s": 1, "ms": 0.001}
    if parts:
        return math.ceil(sum(float(n) * units[u] for n, u in parts))


def _rate_error(exc, attempt):
    headers = exc.response.headers
    message = (str(exc) + " " + str(exc.body)).lower()
    if re.search(r"\b(tpd|rpd|daily|per[ _-]day)\b", message):
        period = "daily"
    elif re.search(r"\b(tpm|rpm|per[ _-]minute)\b", message):
        period = "minute"
    elif headers.get("x-ratelimit-remaining-requests") == "0":
        period = "daily"
    elif headers.get("x-ratelimit-remaining-tokens") == "0":
        period = "minute"
    else:
        period = "unknown"

    wait = _retry_seconds(headers.get("retry-after"))
    if wait is None:
        duration = re.search(r"try again in\s*((?:[\d.]+(?:ms|[hms])\s*)+)", message)
        if duration:
            wait = _duration(duration[1])
    if wait is None:
        for kind in ("requests", "tokens"):
            if headers.get(f"x-ratelimit-remaining-{kind}") == "0":
                wait = _duration(headers.get(f"x-ratelimit-reset-{kind}", ""))
                if wait is not None:
                    break
    if wait is None:
        wait = 3600 if period == "daily" else 2 ** attempt
    label = {"daily": "daily quota", "minute": "per-minute limit", "unknown": "rate limit"}[period]
    return InterviewError("rate_limit_" + period, f"The AI service reached its {label}.", 429, wait)


def _remaining(model):
    with _lock:
        until, error = _cooldowns.get(model, (0, None))
        seconds = math.ceil(until - time.monotonic())
        if seconds > 0:
            return InterviewError(error.code, str(error), 429, seconds)
        _cooldowns.pop(model, None)
    return None


def _provider_failure(exc, model, attempt):
    status = getattr(exc, "status_code", None)
    if status == 429:
        error = _rate_error(exc, attempt)
        with _lock:
            until = time.monotonic() + error.retry_after
            if until >= _cooldowns.get(model, (0,))[0]:
                _cooldowns[model] = (until, error)
        return error
    if status == 404:
        return InterviewError("model_unavailable", "The configured AI model is unavailable.", 503)
    if status in (None, 408, 409) or status >= 500:
        delay = _retry_seconds(exc.response.headers.get("retry-after")) if status else None
        if isinstance(exc, APITimeoutError) or status == 408:
            return InterviewError("timeout", "The AI service timed out. Please try again.", 504, delay)
        return InterviewError("unavailable", "The AI service is temporarily unavailable. Please try again.", 503, delay)
    return InterviewError("provider_error", "The AI service rejected the request. Contact support.", 502)


def _earliest_limit(models, default):
    limits = [limit for model in models if (limit := _remaining(model))]
    return min(limits, key=lambda error: error.retry_after, default=default)


def _tokens(prompt, stream):
    if client is None:
        raise InterviewError("unconfigured", "The AI service is not configured. Contact support.", 503)
    models = list(dict.fromkeys([GROQ_MODEL] + [m.strip() for m in FALLBACK_MODELS.split(",") if m.strip()]))
    blocked = set()
    emitted = False
    for attempt in range(MAX_RETRIES + 1):
        available = [m for m in models if m not in blocked]
        cooling = {m: _remaining(m) for m in available}
        model = next((m for m in available if not cooling[m]), None)
        if not model:
            if cooling:
                raise min(cooling.values(), key=lambda e: e.retry_after)
            raise InterviewError("model_unavailable", "No AI model is available.", 503)
        started = time.monotonic()
        deadline = turn_deadline.get()
        timeout = min(15.0, deadline - started) if deadline is not None else 15.0
        if timeout <= 0:
            raise InterviewError("timeout", "Interview processing timed out. Please retry.", 504)
        try:
            response = client.chat.completions.create(
                model=model, messages=[{"role": "user", "content": prompt}],
                temperature=0.3, stream=stream, timeout=timeout,
            )
            if stream:
                for chunk in response:
                    token = chunk.choices[0].delta.content if chunk.choices else None
                    if token:
                        emitted = True
                        yield token
                if not emitted:
                    require_text(None)
            else:
                yield require_text(response.choices[0].message.content if response.choices else None)
            log_event("groq_success", model=model, attempt=attempt+1,
                      elapsed_ms=round((time.monotonic()-started)*1000))
            return
        except (APIStatusError, APIConnectionError) as exc:
            failure = _provider_failure(exc, model, attempt)
            log_event("groq_failure", model=model, attempt=attempt+1,
                      status=getattr(exc, "status_code", None), code=failure.code,
                      retry_after=failure.retry_after)
            # Never replay a partially delivered stream. All models share the retry budget.
            if emitted or failure.code == "provider_error":
                raise failure from None
            if attempt == MAX_RETRIES:
                if failure.status == 429:
                    failure = _earliest_limit(models, failure)
                raise failure from None

            wait = failure.retry_after if failure.retry_after is not None else 2 ** attempt
            alternatives = [m for m in available if m != model and not _remaining(m)]
            if failure.code in ("rate_limit_daily", "model_unavailable") or wait > MAX_WAIT:
                if not alternatives:
                    raise _earliest_limit(models, failure) from None
                blocked.add(model)
                continue
            if alternatives:
                models.remove(model)
                models.append(model)
                if failure.status == 429:
                    continue
            if deadline is not None and time.monotonic() + wait >= deadline:
                raise failure from None
            time.sleep(wait)


def call_llm(prompt: str) -> str:
    return "".join(_tokens(prompt, False))


def stream_llm(prompt: str):
    yield from _tokens(prompt, True)
