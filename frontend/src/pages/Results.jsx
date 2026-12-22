import { useLocation, useNavigate } from "react-router-dom"
import { useInterview } from "../context/InterviewContext"
import { useState } from "react"
import axios from "axios"
import { SkillRadarChart, SkillGapAnalyzer } from "../components/Analytics"
import { API_BASE } from "../lib/api"

const scoreClass = (s) => (s >= 7.5 ? "sc-hi" : s >= 5 ? "sc-mid" : "sc-lo")

function ImproveAnswerModal({ question, answer, onClose }) {
  const [improved, setImproved] = useState(null)
  const [loading, setLoading] = useState(false)

  const generateImprovement = async () => {
    setLoading(true)
    try {
      const res = await axios.post(`${API_BASE}/answer`, {
        state: {
          questions: [question], answers: [], skills: [], role: "candidate", company: "N/A",
          scores: [], feedback: [], learning_path: [], resume_text: "",
          current_question: `Please provide an improved, model answer for this interview question: "${question}". Then list the key points that were missing from this candidate's answer: "${answer}". Format: IMPROVED_ANSWER: ... MISSING_POINTS: ...`,
          current_answer: `Improve this answer: ${answer}`,
        },
        answer: `Please write a model answer for the question: "${question}". The candidate said: "${answer}". Provide: 1) A sample strong answer, 2) What was missing, 3) How to structure the answer better.`
      })
      const nextQ = res.data.questions?.[res.data.questions.length - 1]
      setImproved(nextQ || "Could not generate improvement. Try again.")
    } catch {
      setImproved("Failed to generate improvement. Please check if the backend is running.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ marginTop: 14, padding: 16, border: "1px solid var(--line)", background: "var(--panel)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <span className="panel__k">Answer Improvement</span>
        <button className="logout uline" onClick={onClose}>CLOSE ✕</button>
      </div>
      {!improved ? (
        <button className="btn btn--ghost btn--sm" onClick={generateImprovement} disabled={loading}>
          {loading ? "Generating…" : "Generate model answer"}
        </button>
      ) : (
        <div style={{ fontSize: 14, lineHeight: 1.6, whiteSpace: "pre-line", color: "var(--ink-soft)" }}>{improved}</div>
      )}
    </div>
  )
}

export default function Results() {
  const location = useLocation()
  const navigate = useNavigate()
  const { interviewData } = useInterview()
  const [expandedIdx, setExpandedIdx] = useState(null)
  const [improvingIdx, setImprovingIdx] = useState(null)

  const data = location.state?.data || interviewData
  if (!data) {
    return (
      <div className="page">
        <div className="empty">
          <div className="empty__t">No results found</div>
          <button className="btn btn--solid btn--sm" style={{ marginTop: 8 }} onClick={() => navigate("/interview")}>
            Start an interview <span className="mono">&rarr;</span>
          </button>
        </div>
      </div>
    )
  }

  const avgScore = data.scores?.length
    ? (data.scores.reduce((a, b) => a + b, 0) / data.scores.length).toFixed(1)
    : "N/A"

  const sessionHistory = [{ id: "current", data, avgScore, role: data.role || "", company: data.company || "" }]

  return (
    <div className="page">
      <div className="page__head" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 20 }}>
        <div>
          <div className="kicker">INTERVIEW COMPLETE</div>
          <h1 className="title">Debrief &amp; <em>evaluation.</em></h1>
        </div>
        <button className="btn btn--ghost btn--sm uline" onClick={() => navigate("/interview")}>
          New interview <span className="mono">&rarr;</span>
        </button>
      </div>

      {/* Score + skills */}
      <div className="grid-3" style={{ marginBottom: 20 }}>
        <div className="stat">
          <div className="stat__k">AVERAGE SCORE</div>
          <div className={`stat__v ${scoreClass(parseFloat(avgScore))}`}>{avgScore}<small>/10</small></div>
          <div className="stat__note">
            {parseFloat(avgScore) >= 8 ? "Excellent performance" : parseFloat(avgScore) >= 6 ? "Good — keep improving" : "Keep practising"}
          </div>
        </div>
        <div className="panel" style={{ gridColumn: "span 2" }}>
          <div className="panel__head"><span className="panel__k">Detected Skills</span></div>
          <div className="panel__body" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {(data.skills || []).length === 0
              ? <span style={{ fontSize: 13, color: "var(--ink-soft)" }}>No skills detected.</span>
              : (data.skills || []).map((skill, i) => <span key={i} className="tag">{skill}</span>)}
          </div>
        </div>
      </div>

      {/* Radar + gap */}
      <div className="grid-2" style={{ marginBottom: 20 }}>
        <SkillRadarChart history={sessionHistory} />
        <SkillGapAnalyzer history={sessionHistory} />
      </div>

      {/* Resume feedback */}
      {data.resume_feedback && (
        <div className="panel" style={{ marginBottom: 20 }}>
          <div className="panel__head"><span className="panel__k">Resume Feedback</span></div>
          <div className="panel__body">
            <p style={{ fontSize: 14, lineHeight: 1.6, margin: 0, color: "var(--ink-soft)" }}>{data.resume_feedback}</p>
          </div>
        </div>
      )}

      {/* Learning path */}
      {data.learning_path?.length > 0 && (
        <div className="panel" style={{ marginBottom: 20 }}>
          <div className="panel__head"><span className="panel__k">Personalised Learning Path</span></div>
          <div className="panel__body">
            <div className="steps">
              {data.learning_path.map((item, i) => (
                <div key={i} className="step"><div className="step__n">{i + 1}</div><div className="step__t">{item}</div></div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Question breakdown */}
      <h2 className="subhead">Detailed Question Breakdown</h2>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {(data.questions || []).map((q, idx) => (
          <div key={idx} className="panel">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, padding: 20, cursor: "pointer" }}
              onClick={() => setExpandedIdx(expandedIdx === idx ? null : idx)}>
              <div style={{ flex: 1 }}>
                <span className="tag" style={{ marginBottom: 10 }}>Q{String(idx + 1).padStart(2, "0")}</span>
                <p style={{ fontSize: 14.5, fontWeight: 600, lineHeight: 1.5, margin: "10px 0 0" }}>{q}</p>
              </div>
              <div style={{ textAlign: "center", flexShrink: 0 }}>
                <div className={`${scoreClass(data.scores?.[idx])}`} style={{ fontSize: 24, fontWeight: 700 }}>
                  {data.scores?.[idx]?.toFixed(1)}
                </div>
                <div className="mono" style={{ fontSize: 10, color: "var(--ink-faint)" }}>/10</div>
              </div>
            </div>

            {expandedIdx === idx && (
              <div style={{ padding: "0 20px 20px", display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ border: "1px solid var(--line)", background: "var(--panel)", padding: 14 }}>
                  <p className="panel__k" style={{ marginBottom: 8 }}>Your Answer</p>
                  <p style={{ fontSize: 14, lineHeight: 1.55, margin: 0 }}>{data.answers?.[idx]}</p>
                </div>
                <div style={{ border: "1px solid var(--signal)", background: "var(--paper)", padding: 14 }}>
                  <p className="panel__k" style={{ marginBottom: 8, color: "var(--signal)" }}>AI Feedback</p>
                  <div style={{ fontSize: 14, lineHeight: 1.55, whiteSpace: "pre-line", color: "var(--ink-soft)" }}>{data.feedback?.[idx]}</div>
                </div>
                {improvingIdx !== idx ? (
                  <button className="btn btn--ghost btn--sm" style={{ alignSelf: "flex-start" }} onClick={() => setImprovingIdx(idx)}>
                    Improve my answer
                  </button>
                ) : (
                  <ImproveAnswerModal question={q} answer={data.answers?.[idx]} onClose={() => setImprovingIdx(null)} />
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
