import { useNavigate } from "react-router-dom"
import { useAuth } from "../context/AuthContext"
import { useInterview } from "../context/InterviewContext"
import { useGamification } from "../context/GamificationContext"

const scoreClass = (s) =>
  parseFloat(s) >= 7.5 ? "sc-hi" : parseFloat(s) >= 5 ? "sc-mid" : "sc-lo"

export default function Dashboard() {
  const { user } = useAuth()
  const { history } = useInterview()
  const { gameData } = useGamification()
  const navigate = useNavigate()

  const avgScore = history.length
    ? (history.reduce((sum, h) => sum + parseFloat(h.avgScore || 0), 0) / history.length).toFixed(1)
    : null
  const lastInterview = history[0]

  const improvementPercent = (() => {
    if (history.length < 2) return null
    const recent = history.slice(0, 3)
    const older  = history.slice(3, 6)
    if (older.length === 0) return null
    const recentAvg = recent.reduce((s, h) => s + parseFloat(h.avgScore), 0) / recent.length
    const olderAvg  = older.reduce((s, h) => s + parseFloat(h.avgScore), 0) / older.length
    return ((recentAvg - olderAvg) / olderAvg * 100).toFixed(0)
  })()

  const name = user?.name || "there"

  return (
    <div className="page">
      <div className="page__head">
        <div className="kicker">FILE 02 — CONTROL ROOM</div>
        <h1 className="title">Welcome back, <em>{name}.</em></h1>
        <p className="lead">
          Your AI career coach is ready. Start a session for expert-level feedback tailored to your target role.
        </p>
        <div className="hero__cta" style={{ marginTop: 28 }}>
          <button className="btn btn--solid" onClick={() => navigate("/interview")}>
            Start new interview <span className="mono">&rarr;</span>
          </button>
          <button className="btn btn--ghost uline" onClick={() => navigate("/analytics")}>
            View analytics
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid-3" style={{ marginBottom: 24 }}>
        <div className="stat">
          <div className="stat__k">AVERAGE SCORE</div>
          <div className={`stat__v ${avgScore ? scoreClass(avgScore) : ""}`}>
            {avgScore ? <>{avgScore}<small>/10</small></> : "—"}
          </div>
          <div className="stat__note">Across all sessions</div>
        </div>
        <div className="stat">
          <div className="stat__k">INTERVIEWS DONE</div>
          <div className="stat__v">{history.length}</div>
          <div className="stat__note">Total sessions completed</div>
        </div>
        <div className="stat">
          <div className="stat__k">LAST SCORE</div>
          <div className={`stat__v ${lastInterview ? scoreClass(lastInterview.avgScore) : ""}`}>
            {lastInterview ? <>{lastInterview.avgScore}<small>/10</small></> : "—"}
          </div>
          <div className="stat__note">
            {lastInterview ? `${lastInterview.role} · ${lastInterview.company}` : "No interviews yet"}
          </div>
        </div>
      </div>

      <div className="grid-2">
        {/* Performance summary */}
        <div className="panel">
          <div className="panel__head"><span className="panel__k">Performance Summary</span></div>
          <div className="panel__body">
            {improvementPercent !== null ? (
              <p style={{ margin: "0 0 12px", fontSize: 15 }}>
                <strong className={parseFloat(improvementPercent) >= 0 ? "sc-hi" : "sc-lo"}>
                  {parseFloat(improvementPercent) >= 0 ? "+" : ""}{improvementPercent}%
                </strong>{" "}
                <span style={{ color: "var(--ink-soft)" }}>improvement vs previous sessions</span>
              </p>
            ) : (
              <p style={{ margin: "0 0 12px", fontSize: 14, color: "var(--ink-soft)" }}>
                Complete 4+ interviews to see your improvement trend.
              </p>
            )}
            <div className="spec" style={{ margin: "6px 0 18px" }}>
              <div className="spec__col"><div className="spec__k">STREAK</div><div className="spec__v">{gameData.streak}d</div></div>
              <div className="spec__col"><div className="spec__k">LEVEL</div><div className="spec__v">{gameData.level}</div></div>
              <div className="spec__col"><div className="spec__k">XP</div><div className="spec__v">{gameData.xp}</div></div>
            </div>
            <button className="btn btn--ghost btn--sm uline" onClick={() => navigate("/analytics")}>
              Full analytics <span className="mono">&rarr;</span>
            </button>
          </div>
        </div>

        {/* Recent sessions */}
        <div className="panel">
          <div className="panel__head">
            <span className="panel__k">Recent Sessions</span>
            <button className="logout uline" onClick={() => navigate("/history")}>VIEW ALL &rarr;</button>
          </div>
          <div className="panel__body" style={{ padding: 0 }}>
            {history.length === 0 ? (
              <p style={{ padding: 20, fontSize: 14, color: "var(--ink-soft)", margin: 0 }}>
                No sessions yet. Start your first interview.
              </p>
            ) : (
              history.slice(0, 4).map(h => (
                <div key={h.id} className="row" style={{ border: 0, borderTop: "1px solid var(--line)" }}
                  onClick={() => navigate("/results", { state: { data: h.data } })}>
                  <div>
                    <div className="row__title">{h.role}</div>
                    <div className="row__meta">{h.company}</div>
                  </div>
                  <div className={`${scoreClass(h.avgScore)}`} style={{ fontWeight: 700, fontSize: 18 }}>
                    {h.avgScore}<span style={{ opacity: 0.4, fontSize: 12 }}>/10</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Quick actions */}
      <div className="grid-2" style={{ marginTop: 24 }}>
        <div className="row" onClick={() => navigate("/analytics")}>
          <div>
            <div className="row__title">View Analytics</div>
            <div className="row__meta">Charts · trends · skill radar</div>
          </div>
          <span className="mono" style={{ color: "var(--signal)" }}>&rarr;</span>
        </div>
        <div className="row" onClick={() => navigate("/learning")}>
          <div>
            <div className="row__title">Learning Hub</div>
            <div className="row__meta">Skill gaps · curated resources</div>
          </div>
          <span className="mono" style={{ color: "var(--signal)" }}>&rarr;</span>
        </div>
      </div>
    </div>
  )
}
