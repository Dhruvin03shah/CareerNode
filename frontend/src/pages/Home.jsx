import { useState } from "react"
import { Link } from "react-router-dom"
import IntroSequence from "../components/IntroSequence"

export default function Home() {
  // Play the boot animation once, right after login (flag set by Login.jsx).
  const [showIntro, setShowIntro] = useState(
    () => sessionStorage.getItem("cn:playIntro") === "1"
  )

  const endIntro = () => {
    sessionStorage.removeItem("cn:playIntro")
    setShowIntro(false)
  }

  return (
    <>
      {showIntro && <IntroSequence onDone={endIntro} />}
      <span className="crosshair" style={{ top: 24, right: 36 }}>+</span>
      <span className="crosshair" style={{ bottom: 36, right: 36 }}>+</span>

      <section className="hero">
        <div className="kicker">FILE 01 — INTERVIEW PREPARATION</div>
        <h1 className="hero__title">
          Crack technical interviews with AI that <em>thinks like an interviewer.</em>
        </h1>
        <hr className="hero__rule" />
        <p className="hero__sub">
          Practice real-time, adaptive interviews tailored to your skills, role, and performance.
          Get actionable feedback and a personalized learning path.
        </p>

        <div className="hero__cta">
          <Link className="btn btn--solid" to="/interview">
            Start free interview <span className="mono">&rarr;</span>
          </Link>
          <Link className="btn btn--ghost uline" to="/dashboard">
            <span className="play">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="#16140E"><path d="M8 5v14l11-7z" /></svg>
            </span>
            View demo
          </Link>
        </div>

        <div className="spec" style={{ marginTop: 72, maxWidth: 820 }}>
          <div className="spec__col"><div className="spec__k">ADAPTS IN</div><div className="spec__v">Real time</div></div>
          <div className="spec__col"><div className="spec__k">ROLE COVERAGE</div><div className="spec__v">40+ tracks</div></div>
          <div className="spec__col"><div className="spec__k">OUTPUT</div><div className="spec__v">Scored feedback</div></div>
        </div>
      </section>
    </>
  )
}
