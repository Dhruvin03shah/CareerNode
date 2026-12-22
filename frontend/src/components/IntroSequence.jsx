import { useEffect, useRef } from "react"
import Logo from "./Logo"
import "../styles/intro.css"

/**
 * Cinematic login → home "boot sequence".
 * A line-art laptop opens, the screen powers on and types a boot log,
 * then the camera zooms into the screen and dissolves to the app.
 *
 * Runs ~8s (or a short fade when the user prefers reduced motion),
 * then calls onDone(). Fully skippable.
 */
export default function IntroSequence({ onDone }) {
  const doneRef = useRef(false)

  const finish = () => {
    if (doneRef.current) return
    doneRef.current = true
    onDone?.()
  }

  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    const total = reduced ? 1700 : 8400 // matches the CSS timeline tail
    const timer = setTimeout(finish, total)

    const onKey = (e) => { if (e.key === "Escape") finish() }
    window.addEventListener("keydown", onKey)
    return () => { clearTimeout(timer); window.removeEventListener("keydown", onKey) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="intro" role="presentation" aria-hidden="true">
      <span className="intro__cross intro__cross--tl">+</span>
      <span className="intro__cross intro__cross--tr">+</span>
      <span className="intro__cross intro__cross--bl">+</span>
      <span className="intro__cross intro__cross--br">+</span>

      <div className="intro__status">
        SESSION AUTHENTICATED · <b>BOOTING INTERVIEW OS</b>
      </div>

      <div className="intro__scene">
        <div className="laptop">
          <div className="laptop__lid">
            <div className="laptop__screen">
              <div className="screen__view">
                <div className="screen__log">
                  <div className="ln ln--k">CAREERNODE // POST</div>
                  <div className="ln ok ln--1">auth token verified</div>
                  <div className="ln ok ln--2">loading interview engine</div>
                  <div className="ln ok ln--3">mounting workspace</div>
                </div>

                <div className="screen__brand">
                  <Logo size={40} tone="outline" />
                  <div className="name" style={{ marginTop: 10 }}>CareerNode</div>
                  <div className="tag">INTERVIEW / OS<span className="cursor" /></div>
                </div>
              </div>
            </div>
          </div>
          <div className="laptop__base" />
        </div>
      </div>

      <button type="button" className="intro__skip" onClick={finish}>
        Skip &rarr;
      </button>
    </div>
  )
}
