from fastapi import APIRouter, Depends, File, UploadFile, Form, HTTPException, Body
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from typing import Optional
from backend.graph.workflow import run_graph
from backend.tools.llm import InterviewError, turn_deadline
from time import monotonic
from starlette.concurrency import run_in_threadpool
import asyncio
from backend.resume.parser import extract_resume_text
from backend.tools.sarvam_stt import audio_to_text
from backend.tools.sarvam_tts import text_to_speech, MODEL, DEFAULT_LANGUAGE
from backend.agents.interview_agent import PUBLIC_QUESTIONS
from functools import lru_cache
from backend.tools.auth import get_current_user
import json, io
from backend.tools.logger import log_api, log_error, log_event

router = APIRouter()

async def _run_turn(state):
    # Never trust a client-supplied failure/status or block the ASGI event loop.
    state.pop("failure", None)
    token = turn_deadline.set(monotonic() + 65)
    try:
        result = await asyncio.wait_for(run_in_threadpool(run_graph, state), timeout=65)
    except asyncio.TimeoutError:
        log_event("interview_timeout")
        raise HTTPException(504, "Interview processing timed out. Please retry.") from None
    except InterviewError as exc:
        raise HTTPException(exc.status, str(exc)) from None
    except Exception as exc:
        log_event("graph_exception", error_type=type(exc).__name__)
        raise HTTPException(500, "Interview processing failed. Please retry.") from None
    finally:
        turn_deadline.reset(token)
    failure = result.get("failure")
    if failure:
        delay = failure.get("retry_after")
        detail = failure["detail"]
        headers = {}
        if delay is not None:
            headers["Retry-After"] = str(delay)
            detail += f" Try again in {delay} seconds." if delay < 120 else f" Try again in {(delay+59)//60} minutes."
        raise HTTPException(failure["status"], detail, headers=headers)
    if not result.get("learning_path") and len(result.get("questions", [])) <= len(state.get("answers", [])):
        raise HTTPException(502, "No interview question was generated. Please retry.")
    return result


@router.post("/run")
async def run_pipeline(
    resume: Optional[UploadFile] = File(None),
    resume_text: Optional[str] = Form(None),
    role: str = Form(...),
    company: str = Form(...),
    focus: str = Form("balanced"),
    current_user: dict = Depends(get_current_user),
):
    log_event("interview_start", uploaded=resume is not None)
    if resume is not None:
        content = await resume.read()
        try:
            extracted_text = await run_in_threadpool(extract_resume_text, content, resume.filename or "")
        except ValueError:
            raise HTTPException(422, "Could not read this resume. Upload a text-selectable PDF or TXT file.") from None
    elif resume_text:
        extracted_text = resume_text.strip()
    else:
        raise HTTPException(status_code=400, detail="Please provide a resume file or resume text.")

    if not extracted_text:
        raise HTTPException(status_code=400, detail="Could not extract text from the uploaded file.")

    initial_state = {
        "user_id":              current_user["id"],
        "resume_text":          extracted_text,
        "structured_resume":    {},
        "extracted_skills":     [],
        "extracted_projects":   [],
        "role":                 role,
        "company":              company,
        "focus":                focus,
        "skills":               [],
        "questions":            [],
        "answers":              [],
        "scores":               [],
        "feedback":             [],
        "speaking_feedback":    [],
        "learning_path":        [],
        "ats_data":             {},
        # ── Phase 12 adaptive fields ──────────────────────────────
        "weak_topics":          [],
        "topics_covered":       [],
        "awaiting_familiarity": False,
        "user_confidence":      None,
        "question_count":       0,
    }

    result = await _run_turn(initial_state)
    result["resume_text"] = extracted_text
    return result


class AnswerRequest(BaseModel):
    state: dict
    answer: str
    speaking_duration_s: float = 30.0  # seconds the user spoke


@router.post("/answer")
async def submit_answer(request: AnswerRequest, current_user: dict = Depends(get_current_user)):
    log_api("/answer", "Received user answer, resuming workflow")
    current_state = request.state
    current_state["user_id"] = current_user["id"]
    answers = current_state.get("answers", [])
    answers.append(request.answer)
    current_state["answers"]        = answers
    current_state["current_answer"] = request.answer
    current_state["speaking_duration_s"] = request.speaking_duration_s
    result = await _run_turn(current_state)
    return result


@router.post("/stream-answer")
async def stream_answer(request: AnswerRequest, current_user: dict = Depends(get_current_user)):
    """
    Runs the workflow (evaluation + state update) synchronously,
    then streams the NEW question token-by-token via SSE.
    """
    log_api("/stream-answer", "Received answer, streaming next question")
    current_state = request.state
    current_state["user_id"] = current_user["id"]

    answers = current_state.get("answers", [])
    answers.append(request.answer)
    current_state["answers"]              = answers
    current_state["current_answer"]       = request.answer
    current_state["speaking_duration_s"]  = request.speaking_duration_s

    # Ensure fields are present even if old state was sent
    current_state.setdefault("weak_topics",          [])
    current_state.setdefault("topics_covered",        [])
    current_state.setdefault("question_count",        0)
    current_state.setdefault("depth_level",           0)
    current_state.setdefault("follow_up_count",       0)
    current_state.setdefault("current_topic",         "")
    current_state.setdefault("confidence_data",       {})
    current_state.setdefault("focus",                  "balanced")

    new_state  = await _run_turn(current_state)
    is_complete = bool(new_state.get("learning_path"))

    async def event_stream():
        # ── Meta event — full state snapshot for the frontend ────────
        meta = {
            "answer_review": new_state.get("answer_review"),
            "scores":               new_state.get("scores", []),
            "questions":            new_state.get("questions", []),
            "current_question":     new_state.get("current_question", ""),
            "question_focus":       new_state.get("question_focus"),
            "answers":              new_state.get("answers", []),
            "feedback":             new_state.get("feedback", []),
            "speaking_feedback":    new_state.get("speaking_feedback", []),
            "skills":               new_state.get("skills", []),
            "role":                 new_state.get("role", ""),
            "company":              new_state.get("company", ""),
            "resume_text":          new_state.get("resume_text", ""),
            "learning_path":        new_state.get("learning_path", []),
            "resume_feedback":      new_state.get("resume_feedback", ""),
            "ats_data":             new_state.get("ats_data", {}),
            "complete":             is_complete,
            # ── Phase 12/13 ──────────────────────────────────────────────
            "weak_topics":          new_state.get("weak_topics", []),
            "topics_covered":       new_state.get("topics_covered", []),
            "awaiting_familiarity": new_state.get("awaiting_familiarity", False),
            "user_confidence":      new_state.get("user_confidence"),
            "question_count":       new_state.get("question_count", 0),
            "difficulty":           new_state.get("difficulty", "medium"),
            "depth_level":          new_state.get("depth_level", 0),
            "follow_up_count":      new_state.get("follow_up_count", 0),
            "current_topic":        new_state.get("current_topic", ""),
            "confidence_data":      new_state.get("confidence_data", {}),
            "focus":                new_state.get("focus", "balanced"),
        }
        yield f"event: meta\ndata: {json.dumps(meta)}\n\n"

        if is_complete:
            yield "event: done\ndata: {}\n\n"
            return

        # ── Stream the latest question token-by-token ─────────────────
        next_question = new_state["questions"][-1]

        words = next_question.split(" ")
        for i, word in enumerate(words):
            token = word + (" " if i < len(words) - 1 else "")
            yield f"event: token\ndata: {json.dumps(token)}\n\n"
            await asyncio.sleep(0.03)

        yield "event: done\ndata: {}\n\n"

    return StreamingResponse(event_stream(), media_type="text/event-stream")


@router.post("/speech-to-text")
async def speech_to_text(audio: UploadFile = File(...), current_user: dict = Depends(get_current_user)):
    log_api("/speech-to-text", "Received audio file for STT")
    try:
        content = await audio.read()
        transcript = audio_to_text(content, audio.filename)
        return {"transcript": transcript}
    except Exception as e:
        log_error("/speech-to-text", str(e))
        raise HTTPException(status_code=500, detail=str(e))


class TTSRequest(BaseModel):
    text: str
    speaker: Optional[str] = None


@lru_cache(maxsize=24)
def _question_audio(text, speaker, language, model):
    audio = text_to_speech(text, speaker=speaker, language=language)
    if not audio:
        # functools does not cache raised exceptions.
        raise HTTPException(status_code=502, detail="TTS unavailable")
    return audio


@router.post("/text-to-speech")
async def text_to_speech_route(body: TTSRequest, current_user: dict = Depends(get_current_user)):
    """Synthesize the interviewer's voice via Sarvam AI. Returns WAV audio, or 502
    so the frontend can fall back to the browser's built-in speech."""
    log_api("/text-to-speech", f"TTS request ({len(body.text)} chars)")
    speaker = body.speaker or "anushka"
    if body.text in PUBLIC_QUESTIONS:
        audio = await run_in_threadpool(_question_audio, body.text, speaker, DEFAULT_LANGUAGE, MODEL)
    else:
        audio = await run_in_threadpool(text_to_speech, body.text, speaker=speaker)
    if not audio:
        raise HTTPException(status_code=502, detail="TTS unavailable")
    return StreamingResponse(io.BytesIO(audio), media_type="audio/wav")
