import {
  BarChart, Bar, AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis
} from "recharts"

// Field Manual palette
const INK = "#16140E", SIGNAL = "#D8482E", SIGNAL2 = "#22405E"
const LINE = "#CFC7B4", FAINT = "#8A8371", PAPER = "#F3EFE6"

function Panel({ title, children }) {
  return (
    <div className="panel">
      <div className="panel__head"><span className="panel__k">{title}</span></div>
      <div className="panel__body">{children}</div>
    </div>
  )
}

const CUSTOM_TOOLTIP = ({ active, payload, label }) => {
  if (active && payload?.length) {
    return (
      <div style={{ background: PAPER, border: `1px solid ${LINE}`, padding: "10px 14px", fontSize: 13, fontFamily: "'JetBrains Mono', monospace" }}>
        <p style={{ margin: "0 0 4px", color: FAINT, textTransform: "uppercase", letterSpacing: ".08em", fontSize: 11 }}>{label}</p>
        {payload.map((p, i) => (
          <p key={i} style={{ margin: 0, color: INK, fontWeight: 600 }}>{p.name}: {p.value}</p>
        ))}
      </div>
    )
  }
  return null
}

export function ScoreLineChart({ history }) {
  const data = [...history].reverse().map((h, i) => ({
    session: `S${i + 1}`,
    score: parseFloat(h.avgScore),
    role: h.role,
  }))

  return (
    <Panel title="Score Trend">
      {data.length < 2 ? (
        <p style={{ fontSize: 14, color: "var(--ink-soft)", textAlign: "center", padding: "32px 0", margin: 0 }}>
          Complete 2+ interviews to see the trend.
        </p>
      ) : (
        <ResponsiveContainer width="100%" height={200}>
          <AreaChart data={data}>
            <defs>
              <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={SIGNAL} stopOpacity={0.28} />
                <stop offset="95%" stopColor={SIGNAL} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="2 4" stroke={LINE} />
            <XAxis dataKey="session" tick={{ fill: FAINT, fontSize: 11, fontFamily: "'JetBrains Mono', monospace" }} axisLine={{ stroke: LINE }} tickLine={false} />
            <YAxis domain={[0, 10]} tick={{ fill: FAINT, fontSize: 11 }} axisLine={false} tickLine={false} />
            <Tooltip content={<CUSTOM_TOOLTIP />} />
            <Area type="monotone" dataKey="score" stroke={SIGNAL} strokeWidth={2} fill="url(#scoreGrad)" name="Score" dot={{ fill: SIGNAL, r: 3 }} />
          </AreaChart>
        </ResponsiveContainer>
      )}
    </Panel>
  )
}

export function SkillBarChart({ history }) {
  const skillMap = {}
  history.forEach(h => {
    (h.data?.skills || []).forEach(s => { skillMap[s] = (skillMap[s] || 0) + 1 })
  })
  const data = Object.entries(skillMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([skill, count]) => ({ skill: skill.length > 12 ? skill.slice(0, 12) + "…" : skill, count }))

  return (
    <Panel title="Top Skills">
      {data.length === 0 ? (
        <p style={{ fontSize: 14, color: "var(--ink-soft)", textAlign: "center", padding: "32px 0", margin: 0 }}>No skill data yet.</p>
      ) : (
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={data} barSize={18}>
            <CartesianGrid strokeDasharray="2 4" stroke={LINE} vertical={false} />
            <XAxis dataKey="skill" tick={{ fill: FAINT, fontSize: 10 }} axisLine={{ stroke: LINE }} tickLine={false} />
            <YAxis tick={{ fill: FAINT, fontSize: 11 }} axisLine={false} tickLine={false} />
            <Tooltip content={<CUSTOM_TOOLTIP />} cursor={{ fill: "rgba(22,20,14,0.05)" }} />
            <Bar dataKey="count" fill={INK} name="Frequency" />
          </BarChart>
        </ResponsiveContainer>
      )}
    </Panel>
  )
}

export const DOMAINS = ["ML/AI", "SQL/Data", "System Design", "Behavioral", "DSA", "NLP/DL"]
export const DOMAIN_KEYWORDS = {
  "ML/AI": ["machine learning", "model", "sklearn", "neural", "regression", "classification", "xgboost", "random forest"],
  "SQL/Data": ["sql", "database", "query", "pandas", "data analysis", "etl", "postgresql"],
  "System Design": ["system design", "microservice", "api", "architecture", "scalability", "load balancer"],
  "Behavioral": ["behavioral", "teamwork", "leadership", "communication", "conflict", "stakeholder"],
  "DSA": ["algorithm", "data structure", "tree", "graph", "sorting", "complexity"],
  "NLP/DL": ["nlp", "deep learning", "transformer", "bert", "gpt", "lstm", "embedding"],
}

function computeDomainScores(history) {
  const domainScores = {}
  DOMAINS.forEach(d => { domainScores[d] = { total: 0, count: 0 } })
  history.forEach(h => {
    const questions = h.data?.questions || []
    const scores = h.data?.scores || []
    questions.forEach((q, i) => {
      const ql = q.toLowerCase()
      DOMAINS.forEach(d => {
        if (DOMAIN_KEYWORDS[d].some(kw => ql.includes(kw))) {
          domainScores[d].total += scores[i] || 0
          domainScores[d].count += 1
        }
      })
    })
  })
  return DOMAINS.map(d => ({
    domain: d,
    score: domainScores[d].count > 0 ? parseFloat((domainScores[d].total / domainScores[d].count).toFixed(1)) : 0
  }))
}

export function SkillRadarChart({ history }) {
  const data = computeDomainScores(history)
  return (
    <Panel title="Skill Coverage Radar">
      {history.length === 0 ? (
        <p style={{ fontSize: 14, color: "var(--ink-soft)", textAlign: "center", padding: "32px 0", margin: 0 }}>Complete interviews to see your radar.</p>
      ) : (
        <ResponsiveContainer width="100%" height={250}>
          <RadarChart data={data}>
            <PolarGrid stroke={LINE} />
            <PolarAngleAxis dataKey="domain" tick={{ fill: FAINT, fontSize: 11, fontFamily: "'JetBrains Mono', monospace" }} />
            <PolarRadiusAxis angle={30} domain={[0, 10]} tick={{ fill: FAINT, fontSize: 10 }} />
            <Radar name="Your Score" dataKey="score" stroke={SIGNAL2} fill={SIGNAL2} fillOpacity={0.22} strokeWidth={2} />
            <Tooltip content={<CUSTOM_TOOLTIP />} />
          </RadarChart>
        </ResponsiveContainer>
      )}
    </Panel>
  )
}

export function SkillGapAnalyzer({ history }) {
  const domainData = computeDomainScores(history)
  const withScores = domainData.filter(d => d.score > 0)
  if (withScores.length === 0) return null

  const strong = withScores.filter(d => d.score >= 7.5)
  const mid = withScores.filter(d => d.score >= 5 && d.score < 7.5)
  const weak = withScores.filter(d => d.score < 5)

  const Group = ({ label, items }) => items.length > 0 && (
    <div style={{ marginBottom: 16 }}>
      <p className="panel__k" style={{ marginBottom: 10 }}>{label}</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {items.map(d => <span key={d.domain} className="tag">{d.domain} · {d.score}</span>)}
      </div>
    </div>
  )

  return (
    <Panel title="AI Skill Gap Analysis">
      <Group label="Strong" items={strong} />
      <Group label="Needs Practice" items={mid} />
      <Group label="Weak — Focus Here" items={weak} />
    </Panel>
  )
}
