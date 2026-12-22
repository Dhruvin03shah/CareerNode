import "../styles/theme.css"

// Field Manual palette
const FM = { paper: "#F3EFE6", panel: "#ECE6D8", ink: "#16140E", inkSoft: "#5E5849", inkFaint: "#8A8371", line: "#CFC7B4", signal: "#D8482E", signal2: "#22405E" }
const gaugeColor = (s) => (s > 80 ? FM.signal2 : s > 60 ? FM.inkSoft : FM.signal)

function CircularScore({ score, label }) {
  const circumference = 2 * Math.PI * 36
  const offset = circumference - (score / 100) * circumference
  const col = gaugeColor(score)
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
      <div style={{ position: "relative", width: 108, height: 108 }}>
        <svg viewBox="0 0 80 80" width="100%" height="100%" style={{ transform: "rotate(-90deg)" }}>
          <circle cx="40" cy="40" r="36" fill="none" stroke={FM.line} strokeWidth="6" />
          <circle cx="40" cy="40" r="36" fill="none" stroke={col} strokeWidth="6" strokeLinecap="butt"
            strokeDasharray={circumference} strokeDashoffset={offset}
            style={{ transition: "stroke-dashoffset 1.2s ease" }} />
        </svg>
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <span style={{ fontSize: 30, fontWeight: 800, color: FM.ink, letterSpacing: "-1px" }}>{score}</span>
        </div>
      </div>
      <span className="mono" style={{ fontSize: 10.5, color: FM.inkFaint, marginTop: 14 }}>{label}</span>
    </div>
  )
}

export default function ATSReviewPhase({ atsData, role, onContinue }) {
  if (!atsData) {
    return (
      <div className="fm" style={{ display: "block", minHeight: "100vh" }}>
        <div style={{ padding: 80, textAlign: "center", color: "var(--ink-soft)" }}>Loading ATS Review…</div>
      </div>
    )
  }

  const atsScore = atsData.ats_score || 0
  const kwScore = atsData.keyword_match_score || 0

  return (
    <div className="fm" style={{ display: "block", minHeight: "100vh" }}>
      <div className="topbar">
        <span className="topbar__live"><span className="blink" /> RESUME ATS EVALUATION</span>
        <span>REV 2.0 / EST. 2026</span>
      </div>

      <span className="crosshair" style={{ top: 80, right: 40 }}>+</span>
      <span className="crosshair" style={{ bottom: 40, right: 40 }}>+</span>

      <div style={{ maxWidth: 880, margin: "0 auto", padding: "44px 24px 96px" }}>
        {/* Header */}
        <div className="page__head" style={{ textAlign: "center", marginBottom: 32 }}>
          <div className="kicker">FILE 03A — ATS SCAN</div>
          <h1 className="title">Target role: <em>{role}</em></h1>
          <p className="lead" style={{ margin: "18px auto 0" }}>
            We scanned your resume exactly how an Applicant Tracking System would. Here is what recruiters and hiring managers will see.
          </p>
        </div>

        {/* Scores */}
        <div className="panel" style={{ maxWidth: 560, margin: "0 auto 24px" }}>
          <div className="panel__body" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24, padding: 32 }}>
            <CircularScore score={atsScore} label="OVERALL ATS SCORE" />
            <CircularScore score={kwScore} label="KEYWORD MATCH" />
          </div>
        </div>

        {/* Strengths & Gaps */}
        <div className="grid-2" style={{ marginBottom: 24 }}>
          <div className="panel">
            <div className="panel__head"><span className="panel__k" style={{ color: FM.signal2 }}>Strengths</span></div>
            <div className="panel__body">
              <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 12 }}>
                {atsData.strengths?.map((s, i) => (
                  <li key={i} style={{ display: "flex", gap: 10, fontSize: 14, lineHeight: 1.5, color: "var(--ink-soft)" }}>
                    <span style={{ color: FM.signal2, marginTop: 1 }}>—</span> {s}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="panel">
            <div className="panel__head"><span className="panel__k" style={{ color: FM.signal }}>Critical Gaps</span></div>
            <div className="panel__body">
              <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 12 }}>
                {atsData.weaknesses?.map((w, i) => (
                  <li key={i} style={{ display: "flex", gap: 10, fontSize: 14, lineHeight: 1.5, color: "var(--ink-soft)" }}>
                    <span style={{ color: FM.signal, marginTop: 1 }}>—</span> {w}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Missing keywords */}
        <div className="panel" style={{ marginBottom: 24 }}>
          <div className="panel__head"><span className="panel__k">Missing Role Keywords</span></div>
          <div className="panel__body" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {atsData.missing_keywords?.length > 0
              ? atsData.missing_keywords.map((kw, i) => <span key={i} className="tag tag--signal">{kw}</span>)
              : <span style={{ fontSize: 14, color: "var(--ink-soft)" }}>Your resume covers all major keywords.</span>}
          </div>
        </div>

        {/* Improved bullets */}
        {atsData.improved_bullets?.length > 0 && (
          <div className="panel" style={{ marginBottom: 24 }}>
            <div className="panel__head"><span className="panel__k">AI Bullet Improvements</span></div>
            <div className="panel__body">
              <p style={{ fontSize: 13.5, color: "var(--ink-soft)", margin: "0 0 18px" }}>
                Here is how you can rewrite your experience to include metrics and impact.
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {atsData.improved_bullets.map((bullet, i) => (
                  <div key={i} style={{ border: "1px solid var(--line)", background: "var(--paper)", padding: 16 }}>
                    <div style={{ marginBottom: 12 }}>
                      <span className="mono" style={{ fontSize: 10, color: FM.signal, display: "block", marginBottom: 5 }}>ORIGINAL (WEAK)</span>
                      <p style={{ fontSize: 13.5, color: "var(--ink-faint)", textDecoration: "line-through", textDecorationColor: "rgba(216,72,46,0.4)", margin: 0 }}>{bullet.original}</p>
                    </div>
                    <div>
                      <span className="mono" style={{ fontSize: 10, color: FM.signal2, display: "block", marginBottom: 5 }}>IMPROVED (IMPACT-DRIVEN)</span>
                      <p style={{ fontSize: 14, color: "var(--ink)", fontWeight: 500, margin: 0 }}>{bullet.improved}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* CTA */}
        <div style={{ display: "flex", justifyContent: "center", paddingTop: 12 }}>
          <button onClick={onContinue} className="btn btn--solid" style={{ padding: "16px 32px", fontSize: 16 }}>
            Enter Live Interview <span className="mono">&rarr;</span>
          </button>
        </div>
      </div>
    </div>
  )
}
