import { useInterview } from "../context/InterviewContext"
import { ScoreLineChart, SkillBarChart, SkillRadarChart, SkillGapAnalyzer } from "../components/Analytics"
import { KnowledgeGraphPanel } from "../components/KnowledgeGraph"

const scoreClass = (s) =>
  parseFloat(s) >= 7.5 ? "sc-hi" : parseFloat(s) >= 5 ? "sc-mid" : "sc-lo"

export default function Analytics() {
  const { history } = useInterview()

  return (
    <div className="page">
      <div className="page__head">
        <div className="kicker">FILE 04 — TELEMETRY</div>
        <h1 className="title">Performance Analytics</h1>
        <p className="lead">Deep insights into your interview performance across all sessions.</p>
      </div>

      {history.length === 0 ? (
        <div className="empty">
          <div className="empty__t">No data yet</div>
          <div className="empty__s">Complete at least one interview to see your analytics.</div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div className="grid-2">
            <ScoreLineChart history={history} />
            <SkillBarChart history={history} />
          </div>
          <div className="grid-2">
            <SkillRadarChart history={history} />
            <SkillGapAnalyzer history={history} />
          </div>

          <KnowledgeGraphPanel history={history} />

          {/* Session table */}
          <div className="panel">
            <div className="panel__head"><span className="panel__k">Session History</span></div>
            <div className="panel__body">
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 40 }}>#</th>
                    <th>Role</th>
                    <th>Company</th>
                    <th style={{ textAlign: "right" }}>Score</th>
                    <th style={{ textAlign: "right" }}>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {[...history].reverse().map((h, i) => (
                    <tr key={h.id}>
                      <td className="mono" style={{ color: "var(--ink-faint)" }}>{String(i + 1).padStart(2, "0")}</td>
                      <td style={{ fontWeight: 600 }}>{h.role}</td>
                      <td style={{ color: "var(--ink-soft)" }}>{h.company}</td>
                      <td style={{ textAlign: "right" }}>
                        <span className={scoreClass(h.avgScore)} style={{ fontWeight: 700 }}>{h.avgScore}/10</span>
                      </td>
                      <td className="mono" style={{ textAlign: "right", fontSize: 12, color: "var(--ink-faint)" }}>
                        {new Date(h.date).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
