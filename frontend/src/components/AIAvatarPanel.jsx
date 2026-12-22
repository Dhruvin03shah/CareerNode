import { useEffect, useRef, useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Mic, Loader2, ChevronRight, User } from "lucide-react"
import { API_BASE, authHeaders } from "../lib/api"

// Drop a headshot in frontend/public/ named interviewer.(jpg|jpeg|png|webp)
// (shoulders-up, face roughly centered) and it appears automatically — the
// component tries each of these in order until one loads.
const INTERVIEWER_PHOTOS = [
  "/logos/interviewer.jpg",
  "/interviewer.jpg",
  "/interviewer.jpeg",
  "/interviewer.png",
  "/interviewer.webp",
]

// Where the eyes/mouth sit as a % of the circular frame's height, assuming the
// photo is object-fit: cover, centered on the face. Tune these two bands to
// match your exact photo's crop for the blink/talk overlays to line up.
const FACE = { eyeTop: 34, eyeH: 6, mouthTop: 55, mouthH: 9 }

/** Load voices, waiting for the voiceschanged event if needed (async-safe). */
function getVoicesAsync() {
  return new Promise((resolve) => {
    const voices = window.speechSynthesis.getVoices()
    if (voices.length > 0) { resolve(voices); return }
    // Chrome loads voices asynchronously
    window.speechSynthesis.onvoiceschanged = () => {
      resolve(window.speechSynthesis.getVoices())
    }
    // Fallback after 1s
    setTimeout(() => resolve(window.speechSynthesis.getVoices()), 1000)
  })
}

// Holds the currently-playing Sarvam <audio> so cancelSpeech() can stop it.
let currentAudio = null
// Bumped on every cancelSpeech() so an in-flight speakText() knows to bail out.
let speechToken = 0

/** Split text into speakable chunks. The FIRST chunk is just the opening sentence so
 *  synthesis is fast and speech starts almost immediately; the rest are grouped larger
 *  (~220 chars) to keep the request count low. */
function chunkForSpeech(text, maxLen = 220) {
  const sentences = (text || "").trim().match(/[^.!?]+[.!?]+|\S[^.!?]*$/g) || []
  const chunks = []
  let buf = ""
  sentences.forEach((s, idx) => {
    const seg = s.trim()
    if (!seg) return
    // Opening sentence on its own → fastest possible time-to-first-word.
    if (idx === 0) { chunks.push(seg); return }
    if (buf && (buf.length + seg.length + 1) > maxLen) { chunks.push(buf); buf = seg }
    else buf = buf ? `${buf} ${seg}` : seg
  })
  if (buf) chunks.push(buf)
  return chunks
}

/** Fetch one chunk of Sarvam TTS audio as a playable object URL (or null on failure). */
async function fetchTTS(text) {
  try {
    const res = await fetch(`${API_BASE}/text-to-speech`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ text }),
    })
    if (!res.ok) return null
    return URL.createObjectURL(await res.blob())
  } catch {
    return null
  }
}

/** Play one audio URL to completion. Resolves true if it played, false on error. */
function playUrl(url) {
  return new Promise((resolve) => {
    const audio = new Audio(url)
    currentAudio = audio
    const cleanup = () => { if (currentAudio === audio) currentAudio = null }
    audio.onended = () => { cleanup(); resolve(true) }
    audio.onerror = () => { cleanup(); resolve(false) }
    audio.play().catch(() => { cleanup(); resolve(false) })
  })
}

/**
 * Speak text with Sarvam AI TTS, sentence-by-sentence with look-ahead prefetch so
 * playback starts within ~1s and never skips the middle. Falls back to the browser
 * voice for any chunk Sarvam can't deliver. Signature unchanged for callers.
 */
export async function speakText(text, onStart, onEnd) {
  cancelSpeech()                 // stop anything already talking
  const myToken = ++speechToken  // claim this run; a later cancel invalidates it

  const chunks = chunkForSpeech(text)
  if (!chunks.length) { onEnd?.(); return }

  // Kick off the first synthesis immediately, then prefetch each next chunk while the
  // current one plays.
  let nextUrl = fetchTTS(chunks[0])
  let announced = false

  for (let i = 0; i < chunks.length; i++) {
    const url = await nextUrl
    if (myToken !== speechToken) return           // cancelled while synthesizing
    nextUrl = i + 1 < chunks.length ? fetchTTS(chunks[i + 1]) : null

    if (!announced) { onStart?.(); announced = true }

    if (url) {
      const ok = await playUrl(url)
      URL.revokeObjectURL(url)
      if (myToken !== speechToken) return         // cancelled during playback
      if (!ok) await browserSpeak(chunks[i])      // this chunk failed → browser voice
    } else {
      await browserSpeak(chunks[i])               // synthesis failed → browser voice
      if (myToken !== speechToken) return
    }
  }

  if (myToken === speechToken) onEnd?.()
}

/** Fallback: speak with the browser's built-in Web Speech API. */
async function browserSpeak(text, onStart, onEnd) {
  if (!window.speechSynthesis) { onEnd?.(); return }

  const voices    = await getVoicesAsync()
  const preferred = voices.find(v =>
    /Google US English|Microsoft Aria|Microsoft Zira|Samantha|Female/i.test(v.name)
  )

  return new Promise((resolve) => {
    // Cancel just before speaking to prevent React StrictMode double-queuing after the async await
    window.speechSynthesis.cancel()

    const utterance   = new SpeechSynthesisUtterance(text)
    utterance.rate    = 0.95
    utterance.pitch   = 1.0
    if (preferred) utterance.voice = preferred

    utterance.onstart = () => onStart?.()
    utterance.onend   = () => { onEnd?.(); resolve() }
    utterance.onerror = () => { onEnd?.(); resolve() }

    window.speechSynthesis.speak(utterance)
  })
}

export function cancelSpeech() {
  speechToken++   // invalidate any speakText() loop currently in progress
  if (currentAudio) {
    try { currentAudio.pause(); currentAudio.src = "" } catch { /* noop */ }
    currentAudio = null
  }
  if (window.speechSynthesis) window.speechSynthesis.cancel()
}

// ── Animated AI avatar ──────────────────────────────────────────────────────
// Field Manual palette
const FM = { paper: "#F3EFE6", panel: "#ECE6D8", ink: "#16140E", inkSoft: "#5E5849", inkFaint: "#8A8371", line: "#CFC7B4", signal: "#D8482E", signal2: "#22405E" }
const THEMES = {
  speaking:  { a: "#D8482E", b: "#b93b25", c: "#e0714f", glow: "216,72,46" },   // vermillion
  listening: { a: "#22405E", b: "#2f5478", c: "#3d6a94", glow: "34,64,94" },    // ink blue
  thinking:  { a: "#5E5849", b: "#8A8371", c: "#a89f88", glow: "94,88,73" },    // ink soft
  idle:      { a: "#8A8371", b: "#6b6656", c: "#a89f88", glow: "138,131,113" }, // ink faint
}

/** Fires `onBlink(true)` for a short beat at natural, semi-random intervals — real
 *  human blinking isn't metronomic, so we randomize the gap each cycle. */
function useNaturalBlink(setBlinking) {
  useEffect(() => {
    let timeout
    const cycle = () => {
      const gap = 2200 + Math.random() * 3200
      timeout = setTimeout(() => {
        setBlinking(true)
        setTimeout(() => setBlinking(false), 140)
        cycle()
      }, gap)
    }
    cycle()
    return () => clearTimeout(timeout)
  }, [setBlinking])
}

function AIFace({ isSpeaking, isListening, isThinking }) {
  const state     = isSpeaking ? "speaking" : isThinking ? "thinking" : isListening ? "listening" : "idle"
  const t         = THEMES[state]
  const active    = isSpeaking || isListening
  const [blinking, setBlinking] = useState(false)
  const [srcIdx, setSrcIdx]     = useState(0)   // which candidate photo URL we're trying
  const photoOk = srcIdx < INTERVIEWER_PHOTOS.length
  useNaturalBlink(setBlinking)

  const SIZE = 220

  return (
    <div className="relative flex items-center justify-center" style={{ width: 260, height: 260 }}>
      {/* Ambient glow */}
      <motion.div
        className="absolute rounded-full blur-3xl"
        style={{ width: 220, height: 220, background: `rgba(${t.glow},0.28)` }}
        animate={{ opacity: active ? [0.5, 0.85, 0.5] : [0.3, 0.45, 0.3], scale: active ? [1, 1.08, 1] : [1, 1.03, 1] }}
        transition={{ duration: active ? 1.6 : 3.5, repeat: Infinity, ease: "easeInOut" }}
      />

      {/* Expanding pulse rings (speaking / listening) */}
      {active && [0, 0.6, 1.2].map((delay, i) => (
        <motion.div
          key={i}
          className="absolute rounded-full border"
          style={{ width: SIZE + 14, height: SIZE + 14, borderColor: `rgba(${t.glow},0.4)` }}
          animate={{ scale: [1, 1.35], opacity: [0.55, 0] }}
          transition={{ duration: 2.2, repeat: Infinity, ease: "easeOut", delay }}
        />
      ))}

      {/* Rotating conic halo ring */}
      <motion.div
        className="absolute rounded-full"
        style={{
          width: SIZE + 32, height: SIZE + 32,
          background: `conic-gradient(from 0deg, transparent 0%, ${t.a} 18%, transparent 38%, ${t.b} 60%, transparent 82%, ${t.a} 100%)`,
          WebkitMaskImage: "radial-gradient(circle, transparent 68%, #000 70%, #000 76%, transparent 78%)",
          maskImage: "radial-gradient(circle, transparent 68%, #000 70%, #000 76%, transparent 78%)",
        }}
        animate={{ rotate: 360 }}
        transition={{ duration: active ? 6 : 14, repeat: Infinity, ease: "linear" }}
      />

      {/* Orbiting particles */}
      <motion.div
        className="absolute" style={{ width: SIZE + 40, height: SIZE + 40 }}
        animate={{ rotate: 360 }}
        transition={{ duration: active ? 10 : 22, repeat: Infinity, ease: "linear" }}
      >
        {[0, 90, 180, 270].map((deg, i) => (
          <div key={deg} className="absolute left-1/2 top-1/2" style={{ transform: `rotate(${deg}deg) translateX(${SIZE / 2 + 10}px)` }}>
            <div className="rounded-full" style={{
              width: i % 2 ? 4 : 6, height: i % 2 ? 4 : 6,
              background: t.c, boxShadow: `0 0 10px ${t.c}`,
            }} />
          </div>
        ))}
      </motion.div>

      {/* ── Photo avatar ── */}
      <motion.div
        className="relative rounded-full overflow-hidden"
        style={{
          width: SIZE, height: SIZE,
          boxShadow: `0 0 50px rgba(${t.glow},0.5)`,
          border: `2px solid rgba(${t.glow},0.55)`,
        }}
        animate={{
          scale: isSpeaking ? [1, 1.015, 1] : [1, 1.006, 1],   // breathing
          x: [0, 1.5, -1.5, 0], y: [0, -1, 1, 0],               // faint idle head drift
        }}
        transition={{ duration: isSpeaking ? 2.2 : 5, repeat: Infinity, ease: "easeInOut" }}
      >
        {photoOk ? (
          <img
            src={INTERVIEWER_PHOTOS[srcIdx]}
            alt="AI Interviewer"  
            onError={() => setSrcIdx(i => i + 1)}
            className="absolute inset-0 w-full h-full object-cover"
            draggable={false}
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-slate-800 to-slate-900 text-center px-4">
            <User size={56} className="text-slate-600" />
            <span className="text-[10px] text-slate-500 leading-tight">Add <b className="text-slate-400">public/interviewer.jpg</b></span>
          </div>
        )}

        {/* Blink overlay — soft shadow band across the eye-line, brief squeeze */}
        <motion.div
          className="absolute left-0 right-0 pointer-events-none"
          style={{
            top: `${FACE.eyeTop}%`, height: `${FACE.eyeH}%`,
            background: "linear-gradient(rgba(20,15,10,0.85), rgba(20,15,10,0.5))",
            transformOrigin: "center",
          }}
          animate={{ opacity: blinking ? 1 : 0, scaleY: blinking ? 1 : 0.2 }}
          transition={{ duration: 0.08, ease: "easeInOut" }}
        />

        {/* Talking-mouth overlay — subtle jaw/lip movement synced to speaking state */}
        {isSpeaking && (
          <motion.div
            className="absolute left-1/2 -translate-x-1/2 rounded-[50%] pointer-events-none"
            style={{
              top: `${FACE.mouthTop}%`, height: `${FACE.mouthH}%`, width: "34%",
              background: "radial-gradient(ellipse at center, rgba(60,20,25,0.55), transparent 75%)",
              transformOrigin: "top center",
            }}
            animate={{ scaleY: [0.5, 1.3, 0.7, 1.1, 0.5], opacity: [0.5, 0.85, 0.6, 0.8, 0.5] }}
            transition={{ duration: 0.6, repeat: Infinity, ease: "easeInOut" }}
          />
        )}

        {/* Gentle vignette so overlays blend into the photo */}
        <div className="absolute inset-0 rounded-full pointer-events-none"
          style={{ boxShadow: "inset 0 -14px 30px rgba(0,0,0,0.25), inset 0 10px 24px rgba(0,0,0,0.12)" }} />

        {/* Thinking scan line */}
        {isThinking && (
          <motion.div className="absolute left-0 right-0 h-10 pointer-events-none" style={{ background: `linear-gradient(rgba(${t.glow},0.4), transparent)` }}
            animate={{ top: ["-20%", "110%"] }} transition={{ duration: 1.4, repeat: Infinity, ease: "linear" }} />
        )}
      </motion.div>

      {/* Status badge */}
      <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 z-10">
        <AnimatePresence mode="wait">
          {isSpeaking ? (
            <motion.div key="speaking" initial={{opacity:0,y:4}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-4}}
              style={{ display: "flex", alignItems: "center", gap: 6, padding: "5px 12px", fontFamily: "'JetBrains Mono', monospace", fontSize: 11, letterSpacing: ".08em", background: FM.signal, color: FM.paper }}>
              <Mic size={10} /> SPEAKING
            </motion.div>
          ) : isThinking ? (
            <motion.div key="thinking" initial={{opacity:0,y:4}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-4}}
              style={{ display: "flex", alignItems: "center", gap: 6, padding: "5px 12px", fontFamily: "'JetBrains Mono', monospace", fontSize: 11, letterSpacing: ".08em", background: FM.ink, color: FM.paper }}>
              <Loader2 size={10} className="animate-spin" /> EVALUATING
            </motion.div>
          ) : isListening ? (
            <motion.div key="listening" initial={{opacity:0,y:4}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-4}}
              style={{ display: "flex", alignItems: "center", gap: 6, padding: "5px 12px", fontFamily: "'JetBrains Mono', monospace", fontSize: 11, letterSpacing: ".08em", background: FM.signal2, color: FM.paper }}>
              <span className="w-1.5 h-1.5 rounded-full animate-ping" style={{ background: FM.paper }} /> LISTENING
            </motion.div>
          ) : (
            <motion.div key="idle" initial={{opacity:0,y:4}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-4}}
              style={{ display: "flex", alignItems: "center", gap: 6, padding: "5px 12px", fontFamily: "'JetBrains Mono', monospace", fontSize: 11, letterSpacing: ".08em", background: FM.panel, color: FM.inkSoft, border: `1px solid ${FM.line}` }}>
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: FM.inkFaint }} /> READY
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

// ── Progress indicators ──────────────────────────────────────────────────────
function QuestionProgress({ questionCount, difficulty }) {
  const total = 10
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontFamily: "'JetBrains Mono', monospace", fontSize: 11, letterSpacing: ".08em", color: FM.inkFaint }}>
        <span>QUESTION {String(questionCount).padStart(2, "0")} / ~{total}</span>
        <span style={{ padding: "3px 9px", border: `1px solid ${FM.line}`, color: FM.inkSoft, textTransform: "uppercase" }}>{difficulty || "medium"}</span>
      </div>
      <div style={{ display: "flex", gap: 4 }}>
        {Array.from({length: total}).map((_, i) => (
          <motion.div key={i} style={{ height: 3, flex: 1, background: i < questionCount ? FM.ink : FM.line }}
            animate={i === questionCount - 1 ? {opacity:[0.4,1,0.4]} : {}}
            transition={{duration:1.5, repeat:Infinity}} />
        ))}
      </div>
    </div>
  )
}

// ── Main component ───────────────────────────────────────────────────────────
export default function AIAvatarPanel({
  currentQuestion,
  isSpeaking,
  isListening,
  isThinking,
  questionCount,
  difficulty,
  role,
  company,
}) {
  const [displayedWords, setDisplayedWords] = useState([])
  const wordsRef = useRef([])

  // Animate question words in one-by-one when question changes
  useEffect(() => {
    if (!currentQuestion) { setDisplayedWords([]); return }
    setDisplayedWords([])
    wordsRef.current = []
    const words = currentQuestion.split(" ")
    words.forEach((word, i) => {
      setTimeout(() => {
        wordsRef.current = [...wordsRef.current, word]
        setDisplayedWords([...wordsRef.current])
      }, i * 60)
    })
  }, [currentQuestion])

  return (
    <div className="h-full flex flex-col items-center justify-between py-8 px-6 select-none">
      {/* Header */}
      <div className="text-center space-y-1.5">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, fontFamily: "'JetBrains Mono', monospace", fontSize: 12, letterSpacing: ".12em", color: FM.ink }}>
          <span className="w-2 h-2 animate-pulse" style={{ background: FM.signal }} />
          AI INTERVIEWER
        </div>
        <p style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: FM.inkFaint, letterSpacing: ".04em" }}>
          {role && company ? `${role} · ${company}` : "Configuring session…"}
        </p>
      </div>

      {/* Avatar */}
      <AIFace isSpeaking={isSpeaking} isListening={isListening} isThinking={isThinking} />

      {/* Question subtitle box */}
      <div className="w-full space-y-4">
        <QuestionProgress questionCount={questionCount || 0} difficulty={difficulty} />

        <AnimatePresence mode="wait">
          {currentQuestion && (
            <motion.div
              key={currentQuestion}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              style={{ position: "relative", border: `1px solid ${FM.line}`, background: FM.panel, padding: 18 }}
            >
              {/* Accent line */}
              <div style={{ position: "absolute", left: 0, top: 16, bottom: 16, width: 3, background: FM.signal }} />
              <div style={{ paddingLeft: 14 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
                  <ChevronRight size={12} style={{ color: FM.signal }} />
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: ".16em", color: FM.signal }}>CURRENT QUESTION</span>
                </div>
                <p style={{ fontSize: 14.5, lineHeight: 1.55, color: FM.ink, fontWeight: 500, margin: 0 }}>
                  {displayedWords.map((word, i) => (
                    <motion.span key={`${currentQuestion}-${i}`} initial={{opacity:0}} animate={{opacity:1}}
                      transition={{duration:0.2}} className="inline-block mr-[0.25em]">
                      {word}
                    </motion.span>
                  ))}
                  {isSpeaking && <span className="inline-block w-[2px] h-[0.9em] align-middle ml-0.5 animate-pulse" style={{ background: FM.signal }} />}
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
