import { useAuth } from "../context/AuthContext"
import { useNavigate } from "react-router-dom"
import { useInterview } from "../context/InterviewContext"

export default function SettingsPage() {
  const { user, logout } = useAuth()
  const { history, clearHistory } = useInterview()
  const navigate = useNavigate()

  const handleLogout = () => {
    logout()
    navigate("/login")
  }

  const handleClearHistory = () => {
    if (window.confirm("Are you sure you want to clear all interview history? This cannot be undone.")) {
      clearHistory?.()
    }
  }

  const avg = history.length
    ? (history.reduce((s, h) => s + parseFloat(h.avgScore || 0), 0) / history.length).toFixed(1)
    : "—"

  return (
    <div className="page" style={{ maxWidth: 780 }}>
      <div className="page__head">
        <div className="kicker">FILE 07 — SYSTEM</div>
        <h1 className="title">Settings</h1>
        <p className="lead">Manage your account and preferences.</p>
      </div>

      {/* Account */}
      <div className="panel" style={{ marginBottom: 24 }}>
        <div className="panel__head"><span className="panel__k">Account</span></div>
        <div className="panel__body">
          <div className="user__row" style={{ marginBottom: 20 }}>
            <div className="user__avatar" style={{ width: 52, height: 52, fontSize: 22 }}>
              {user?.name?.[0]?.toUpperCase()}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 18 }}>{user?.name}</div>
              <div className="user__email" style={{ fontSize: 12.5 }}>{user?.email}</div>
            </div>
          </div>
          <div className="spec">
            <div className="spec__col"><div className="spec__k">TOTAL INTERVIEWS</div><div className="spec__v">{history.length}</div></div>
            <div className="spec__col"><div className="spec__k">AVG SCORE</div><div className="spec__v">{avg}</div></div>
          </div>
        </div>
      </div>

      {/* Preferences */}
      <div className="panel" style={{ marginBottom: 24 }}>
        <div className="panel__head"><span className="panel__k">Preferences</span></div>
        <div className="panel__body">
          <div className="row" style={{ border: 0, background: "transparent", padding: 0 }}>
            <div>
              <div className="row__title">Theme</div>
              <div className="row__meta">Field Manual — editorial / print</div>
            </div>
            <span className="tag tag--ink">ACTIVE</span>
          </div>
        </div>
      </div>

      {/* Danger zone */}
      <div className="panel panel--paper" style={{ borderColor: "var(--signal)" }}>
        <div className="panel__head" style={{ borderColor: "var(--signal)" }}>
          <span className="panel__k" style={{ color: "var(--signal)" }}>Danger Zone</span>
        </div>
        <div className="panel__body" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div className="row" style={{ border: 0, background: "transparent", padding: 0 }}>
            <div>
              <div className="row__title">Clear interview history</div>
              <div className="row__meta">Permanently delete all past sessions & analytics.</div>
            </div>
            <button className="btn btn--danger btn--sm" onClick={handleClearHistory}>Clear</button>
          </div>
          <hr className="rule" />
          <div className="row" style={{ border: 0, background: "transparent", padding: 0 }}>
            <div>
              <div className="row__title">Log out</div>
              <div className="row__meta">Sign out of your CareerNode session.</div>
            </div>
            <button className="btn btn--danger btn--sm" onClick={handleLogout}>Log out</button>
          </div>
        </div>
      </div>
    </div>
  )
}
