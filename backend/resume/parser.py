"""
Resume Parser — Phase 16
========================
Handles two jobs:
  1. extract_resume_text()   — PDF / TXT → raw string
  2. parse_structured_resume() — raw string → structured JSON dict via LLM
"""

import io
from backend.tools.llm import InterviewError, require_text, response_object
from backend.tools.logger import log_error, log_info


# ── 1. TEXT EXTRACTION ─────────────────────────────────────────────────────────

def extract_resume_text(file_bytes: bytes, filename: str) -> str:
    """
    Extract plain text from a PDF or TXT file.
    Tries pdfplumber first (better layout handling), falls back to PyPDF2.
    """
    filename_lower = filename.lower()

    if filename_lower.endswith(".pdf"):
        # ── Attempt 1: pdfplumber ──────────────────────────────────────
        try:
            import pdfplumber
            with pdfplumber.open(io.BytesIO(file_bytes)) as pdf:
                pages = [page.extract_text() or "" for page in pdf.pages]
            text = "\n".join(pages).strip()
            if text:
                log_info("ResumeParser", f"pdfplumber extracted {len(text)} chars")
                return text
        except Exception as e:
            log_error("ResumeParser", f"pdfplumber failed: {e} — trying PyPDF2")

        # ── Attempt 2: PyPDF2 fallback ─────────────────────────────────
        try:
            import PyPDF2
            reader = PyPDF2.PdfReader(io.BytesIO(file_bytes))
            text = "\n".join(
                page.extract_text() or "" for page in reader.pages
            ).strip()
            if text:
                log_info("ResumeParser", f"PyPDF2 extracted {len(text)} chars")
                return text
        except Exception as e:
            log_error("ResumeParser", f"PyPDF2 also failed: {e}")

        raise ValueError("Could not extract text from PDF. Please upload a text-selectable PDF.")

    else:
        # TXT / plain text
        try:
            text = file_bytes.decode("utf-8").strip()
            log_info("ResumeParser", f"TXT decoded: {len(text)} chars")
            return text
        except Exception as e:
            raise ValueError(f"Unsupported file format: {e}")


# ── 1b. RESUME VALIDATION (gate before the expensive pipeline) ─────────────────

_RESUME_CHECK_PROMPT = """You are a strict document classifier for a resume-based interview tool.

Decide whether the text below is ONE PERSON'S professional RESUME or CV — a document
whose primary purpose is to present that individual's own work experience, education,
skills, and contact details to a potential employer.

The following are NOT resumes (answer NO for all of them):
- Presentations, pitch decks, or hackathon/project slides (e.g. "Problem Statement",
  "Idea Title", "Technical Approach", "Feasibility", "Impact", "Team ID", "Team Name")
- Reports, essays, articles, research papers, or documentation
- Cover letters, invoices, forms, certificates, or notes
- Blank, near-empty, or random text

Answer with EXACTLY one word as the very first token of your reply:
YES  → it is clearly one person's resume / CV
NO   → it is anything else, or you are unsure

Text:
\"\"\"
{text}
\"\"\"

Answer:"""

def validate_is_resume(resume_text: str, call_llm_fn) -> tuple[bool, str]:
    """
    Two-stage gate so the LLM interview pipeline is never wasted on non-resumes.

    Stage 1 (ZERO API): a blank or too-short document is rejected instantly.
    Stage 2 (1 cheap call): the model must AUTHORIZE (answer YES) that it's a resume.

    Returns (ok, reason); `reason` is the user-facing message when ok is False.
    """
    text = (resume_text or "").strip()
    words = text.split()
    _reject = "Resume not detected — this file doesn't look like a resume. Please upload your resume (PDF or TXT) so we can tailor the interview to you."

    # ── Stage 1 — cheap heuristic, no API spent on blank/garbage uploads ──
    if len(text) < 60 or len(words) < 20:
        log_info("ResumeValidator", "Rejected: document blank/too short (no API used)")
        return False, "Resume not detected — the uploaded document looks blank or too short. Please upload a valid resume (PDF or TXT)."

    # ── Stage 2 — model must explicitly authorize with YES ──
    raw = require_text(call_llm_fn(_RESUME_CHECK_PROMPT.format(text=text[:2000])))
    verdict = raw.upper().split()[0].rstrip(".,!")
    if verdict not in ("YES", "NO"):
        raise InterviewError("invalid_classifier", "Resume validation was inconclusive. Please try again.")
    return (True, "") if verdict == "YES" else (False, _reject)


_PARSE_PROMPT_TEMPLATE = """You are an expert resume parser. Extract structured information from the resume below.

Return a single valid JSON object with EXACTLY these keys:

{{
  "skills": ["<skill1>", "<skill2>", ...],
  "projects": [
    {{
      "name": "<project name>",
      "description": "<1-2 sentence summary of what it does and what problem it solves>",
      "technologies": ["<tech1>", "<tech2>", ...]
    }}
  ],
  "experience": ["<job title at company, 1 line summary of responsibilities>", ...],
  "education": ["<degree, institution, year>", ...],
  "tools": ["<tool/framework/platform>", ...]
}}

Rules:
- Normalize technology names (e.g. "TensorFlow 2.x" → "TensorFlow", "postgres" → "PostgreSQL")
- Remove duplicate skills/tools
- Keep project descriptions concise but meaningful — include the tech stack and outcome
- List at most 15 skills, 10 tools, 5 projects, 5 experience entries
- If a section has no data, use an empty array []
- Return ONLY the JSON. No markdown, no explanation, no code fences.

Resume Text:
{resume_text}

Target Role: {role}
"""


def parse_structured_resume(resume_text: str, role: str, call_llm_fn) -> dict:
    """Return usable resume data or terminate the turn before scoring."""
    prompt = _PARSE_PROMPT_TEMPLATE.format(resume_text=resume_text[:4000], role=role)
    parsed = response_object(call_llm_fn(prompt))
    result = {key: _clean_list(parsed.get(key)) for key in ("skills", "experience", "education", "tools")}
    result["projects"] = _clean_projects(parsed.get("projects"))
    if not result["skills"]:
        raise InterviewError("missing_skills", "Could not extract skills. Retry or upload a resume with a clear skills section.")
    return result


def _clean_list(items) -> list:
    """Filter to non-empty strings, dedupe, truncate."""
    if not isinstance(items, list):
        return []
    seen = set()
    out = []
    for item in items:
        if isinstance(item, str) and item.strip() and item.strip().lower() not in seen:
            seen.add(item.strip().lower())
            out.append(item.strip())
    return out[:15]


def _clean_projects(items) -> list:
    """Validate project dicts."""
    if not isinstance(items, list):
        return []
    out = []
    for p in items:
        if not isinstance(p, dict):
            continue
        name = str(p.get("name", "")).strip()
        desc = str(p.get("description", "")).strip()
        techs = _clean_list(p.get("technologies", []))
        if name:
            out.append({"name": name, "description": desc, "technologies": techs})
    return out[:5]
