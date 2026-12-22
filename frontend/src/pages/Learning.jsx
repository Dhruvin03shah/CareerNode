import { useInterview } from "../context/InterviewContext"
import { useNavigate } from "react-router-dom"

const DOMAIN_KEYWORDS = {
  "ML/AI": ["machine learning", "model", "sklearn", "neural", "regression", "classification", "xgboost"],
  "SQL/Data": ["sql", "database", "query", "pandas", "data analysis", "etl"],
  "System Design": ["system design", "microservice", "api", "architecture", "scalability"],
  "Behavioral": ["behavioral", "teamwork", "leadership", "communication", "conflict"],
  "DSA": ["algorithm", "data structure", "tree", "graph", "sorting", "complexity"],
  "NLP/DL": ["nlp", "deep learning", "transformer", "bert", "gpt", "lstm"],
}

const LEARNING_RESOURCES = {
  "ML/AI":         { link: "https://www.coursera.org/learn/machine-learning", label: "Coursera — ML by Andrew Ng" },
  "SQL/Data":      { link: "https://mode.com/sql-tutorial/", label: "Mode Analytics SQL Tutorial" },
  "System Design": { link: "https://github.com/donnemartin/system-design-primer", label: "System Design Primer (GitHub)" },
  "Behavioral":    { link: "https://www.themuse.com/advice/behavioral-interview-questions-answers-examples", label: "The Muse — STAR Method Guide" },
  "DSA":           { link: "https://neetcode.io/", label: "NeetCode.io — DSA Roadmap" },
  "NLP/DL":        { link: "https://fast.ai/", label: "Fast.ai — Practical Deep Learning" },
}

function computeDomainScores(history) {
  const domainScores = {}
  Object.keys(DOMAIN_KEYWORDS).forEach(d => { domainScores[d] = { total: 0, count: 0 } })
  history.forEach(h => {
    const questions = h.data?.questions || []
    const scores = h.data?.scores || []
    questions.forEach((q, i) => {
      const ql = q.toLowerCase()
      Object.keys(DOMAIN_KEYWORDS).forEach(d => {
        if (DOMAIN_KEYWORDS[d].some(kw => ql.includes(kw))) {
          domainScores[d].total += scores[i] || 0
          domainScores[d].count += 1
        }
      })
    })
  })
  return Object.entries(domainScores)
    .filter(([, v]) => v.count > 0)
    .map(([domain, v]) => ({ domain, score: parseFloat((v.total / v.count).toFixed(1)) }))
    .sort((a, b) => b.score - a.score)
}

function Band({ label, items, cls }) {
  return (
    <div className="panel">
      <div className="panel__head"><span className="panel__k" style={cls ? { color: `var(${cls})` } : undefined}>{label}</span></div>
      <div className="panel__body" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {items.length === 0
          ? <span style={{ fontSize: 13, color: "var(--ink-soft)" }}>Not enough data yet.</span>
          : items.map(d => <span key={d.domain} className="tag">{d.domain} · {d.score}</span>)}
      </div>
    </div>
  )
}

export default function Learning() {
  const { history } = useInterview()
  const navigate = useNavigate()
  const domains = computeDomainScores(history)

  const strong    = domains.filter(d => d.score >= 7.5)
  const improving = domains.filter(d => d.score >= 5 && d.score < 7.5)
  const weak      = domains.filter(d => d.score < 5)

  const allLearningPaths = history.flatMap(h => h.data?.learning_path || [])
  const uniquePaths = [...new Set(allLearningPaths)].slice(0, 8)

  return (
    <div className="page">
      <div className="page__head">
        <div className="kicker">FILE 05 — GROWTH</div>
        <h1 className="title">Learning Hub</h1>
        <p className="lead">Personalised skill analysis and curated resources based on your interviews.</p>
      </div>

      {history.length === 0 ? (
        <div className="empty">
          <div className="empty__t">No data yet</div>
          <div className="empty__s">Complete an interview to get personalised learning recommendations.</div>
          <button className="btn btn--solid btn--sm" style={{ marginTop: 8 }} onClick={() => navigate("/interview")}>
            Start interview <span className="mono">&rarr;</span>
          </button>
        </div>
      ) : (
        <>
          <div className="grid-3" style={{ marginBottom: 24 }}>
            <Band label="Strong Skills"  items={strong}    cls="--signal-2" />
            <Band label="Needs Practice" items={improving} />
            <Band label="Focus Areas"    items={weak}      cls="--signal" />
          </div>

          {uniquePaths.length > 0 && (
            <div className="panel" style={{ marginBottom: 24 }}>
              <div className="panel__head"><span className="panel__k">AI-Generated Learning Path</span></div>
              <div className="panel__body">
                <div className="steps">
                  {uniquePaths.map((item, i) => (
                    <div key={i} className="step">
                      <div className="step__n">{i + 1}</div>
                      <div className="step__t">{item}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="panel">
            <div className="panel__head"><span className="panel__k">Curated Resources</span></div>
            <div className="panel__body" style={{ padding: 0 }}>
              {[...weak, ...improving, ...strong].map(d => {
                const resource = LEARNING_RESOURCES[d.domain]
                if (!resource) return null
                return (
                  <a key={d.domain} href={resource.link} target="_blank" rel="noopener noreferrer"
                    className="row" style={{ border: 0, borderTop: "1px solid var(--line)" }}>
                    <div>
                      <div className="row__title">{resource.label}</div>
                      <div className="row__meta">{d.domain} · score {d.score}/10</div>
                    </div>
                    <span className="mono" style={{ color: "var(--signal)" }}>&nearr;</span>
                  </a>
                )
              })}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
