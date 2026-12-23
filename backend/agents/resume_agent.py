from copy import deepcopy
from hashlib import sha256
from threading import Lock
from time import monotonic

from backend.tools.llm import InterviewError, call_llm
from backend.tools.logger import log_event
from backend.resume.parser import analyze_resume, validate_is_resume
from backend.tools.db import load_resume_analysis, save_resume_evaluation


# Store only successful analysis, never interview history or raw resume text.
_cache = {}
_cache_lock = Lock()
_pending = set()
CACHE_TTL = 3600
CACHE_SIZE = 128


def resume_agent(state):
    text = state.get("resume_text", "").strip()
    role = state.get("role", "Candidate").strip()
    user_id = state.get("user_id")
    digest = sha256(("v1\0" + role.casefold() + "\0" + text).encode()).hexdigest()
    key = (user_id, digest)
    if user_id is None:
        return _analyze(text, role)
    with _cache_lock:
        now = monotonic()
        for expired in [k for k, (expiry, _) in _cache.items() if expiry <= now]:
            del _cache[expired]
        if key in _cache:
            log_event("resume_cache_hit")
            return deepcopy(_cache[key][1])
        if key in _pending:
            raise InterviewError("in_progress", "This resume is already being analyzed. Please retry shortly.", 503, 5)
        _pending.add(key)
    try:
        log_event("resume_cache_miss")
        analysis = load_resume_analysis(user_id, digest)
        if analysis:
            log_event("resume_database_hit")
        else:
            analysis = _analyze(text, role)
            try:
                save_resume_evaluation(user_id, role, analysis["ats_data"], digest, analysis)
            except Exception as exc:
                log_event("resume_save_failed", error_type=type(exc).__name__)
        with _cache_lock:
            if len(_cache) >= CACHE_SIZE:
                del _cache[next(iter(_cache))]
            _cache[key] = (monotonic() + CACHE_TTL, deepcopy(analysis))
        return analysis
    finally:
        with _cache_lock:
            _pending.discard(key)


def _analyze(resume_text, role):
    valid, reason = validate_is_resume(resume_text, call_llm)
    if not valid:
        raise InterviewError("invalid_resume", reason, 422)
    return analyze_resume(resume_text, role, call_llm)
