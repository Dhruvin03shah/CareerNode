import { useState, useMemo } from "react"
import { useNavigate } from "react-router-dom"
import { useAuth } from "../context/AuthContext"
import { PASSWORD_RULES, isValidEmail, isValidPassword } from "../lib/validation"
import Logo from "../components/Logo"
import "../styles/theme.css"

export default function Login() {
  const [mode, setMode] = useState("login")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPw, setShowPw] = useState(false)
  const [touched, setTouched] = useState(false)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const { login, signup } = useAuth()
  const navigate = useNavigate()

  const isSignup = mode === "signup"
  const emailValid = isValidEmail(email)
  const pwValid = isValidPassword(password)
  const canSubmit = emailValid && (isSignup ? pwValid : password.length > 0)

  const ruleState = useMemo(
    () => PASSWORD_RULES.map((r) => ({ label: r.label, ok: r.test(password) })),
    [password]
  )

  const handleSubmit = async (e) => {
    e.preventDefault()
    setTouched(true); setError("")
    if (!canSubmit) return
    setLoading(true)
    const result = isSignup ? await signup(email, password) : await login(email, password)
    setLoading(false)
    if (result.error) setError(result.error)
    else {
      // Trigger the one-time cinematic boot sequence on the Home page.
      sessionStorage.setItem("cn:playIntro", "1")
      navigate("/")
    }
  }

  const switchMode = (m) => { setMode(m); setError(""); setTouched(false) }

  return (
    <div className="fm" style={{ minHeight: "100vh" }}>
      {/* Left — masthead */}
      <aside className="sidebar" style={{ width: "42%", justifyContent: "space-between", padding: "40px 44px" }}>
        <div className="brand" style={{ padding: 0, border: 0 }}>
          <Logo size={34} />
          <div>
            <div className="brand__name">CareerNode</div>
            <div className="brand__tag">INTERVIEW / OS</div>
          </div>
        </div>
        <div>
          <div className="kicker">FILE 00 — ACCESS</div>
          <h1 className="hero__title" style={{ fontSize: 52 }}>
            Interviews, <em>rehearsed.</em>
          </h1>
          <p className="hero__sub" style={{ marginTop: 24, fontSize: 17 }}>
            Real-time, adaptive AI interviews with scored feedback and a personalized learning path.
          </p>
        </div>
        <div className="mono" style={{ fontSize: 11, color: "var(--ink-faint)" }}>REV 2.0 / EST. 2026</div>
      </aside>

      {/* Right — form */}
      <main className="main" style={{ justifyContent: "center", alignItems: "center", padding: 40 }}>
        <div style={{ width: "100%", maxWidth: 420 }}>
          {/* Tabs */}
          <div style={{ display: "flex", borderBottom: "1px solid var(--line)", marginBottom: 28 }}>
            {[["login", "Sign In"], ["signup", "Create Account"]].map(([m, label]) => (
              <button key={m} type="button" onClick={() => switchMode(m)}
                className="mono"
                style={{
                  flex: 1, padding: "12px 0", fontSize: 12, cursor: "pointer",
                  background: "transparent", border: 0,
                  color: mode === m ? "var(--ink)" : "var(--ink-faint)",
                  borderBottom: mode === m ? "2px solid var(--signal)" : "2px solid transparent",
                  marginBottom: -1,
                }}>
                {label}
              </button>
            ))}
          </div>

          <h2 className="subhead" style={{ marginBottom: 6 }}>{isSignup ? "Create your account" : "Welcome back"}</h2>
          <p style={{ fontSize: 14, color: "var(--ink-soft)", margin: "0 0 24px" }}>
            {isSignup ? "Set up a secure account to save your progress." : "Sign in to continue your interview prep."}
          </p>

          <form onSubmit={handleSubmit} noValidate style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            {error && (
              <div className="tag tag--signal" style={{ padding: "10px 12px", fontFamily: "inherit", letterSpacing: 0 }}>
                {error}
              </div>
            )}

            <div className="field">
              <label className="field__label">Email</label>
              <input className="input" type="email" placeholder="you@example.com" value={email}
                onChange={(e) => setEmail(e.target.value)} onBlur={() => setTouched(true)}
                style={touched && email && !emailValid ? { borderColor: "var(--signal)" } : undefined} required />
              {touched && email && !emailValid && (
                <span style={{ fontSize: 12, color: "var(--signal)" }}>Please enter a valid email address.</span>
              )}
            </div>

            <div className="field">
              <label className="field__label">Password</label>
              <div style={{ position: "relative" }}>
                <input className="input" type={showPw ? "text" : "password"} placeholder="••••••••" value={password}
                  onChange={(e) => setPassword(e.target.value)} style={{ paddingRight: 60 }} required />
                <button type="button" onClick={() => setShowPw((s) => !s)} tabIndex={-1}
                  className="mono"
                  style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "transparent", border: 0, cursor: "pointer", fontSize: 10, color: "var(--ink-faint)" }}>
                  {showPw ? "HIDE" : "SHOW"}
                </button>
              </div>

              {isSignup && (
                <ul style={{ listStyle: "none", padding: 0, margin: "8px 0 0", display: "grid", gap: 5 }}>
                  {ruleState.map((r) => (
                    <li key={r.label} style={{
                      display: "flex", alignItems: "center", gap: 8, fontSize: 11.5,
                      fontFamily: "'JetBrains Mono', monospace",
                      color: r.ok ? "var(--signal-2)" : password ? "var(--signal)" : "var(--ink-faint)",
                    }}>
                      <span style={{ width: 9, height: 9, background: r.ok ? "var(--signal-2)" : "transparent", border: `1px solid ${r.ok ? "var(--signal-2)" : "var(--line)"}` }} />
                      {r.label}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <button type="submit" className="btn btn--solid" disabled={loading || !canSubmit} style={{ justifyContent: "center", marginTop: 4 }}>
              {loading ? (isSignup ? "Creating account…" : "Signing in…") : (isSignup ? "Create Account" : "Sign In")}
              {!loading && <span className="mono">&rarr;</span>}
            </button>
          </form>

          <p style={{ fontSize: 13, color: "var(--ink-soft)", marginTop: 20, textAlign: "center" }}>
            {isSignup ? (
              <>Already have an account? <button className="uline" style={{ background: "transparent", border: 0, cursor: "pointer", color: "var(--signal)" }} onClick={() => switchMode("login")}>Sign in</button></>
            ) : (
              <>New here? <button className="uline" style={{ background: "transparent", border: 0, cursor: "pointer", color: "var(--signal)" }} onClick={() => switchMode("signup")}>Create an account</button></>
            )}
          </p>
          <p className="mono" style={{ fontSize: 10, color: "var(--ink-faint)", marginTop: 18, textAlign: "center" }}>
            SECURED WITH JWT · PASSWORDS ENCRYPTED
          </p>
        </div>
      </main>
    </div>
  )
}
