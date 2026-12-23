import { useState, useEffect, useRef } from "react"
import { useNavigate } from "react-router-dom"
import { useInterview } from "../context/InterviewContext"
import { useGamification } from "../context/GamificationContext"
import { useAuth } from "../context/AuthContext"
import { Input } from "../components/ui/Input"
import { Button } from "../components/ui/Button"
import { Bot, FileText, Briefcase, Building2, CheckCircle2, Trash2, Loader2, UploadCloud, Sparkles, ArrowRight, ArrowLeft, X, Target, Layers, Code2, Network, Users, Puzzle, LogOut, AlertTriangle } from "lucide-react"
import { motion, AnimatePresence } from "framer-motion"
import AIAvatarPanel, { speakText, cancelSpeech } from "../components/AIAvatarPanel"
import VideoInterview from "../components/VideoInterview"
import ATSReviewPhase from "../components/ATSReviewPhase"
import { API_BASE, authHeaders } from "../lib/api"
import "../styles/theme.css"

const CACHE_KEY = (email) => `careernode_profile_${email ?? "guest"}`

// IDs match the backend interview categories.
const FOCUS_OPTIONS = [
  { id: "balanced",        label: "Balanced",     icon: Layers,  hint: "Technical, behavioral, problem solving and system design" },
  { id: "technical",       label: "Technical",    icon: Code2,   hint: "Deep dive into core concepts, tools & hands-on implementation" },
  { id: "system_design",   label: "System Design",icon: Network, hint: "Architecture, scalability, trade-offs & real-world design" },
  { id: "behavioral",      label: "Behavioral",   icon: Users,   hint: "Leadership, teamwork & communication using the STAR method" },
  { id: "problem_solving", label: "Problem Solving", icon: Puzzle, hint: "Algorithms, data structures & reasoning under pressure" },
]

// ────────────────────────────────────────────────────────────────────────────
// SETUP PHASE
// ────────────────────────────────────────────────────────────────────────────
async function interviewError(response) {
  const fallback = response.status === 429
    ? "The AI service is busy. Please try again later."
    : "Interview processing failed. Please try again."
  const body = await response.json().catch(() => null)
  return new Error(typeof body?.detail === "string" ? body.detail : fallback)
}

function requestMessage(err) {
  if (err?.name === "AbortError" || err?.name === "TimeoutError") {
    return "The interview request timed out. Please try again."
  }
  if (err instanceof TypeError) return "Cannot reach the interview service. Check your connection and try again."
  return err?.message || "Something went wrong. Please try again."
}

function SetupPhase({ onStart }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [savedProfile, setSavedProfile]       = useState(null)
  const [resumeFile, setResumeFile]           = useState(null)
  const [role, setRole]                       = useState("")
  const [company, setCompany]                 = useState("")
  const [selectedFocus, setSelectedFocus]     = useState("balanced")
  const [isStarting, setIsStarting]           = useState(false)
  const [error, setError]                     = useState(null)
  const [dragActive, setDragActive]           = useState(false)
  const fileInputRef                          = useRef(null)

  useEffect(() => {
    if (!user?.email) return
    const cached = localStorage.getItem(CACHE_KEY(user.email))
    if (cached) {
      const parsed = JSON.parse(cached)
      if (parsed.role && parsed.company) {
        setSavedProfile(parsed); setRole(parsed.role); setCompany(parsed.company)
      } else {
        localStorage.removeItem(CACHE_KEY(user.email))
      }
    }
  }, [user?.email])

  const handleStart = async (e) => {
    e.preventDefault()
    if (!role || !company || (!savedProfile && !resumeFile)) return
    setIsStarting(true); setError(null)

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 90000)
    try {
      const formData = new FormData()
      formData.append("role", role)
      formData.append("company", company)
      formData.append("focus", selectedFocus)   // steers question topics on the backend
      if (resumeFile) formData.append("resume", resumeFile)
      else formData.append("resume_text", savedProfile.resume_text)
      const res = await fetch(`${API_BASE}/run`, { method: "POST", headers: authHeaders(), body: formData, signal: controller.signal })
      if (!res.ok) {
        // A rejected upload should let the user pick a different file
        if (res.status === 422) { setResumeFile(null); if (fileInputRef.current) fileInputRef.current.value = "" }
        throw await interviewError(res)
      }
      const data = await res.json()
      if (!data?.questions?.[0]) throw new Error("No interview question was received. Please retry.")
      if (data.resume_text && user?.email) {
        localStorage.setItem(CACHE_KEY(user.email), JSON.stringify({ resume_text: data.resume_text, role, company }))
      }
      onStart(data, role, company)
    } catch (err) {
      setError(requestMessage(err))
    } finally {
      clearTimeout(timer)
      setIsStarting(false)
    }
  }

  const selectedFocusOpt = FOCUS_OPTIONS.find(f => f.id === selectedFocus)
  const canStart = role && company && (savedProfile || resumeFile)

  const handleDrop = (e) => {
    e.preventDefault(); setDragActive(false)
    const f = e.dataTransfer.files?.[0]
    if (f && /\.(pdf|txt)$/i.test(f.name)) setResumeFile(f)
  }

  return (
    <div className="fm" style={{ display: "block", minHeight: "100vh" }}>
      {/* Topbar */}
      <div className="topbar">
        <button type="button" onClick={() => navigate(-1)} className="logout uline">
          <ArrowLeft style={{ width: 14, height: 14 }} /> BACK
        </button>
        <span className="topbar__live"><span className="blink" /> VIDEO INTERVIEW MODE</span>
      </div>

      <span className="crosshair" style={{ top: 80, right: 40 }}>+</span>
      <span className="crosshair" style={{ bottom: 40, right: 40 }}>+</span>

      <div style={{ maxWidth: 760, margin: "0 auto", padding: "44px 24px 72px" }}>
        <div className="page__head">
          <div className="kicker">FILE 03 — SESSION SETUP</div>
          <h1 className="title">Configure your <em>session.</em></h1>
          <p className="lead">Voice-only · full-screen · AI adaptive interviewing. The AI adapts its questions and difficulty in real time.</p>
        </div>

        {error && (
          <div className="tag tag--signal" style={{ padding: "10px 12px", marginBottom: 20, fontFamily: "inherit", letterSpacing: 0 }}>
            {error}
          </div>
        )}

        <form onSubmit={handleStart} style={{ display: "flex", flexDirection: "column", gap: 26 }}>
          {/* Resume */}
          <div className="field">
            <label className="field__label">Resume</label>
            {savedProfile ? (
              <div className="row" style={{ cursor: "default" }}>
                <div>
                  <div className="row__title">Resume cached &amp; ready</div>
                  <div className="row__meta">{role && company ? "All set — enter the room whenever you're ready." : "Fill in role & company to continue."}</div>
                </div>
                <button type="button" className="logout uline"
                  onClick={() => { localStorage.removeItem(CACHE_KEY(user?.email)); setSavedProfile(null); setRole(""); setCompany("") }}>
                  <Trash2 style={{ width: 14, height: 14 }} /> CLEAR
                </button>
              </div>
            ) : resumeFile ? (
              <div className="row" style={{ cursor: "default" }}>
                <div style={{ minWidth: 0 }}>
                  <div className="row__title" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{resumeFile.name}</div>
                  <div className="row__meta">{(resumeFile.size / 1024).toFixed(0)} KB · ready to analyze</div>
                </div>
                <button type="button" className="logout uline"
                  onClick={() => { setResumeFile(null); if (fileInputRef.current) fileInputRef.current.value = "" }}>
                  <X style={{ width: 14, height: 14 }} /> REMOVE
                </button>
              </div>
            ) : (
              <button type="button"
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setDragActive(true) }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                style={{
                  width: "100%", padding: 32, cursor: "pointer", background: "var(--paper)",
                  border: `1px dashed ${dragActive ? "var(--signal)" : "var(--line)"}`,
                  display: "flex", flexDirection: "column", alignItems: "center", gap: 8, textAlign: "center",
                }}>
                <UploadCloud style={{ width: 26, height: 26, color: "var(--signal)" }} />
                <div style={{ fontWeight: 600, fontSize: 14 }}>Click to upload <span style={{ color: "var(--ink-faint)", fontWeight: 400 }}>or drag &amp; drop</span></div>
                <div className="mono" style={{ fontSize: 10.5, color: "var(--ink-faint)" }}>PDF OR TXT · STAYS ON YOUR DEVICE</div>
              </button>
            )}
            <input ref={fileInputRef} type="file" accept=".pdf,.txt" style={{ display: "none" }}
              onChange={e => setResumeFile(e.target.files[0])} />
          </div>

          {/* Role + Company */}
          <div className="grid-2">
            <div className="field">
              <label className="field__label">Target Role</label>
              <input className="input" placeholder="e.g. Data Scientist" value={role} onChange={e => setRole(e.target.value)} required />
            </div>
            <div className="field">
              <label className="field__label">Your Company</label>
              <input className="input" placeholder="e.g. Startup" value={company} onChange={e => setCompany(e.target.value)} required />
            </div>
          </div>

          {/* Interview focus */}
          <div className="field">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <label className="field__label">Interview Focus</label>
              <span style={{ fontSize: 12, color: "var(--signal)", textAlign: "right" }}>{selectedFocusOpt?.hint}</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 10 }}>
              {FOCUS_OPTIONS.map(f => {
                const Icon = f.icon
                const active = selectedFocus === f.id
                return (
                  <button key={f.id} type="button" onClick={() => setSelectedFocus(f.id)}
                    style={{
                      display: "flex", flexDirection: "column", alignItems: "center", gap: 8, padding: "16px 6px",
                      cursor: "pointer", textAlign: "center", background: active ? "var(--ink)" : "var(--paper)",
                      border: `1px solid ${active ? "var(--ink)" : "var(--line)"}`,
                      color: active ? "var(--paper)" : "var(--ink-soft)",
                    }}>
                    <Icon style={{ width: 20, height: 20 }} strokeWidth={1.75} />
                    <span style={{ fontSize: 11, fontWeight: 600, lineHeight: 1.2 }}>{f.label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* CTA */}
          <button type="submit" className="btn btn--solid" disabled={isStarting || !canStart}
            style={{ justifyContent: "center", padding: "16px 30px", fontSize: 16 }}>
            {isStarting
              ? <><Loader2 style={{ width: 18, height: 18 }} className="animate-spin" /> Analyzing your profile…</>
              : <>Enter Interview Room <span className="mono">&rarr;</span></>}
          </button>
        </form>
      </div>
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// LIVE INTERVIEW PHASE — 50/50 split screen
// ────────────────────────────────────────────────────────────────────────────
function LiveInterviewPhase({ initialData, role, company }) {
  const navigate = useNavigate()
  const { setInterviewData, saveToHistory } = useInterview()
  const { updateAfterInterview }            = useGamification()

  const [interviewState, setInterviewState] = useState(initialData)
  const [pendingTurn, setPendingTurn] = useState(null)
  const review = pendingTurn?.answer_review
  const [answerError, setAnswerError] = useState(null)
  const [isSubmitting, setIsSubmitting]     = useState(false)
  const [isSpeaking, setIsSpeaking]         = useState(false)
  const [isListening, setIsListening]       = useState(false)
  const [questionCount, setQuestionCount]   = useState(initialData?.questions?.length || 0)
  const [difficulty, setDifficulty]         = useState(initialData?.difficulty || "medium")
  const [currentQuestion, setCurrentQuestion] = useState("")
  const [showExitConfirm, setShowExitConfirm] = useState(false)

  const requestRef = useRef(null)

  const handleExitInterview = () => {
    cancelSpeech()
    navigate("/")
  }

  // Speak the first question on mount
  useEffect(() => {
    const q = initialData?.questions?.[initialData.questions.length - 1]
    if (q) {
      setCurrentQuestion(q)
      speakQuestion(q)
    }
    return () => {
      requestRef.current?.abort()
      cancelSpeech()
    }
  }, [])

  const speakQuestion = async (text) => {
    setIsSpeaking(true)
    setIsListening(false)
    await speakText(
      text,
      () => setIsSpeaking(true),
      () => {
        setIsSpeaking(false)
        setIsListening(true) // auto-start mic after AI finishes
      },
      true, // Only bank questions may reuse speech audio.
    )
  }

  const continueInterview = () => {
    if (!pendingTurn) return
    cancelSpeech()
    if (pendingTurn.learning_path?.length) {
      navigate("/results")
      return
    }
    const next = pendingTurn.questions.at(-1)
    setInterviewState(pendingTurn)
    setQuestionCount(pendingTurn.questions.length)
    setDifficulty(pendingTurn.difficulty || "medium")
    setCurrentQuestion(next)
    setPendingTurn(null)
    speakQuestion(next)
  }

  const handleTranscript = async (transcript, durationS) => {
    if (!transcript || isSubmitting || pendingTurn) return
    setIsListening(false)
    setIsSubmitting(true)
    setAnswerError(null)
    const controller = new AbortController()
    requestRef.current = controller
    const timer = setTimeout(() => controller.abort(), 90000)
    try {
      // Keep the next question out of the displayed state until the user continues.
      const res = await fetch(`${API_BASE}/answer`, {
        method: "POST",
        signal: controller.signal,
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          state: interviewState,
          answer: transcript,
          speaking_duration_s: durationS ?? 30,
        }),
      })
      if (!res.ok) throw await interviewError(res)
      const turn = await res.json()
      const feedback = turn.answer_review
      if (!feedback?.assessment || !feedback.improvement || turn.feedback?.length !== questionCount) {
        throw new Error("No feedback was received for this answer. Please try again.")
      }
      setPendingTurn(turn)
      setIsSpeaking(true)
      speakText(turn.feedback.at(-1), undefined, () => setIsSpeaking(false))
        .catch(() => setIsSpeaking(false))

      if (turn.learning_path?.length) {
        const avgScore = turn.scores.reduce((a, b) => a + b, 0) / turn.scores.length
        updateAfterInterview([], avgScore)
        saveToHistory({ ...turn, role, company })
        setInterviewData(turn)
      }
    } catch (err) {
      setAnswerError(requestMessage(err))
    } finally {
      clearTimeout(timer)
      setIsSubmitting(false)
    }
  }

  return (
    <div
      className="fm fixed inset-0 flex flex-col overflow-hidden"
      style={{ display: "flex" }}
    >
      {/* Panels row (rendered below the top bar via flex order) */}
      <div className="flex flex-1 min-h-0 order-2">
      {/* ── LEFT PANEL — AI Interviewer ────────────────────────────── */}
      <div className="w-1/2 h-full relative" style={{ borderRight: "1px solid var(--line)", background: "var(--paper)" }}>
        {answerError && <div role="alert" className="absolute top-2 left-4 right-4 z-10" style={{ color: "var(--signal)", background: "var(--paper)" }}>{answerError}</div>}
        {review ? (
          <section aria-label="Answer feedback" className="h-full flex flex-col p-6 gap-5">
            <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-5">
              <div className="mono" style={{ color: "var(--signal)", fontSize: 12 }}>
                ANSWER {String(questionCount).padStart(2, "0")} / CONTENT REVIEW
              </div>
              <div className="flex items-baseline justify-between gap-3 flex-wrap">
                <h2 style={{ fontSize: "clamp(24px, 3vw, 42px)", fontWeight: 700 }}>{review.verdict}</h2>
                <span className="mono" style={{ fontSize: 22 }}>{review.score}/10</span>
              </div>
              <p style={{ fontSize: 18, lineHeight: 1.6 }}>{review.assessment}</p>
              <div className="p-5" style={{ background: "var(--panel)", borderLeft: "3px solid var(--signal)" }}>
                <div className="mono mb-2" style={{ fontSize: 12 }}>COACHING TIP</div>
                <p style={{ fontSize: 17, lineHeight: 1.55 }}>{review.improvement}</p>
              </div>
              <div style={{ color: "var(--ink-soft)", lineHeight: 1.5 }}>
                <div className="mono mb-2" style={{ fontSize: 11 }}>QUESTION</div>
                {currentQuestion}
              </div>
            </div>
            <button type="button" onClick={continueInterview}
              className="w-full py-4 flex items-center justify-center gap-3 font-semibold"
              style={{ background: "var(--ink)", color: "var(--paper)" }}>
              {pendingTurn.learning_path?.length ? "View Results" : "Next Question"} <ArrowRight size={18} />
            </button>
          </section>
        ) : <AIAvatarPanel
          currentQuestion={currentQuestion}
          isSpeaking={isSpeaking}
          isListening={isListening}
          isThinking={isSubmitting}
          questionCount={questionCount}
          difficulty={difficulty}
          role={role}
          company={company}
        />}
      </div>

      {/* ── RIGHT PANEL — User Webcam ───────────────────────────────── */}
      <div className="w-1/2 h-full relative" style={{ background: "var(--panel)" }}>
        <VideoInterview
          onTranscript={handleTranscript}
          isSubmitting={isSubmitting}
          isListeningMode={isListening}
          reviewing={Boolean(review)}
          speaking={isSpeaking}
          confidenceData={pendingTurn?.confidence_data}
          onRecordingStart={() => setIsListening(true)}
          onRecordingStop={() => setIsListening(false)}
        />
      </div>
      </div>{/* end panels row */}

      {/* ── Top bar — session info ───────────────────────────────────── */}
      <div className="order-1 shrink-0 flex items-center justify-between gap-3 px-6 py-3 z-30 flex-wrap"
        style={{ borderBottom: "1px solid var(--line)", background: "var(--panel)" }}>
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 flex items-center justify-center" style={{ background: "var(--ink)" }}>
            <span className="w-3 h-3" style={{ background: "var(--signal)" }} />
          </div>
          <div className="flex items-baseline gap-2">
            <span style={{ fontSize: 14, fontWeight: 700, letterSpacing: "-.3px" }}>CareerNode</span>
            <span className="mono" style={{ fontSize: 10, color: "var(--ink-faint)" }}>AI INTERVIEW SIMULATION</span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 mono" style={{ fontSize: 11, letterSpacing: ".06em", color: "var(--ink-soft)" }}>
          <span>{role}</span>
          <span style={{ color: "var(--line)" }}>/</span>
          <span>{company}</span>
          <span style={{ color: "var(--line)" }}>/</span>
          <span>{FOCUS_OPTIONS.find(option => option.id === interviewState.question_focus)?.label || "Balanced"}</span>
          <span style={{ color: "var(--line)" }}>/</span>
          <span style={{ padding: "3px 8px", border: "1px solid var(--line)", color: "var(--ink)" }}>{(difficulty || "medium").toUpperCase()}</span>
          <span style={{ color: "var(--line)" }}>/</span>
          <span>Q{String(questionCount).padStart(2, "0")}</span>
        </div>

        <div className="flex items-center gap-3">
          {/* Status indicator */}
          <div className="flex items-center gap-1.5 mono"
            style={{
              fontSize: 11, letterSpacing: ".08em", padding: "5px 11px",
              background: isSpeaking ? "var(--signal)" : isListening ? "var(--signal-2)" : isSubmitting ? "var(--ink)" : "transparent",
              border: isSpeaking || isListening || isSubmitting ? "none" : "1px solid var(--line)",
              color: isSpeaking || isListening || isSubmitting ? "var(--paper)" : "var(--ink-soft)",
            }}>
            <span className="w-1.5 h-1.5" style={{
              background: "currentColor",
              animation: isSpeaking ? "pulse 1s infinite" : isListening ? "ping 1s infinite" : undefined,
            }} />
            {isSpeaking ? "AI SPEAKING" : isListening ? "LISTENING" : isSubmitting ? "EVALUATING" : review ? "ANSWER REVIEW" : "READY"}
          </div>

          {/* Exit button */}
          <button type="button" onClick={() => setShowExitConfirm(true)}
            className="flex items-center gap-1.5 mono transition-colors"
            style={{ fontSize: 11, letterSpacing: ".08em", padding: "5px 11px", border: "1px solid var(--line)", color: "var(--ink-soft)", background: "transparent", cursor: "pointer" }}
            onMouseEnter={(e) => { e.currentTarget.style.borderColor = "var(--signal)"; e.currentTarget.style.color = "var(--signal)" }}
            onMouseLeave={(e) => { e.currentTarget.style.borderColor = "var(--line)"; e.currentTarget.style.color = "var(--ink-soft)" }}>
            <LogOut size={12} /> EXIT
          </button>
        </div>
      </div>

      {/* ── Exit confirmation modal ─────────────────────────────────── */}
      <AnimatePresence>
        {showExitConfirm && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center"
            style={{ background: "rgba(22,20,14,0.5)" }}
            onClick={() => setShowExitConfirm(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: 0.97 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm p-6"
              style={{ background: "var(--paper)", border: "1px solid var(--line)", boxShadow: "0 20px 60px rgba(0,0,0,0.3)" }}
            >
              <div className="w-11 h-11 flex items-center justify-center mb-4" style={{ background: "var(--paper)", border: "1px solid var(--signal)" }}>
                <AlertTriangle className="w-5 h-5" style={{ color: "var(--signal)" }} />
              </div>
              <h3 style={{ fontSize: 20, fontWeight: 700, letterSpacing: "-.4px", margin: "0 0 8px" }}>Exit this interview?</h3>
              <p style={{ fontSize: 14, color: "var(--ink-soft)", lineHeight: 1.5, margin: "0 0 22px" }}>
                You're on question {questionCount}. Your progress won't be saved and this session will end immediately.
              </p>
              <div className="flex gap-3">
                <button type="button" onClick={() => setShowExitConfirm(false)} className="btn btn--ghost" style={{ flex: 1, justifyContent: "center" }}>
                  Stay
                </button>
                <button type="button" onClick={handleExitInterview} className="btn btn--danger" style={{ flex: 1, justifyContent: "center", gap: 6 }}>
                  <LogOut size={14} /> Exit
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────
// ROOT EXPORT
// ────────────────────────────────────────────────────────────────────────────
export default function Interview() {
  const [phase, setPhase]   = useState("setup")
  const [initData, setInitData] = useState(null)
  const [role, setRole]     = useState("")
  const [company, setCompany] = useState("")

  const handleStart = (data, r, c) => {
    setInitData(data)
    setRole(r)
    setCompany(c)
    // Show ATS review if ATS data is available
    if (data?.ats_data && Object.keys(data.ats_data).length > 0) {
      setPhase("ats_review")
    } else {
      setPhase("live")
    }
  }

  if (phase === "setup") {
    return <SetupPhase onStart={handleStart} />
  }

  if (phase === "ats_review") {
    return (
      <ATSReviewPhase 
        atsData={initData.ats_data} 
        role={role} 
        onContinue={() => setPhase("live")} 
      />
    )
  }

  return <LiveInterviewPhase initialData={initData} role={role} company={company} />
}
