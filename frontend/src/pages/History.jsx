import { useNavigate } from "react-router-dom"
import { useInterview } from "../context/InterviewContext"

const scoreClass = (s) =>
  parseFloat(s) >= 7.5 ? "sc-hi" : parseFloat(s) >= 5 ? "sc-mid" : "sc-lo"

export default function History() {
  const { history } = useInterview()
  const navigate = useNavigate()

  return (
    <div className="page">
      <div className="page__head">
        <div className="kicker">FILE 06 — ARCHIVE</div>
        <h1 className="title">Interview History</h1>
        <p className="lead">Every past session on record.</p>
      </div>

      {history.length === 0 ? (
        <div className="empty">
          <div className="empty__t">No interviews yet</div>
          <div className="empty__s">You haven't completed any interviews.</div>
          <button className="btn btn--solid btn--sm" style={{ marginTop: 8 }} onClick={() => navigate("/interview")}>
            Start your first interview <span className="mono">&rarr;</span>
          </button>
        </div>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th style={{ width: 40 }}>#</th>
              <th>Role</th>
              <th>Company</th>
              <th>Date</th>
              <th style={{ textAlign: "right" }}>Score</th>
            </tr>
          </thead>
          <tbody>
            {history.map((h, idx) => (
              <tr key={h.id} style={{ cursor: "pointer" }}
                onClick={() => navigate("/results", { state: { data: h.data } })}>
                <td className="mono" style={{ color: "var(--ink-faint)" }}>{String(idx + 1).padStart(2, "0")}</td>
                <td style={{ fontWeight: 600 }}>{h.role}</td>
                <td style={{ color: "var(--ink-soft)" }}>{h.company}</td>
                <td className="mono" style={{ fontSize: 12, color: "var(--ink-faint)" }}>
                  {new Date(h.date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                </td>
                <td style={{ textAlign: "right" }}>
                  <span className={scoreClass(h.avgScore)} style={{ fontWeight: 700, fontSize: 18 }}>
                    {h.avgScore}<span style={{ opacity: 0.4, fontSize: 12 }}>/10</span>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
