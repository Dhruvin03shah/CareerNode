from copy import deepcopy
from hashlib import sha256
from threading import Lock
from time import monotonic

from backend.tools.llm import InterviewError, call_llm, require_text, response_object
from backend.tools.logger import log_event
from backend.resume.parser import parse_structured_resume, validate_is_resume
from backend.tools.db import save_resume_evaluation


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
    key = (user_id, role.casefold(), sha256(text.encode()).digest())
    if user_id is None:
        return _analyze(text, role, user_id)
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
        analysis = _analyze(text, role, user_id)
        with _cache_lock:
            if len(_cache) >= CACHE_SIZE:
                del _cache[next(iter(_cache))]
            _cache[key] = (monotonic() + CACHE_TTL, deepcopy(analysis))
        return analysis
    finally:
        with _cache_lock:
            _pending.discard(key)


def _analyze(resume_text, role, user_id):
    valid, reason = validate_is_resume(resume_text, call_llm)
    if not valid:
        raise InterviewError("invalid_resume", reason, 422)
    structured_data = parse_structured_resume(resume_text, role, call_llm)
    extracted_skills = structured_data.get("skills", [])
    extracted_projects = structured_data.get("projects", [])

    top_10_skills = extracted_skills[:10] if extracted_skills else []

    # Generate Resume Feedback
    feedback_prompt = f"Review the following resume text and provide 2-3 concise sentences of constructive feedback on how the candidate can improve their resume for a {role} role. Resume: {resume_text}"
    resume_feedback = require_text(call_llm(feedback_prompt))

    ats_prompt = f"""
Analyze the following resume for the target role of "{role}".
Evaluate it based on these 5 criteria:
1. Structure (20 points): sections, clarity, bullet points.
2. Keyword Match (30 points): match with role-specific keywords.
3. Projects & Experience (20 points): real projects, metrics.
4. Technical Depth (15 points): technologies, tools used.
5. Clarity & Impact (15 points): action verbs, concise, outcomes.

You must output a strictly valid JSON object exactly matching this schema:
{{
  "ats_score": 85,
  "keyword_match_score": 75,
  "strengths": ["list", "of", "strings"],
  "weaknesses": ["list", "of", "strings"],
  "suggestions": ["list", "of", "actionable", "strings"],
  "missing_keywords": ["list", "of", "missing", "skills"],
  "improved_bullets": [
    {{ "original": "weak bullet from resume", "improved": "rewritten bullet with metrics" }}
  ]
}}

Resume Text:
{resume_text}

Output only the JSON, no markdown formatting or extra text.
"""
    ats_data = response_object(call_llm(ats_prompt))
    if any(type(ats_data.get(k)) not in (int, float) or not 0 <= ats_data[k] <= 100
           for k in ("ats_score", "keyword_match_score")):
        raise InterviewError("invalid_ats", "The AI returned incomplete resume scores. Please try again.")
    if user_id is not None:
        try:
            save_resume_evaluation(user_id, role, ats_data)
        except Exception as exc:
            log_event("resume_save_failed", error_type=type(exc).__name__)

    return {
        "skills": top_10_skills,
        "extracted_skills": extracted_skills,
        "extracted_projects": extracted_projects,
        "structured_resume": structured_data,
        "resume_feedback": resume_feedback,
        "ats_data": ats_data
    }
