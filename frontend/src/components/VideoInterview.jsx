import { useState, useRef, useEffect, useCallback } from "react"
import { startCaptions } from "../lib/liveCaptions"
import Webcam from "react-webcam"
import { motion, AnimatePresence } from "framer-motion"
import { Mic, MicOff, Loader2, Video, VideoOff, AlertCircle } from "lucide-react"
import { API_BASE, authHeaders } from "../lib/api"

// Field Manual palette
const FM = { paper: "#F3EFE6", panel: "#ECE6D8", ink: "#16140E", inkSoft: "#5E5849", inkFaint: "#8A8371", line: "#CFC7B4", signal: "#D8482E", signal2: "#22405E" }

// ── Confidence Gauge ─────────────────────────────────────────────────────────
function ConfidenceGauge({ score, level, signals }) {
  const color = level === "High" ? FM.signal2 : level === "Medium" ? FM.inkSoft : FM.signal
  const circumference = 2 * Math.PI * 36
  const offset = circumference - (score / 100) * circumference

  return (
    <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }}
      style={{ background: FM.panel, border: `1px solid ${FM.line}`, padding: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        {/* Circular gauge */}
        <div style={{ position: "relative", width: 76, height: 76, flexShrink: 0 }}>
          <svg viewBox="0 0 80 80" width="100%" height="100%" style={{ transform: "rotate(-90deg)" }}>
            <circle cx="40" cy="40" r="36" fill="none" stroke={FM.line} strokeWidth="6" />
            <motion.circle cx="40" cy="40" r="36" fill="none"
              stroke={color} strokeWidth="6" strokeLinecap="butt"
              strokeDasharray={circumference}
              animate={{ strokeDashoffset: offset }}
              transition={{ duration: 0.8, ease: "easeOut" }} />
          </svg>
          <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
            <span style={{ fontSize: 20, fontWeight: 800, lineHeight: 1, color: FM.ink }}>{score}</span>
            <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 8, color: FM.inkFaint, letterSpacing: ".1em" }}>VOICE</span>
          </div>
        </div>

        {/* Level + top signal */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: ".08em", padding: "4px 9px", border: `1px solid ${color}`, color, textTransform: "uppercase" }}>{level} Confidence</span>
          {signals?.slice(0, 2).map((sig, i) => (
            <p key={i} style={{ fontSize: 11, color: FM.inkSoft, lineHeight: 1.4, margin: "6px 0 0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sig}</p>
          ))}
        </div>
      </div>

      {signals?.length > 2 && (
        <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${FM.line}` }}>
          {signals.slice(2).map((sig, i) => (
            <p key={i} style={{ fontSize: 10.5, color: FM.inkFaint, lineHeight: 1.5, margin: 0 }}>— {sig}</p>
          ))}
        </div>
      )}
    </motion.div>
  )
}

// ── Recording timer ───────────────────────────────────────────────────────────
function RecordingTimer({ isRecording, maxSeconds = 60 }) {
  const [elapsed, setElapsed] = useState(0)
  const intervalRef = useRef(null)

  useEffect(() => {
    if (isRecording) {
      setElapsed(0)
      intervalRef.current = setInterval(() => setElapsed(s => s + 1), 1000)
    } else {
      clearInterval(intervalRef.current)
    }
    return () => clearInterval(intervalRef.current)
  }, [isRecording])

  const pct = Math.min(elapsed / maxSeconds, 1) * 100
  const overLimit = elapsed >= maxSeconds

  const fmt = (s) => `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "'JetBrains Mono', monospace", fontSize: 11 }}>
        <span style={{ fontWeight: 700, color: overLimit ? FM.signal : FM.ink }} className={overLimit ? "animate-pulse" : ""}>
          {fmt(elapsed)}
        </span>
        <span style={{ color: FM.inkFaint }}>{fmt(maxSeconds)} MAX</span>
      </div>
      <div style={{ height: 3, background: FM.line, overflow: "hidden" }}>
        <motion.div style={{ height: "100%", background: overLimit ? FM.signal : FM.ink }}
          animate={{ width: `${pct}%` }} transition={{ duration: 0.5 }} />
      </div>
    </div>
  )
}

// ── Waveform visualizer ────────────────────────────────────────────────────────
function AudioWaveform({ isRecording }) {
  return (
    <div className="flex items-center gap-[3px] h-6">
      {Array.from({length: 12}).map((_, i) => (
        <motion.div key={i}
          style={{ width: 3, background: FM.signal2 }}
          animate={isRecording
            ? { height: ["6px", `${6 + Math.random()*16}px`, "6px"] }
            : { height: "3px" }}
          transition={{ duration: 0.3 + i*0.05, repeat: Infinity, repeatType: "reverse" }}
        />
      ))}
    </div>
  )
}

// ── Main component ───────────────────────────────────────────────────────────
export default function VideoInterview({
  onTranscript,
  reviewing = false,
  speaking = false,
  isSubmitting,
  isListeningMode,          // true when AI finished speaking → user should speak
  confidenceData,           // {confidence_score, level, signals}
  onRecordingStart,
  onRecordingStop,          // called with speaking_duration_s
}) {
  const [isRecording, setIsRecording]     = useState(false)
  const [isProcessing, setIsProcessing]   = useState(false)
  const [videoEnabled, setVideoEnabled]   = useState(true)
  const [micError, setMicError]           = useState(null)
  const [showConfidence, setShowConfidence] = useState(false)

  const mediaRecorderRef = useRef(null)
  const audioChunksRef   = useRef([])
  const webcamRef        = useRef(null)
  const streamRef        = useRef(null)
  const startTimeRef     = useRef(null)
  const recognitionRef   = useRef(null)
  const captionBox = useRef(null)
  const starting = useRef(false)
  const mounted = useRef(false)
  const [caption, setCaption] = useState("")
  const [captionUnavailable, setCaptionUnavailable] = useState(false)
  const [submittedText, setSubmittedText] = useState("")

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      recognitionRef.current?.close()
      const recorder = mediaRecorderRef.current
      if (recorder) recorder.onstop = null
      streamRef.current?.getTracks().forEach(track => track.stop())
    }
  }, [])

  useEffect(() => {
    const box = captionBox.current
    if (box) box.scrollTop = box.scrollHeight
  }, [caption, submittedText])

  // Auto-start recording when it's the user's turn
  useEffect(() => {
    if (isListeningMode && !speaking && !reviewing && !isRecording && !isProcessing && !isSubmitting) {
      startRecording()
    }
  }, [isListeningMode, reviewing, speaking])

  // Show confidence panel whenever new data arrives
  useEffect(() => {
    if (confidenceData?.confidence_score !== undefined) {
      setShowConfidence(true)
    }
  }, [confidenceData])

  const startRecording = useCallback(async () => {
    if (starting.current || mediaRecorderRef.current?.state === "recording") return
    starting.current = true
    setMicError(null)
    setCaption("")
    setSubmittedText("")
    setCaptionUnavailable(false)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!mounted.current) {
        stream.getTracks().forEach(track => track.stop())
        return
      }
      streamRef.current = stream

      // Pick best supported mime type (Chrome prefers webm, Safari uses mp4)
      const mimeType = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/ogg;codecs=opus",
        "audio/mp4",
      ].find(m => MediaRecorder.isTypeSupported(m)) || ""

      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : {})
      mediaRecorderRef.current = recorder
      audioChunksRef.current   = []
      startTimeRef.current     = Date.now()

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data)
      }

      recorder.onstop = async () => {
        const durationS = (Date.now() - startTimeRef.current) / 1000
        onRecordingStop?.(durationS)
        
        const captions = recognitionRef.current
        captions?.stop()
        stream.getTracks().forEach(track => track.stop())

        setIsProcessing(true)
        // Use the actual mime type for the filename extension
        const ext      = mimeType.includes("mp4") ? "mp4" : mimeType.includes("ogg") ? "ogg" : "webm"
        const filename = `recording.${ext}`
        const blob     = new Blob(audioChunksRef.current, { type: mimeType || "audio/webm" })
        const form     = new FormData()
        form.append("audio", blob, filename)

        let transcript = ""
        try {
          const res = await fetch(`${API_BASE}/speech-to-text`, { method: "POST", headers: authHeaders(), body: form })
          if (!res.ok) throw new Error("STT failed")
          const data = await res.json()
          if (typeof data.transcript === "string" && !data.transcript.includes("[STT Error")) {
            transcript = data.transcript.trim()
          }
        } catch {
          // Use finalized browser speech below when server transcription fails.
        } finally {
          captions?.close()
          if (mounted.current) setIsProcessing(false)
        }
        if (!mounted.current) return
        transcript ||= captions?.transcript()
        if (transcript) {
          setSubmittedText(transcript)
          onTranscript(transcript, durationS)
        } else {
          setMicError("Could not hear you (no speech detected). Please speak louder and try again.")
        }
      }

      recorder.start(250)
      recognitionRef.current = startCaptions(
        window.SpeechRecognition || window.webkitSpeechRecognition,
        setCaption,
        () => setCaptionUnavailable(true),
      )
      setIsRecording(true)
      onRecordingStart?.()
    } catch (err) {
      streamRef.current?.getTracks().forEach(track => track.stop())
      if (err.name === "NotAllowedError") {
        setMicError("Microphone access denied. Please allow microphone access to continue.")
      } else {
        setMicError("Could not access microphone. Check your browser settings.")
      }
      console.error("Mic error:", err)
    } finally {
      starting.current = false
    }
  }, [onTranscript, onRecordingStart, onRecordingStop])

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current?.state === "recording") {
      setIsProcessing(true)
      mediaRecorderRef.current.stop()
      setIsRecording(false)
    }
  }, [])

  const retryRecording = () => {
    setMicError(null)
    startRecording()
  }

  const btnLabel = isProcessing
    ? "Processing…"
    : isRecording
    ? "Stop & Submit Answer"
    : isSubmitting
    ? "AI is evaluating…"
    : "Start Speaking"

  const btnBg = isRecording ? FM.signal : (isProcessing || isSubmitting) ? FM.inkFaint : FM.ink

  return (
    <div className="h-full flex flex-col gap-4 p-6">
      {/* Webcam feed */}
      <div className="relative flex-1 overflow-hidden min-h-0" style={{ border: `1px solid ${FM.line}`, background: "#000" }}>
        {videoEnabled ? (
          <Webcam
            ref={webcamRef}
            audio={false}
            mirrored={true}
            className="w-full h-full object-cover"
            style={{ minHeight: "100%" }}
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-3" style={{ color: FM.inkFaint, background: FM.panel }}>
            <VideoOff size={40} />
            <span className="mono" style={{ fontSize: 11 }}>CAMERA OFF</span>
          </div>
        )}

        {/* REC indicator */}
        <AnimatePresence>
          {isRecording && (
            <motion.div initial={{opacity:0,scale:0.8}} animate={{opacity:1,scale:1}} exit={{opacity:0}}
              className="absolute top-3 left-3 flex items-center gap-2 px-3 py-1.5"
              style={{ background: FM.signal, color: FM.paper }}>
              <motion.span className="w-2 h-2" style={{ background: FM.paper }}
                animate={{opacity:[1,0,1]}} transition={{duration:1,repeat:Infinity}} />
              <span className="mono" style={{ fontSize: 11, fontWeight: 700 }}>REC</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Toggle camera */}
        <button
          type="button"
          onClick={() => setVideoEnabled(v => !v)}
          className="absolute top-3 right-3 p-2 transition-colors"
          style={{ background: "rgba(243,239,230,0.9)", color: FM.ink, border: `1px solid ${FM.line}` }}
        >
          {videoEnabled ? <Video size={14} /> : <VideoOff size={14} />}
        </button>

        {/* Listening pulse overlay */}
        <AnimatePresence>
          {isListeningMode && !isRecording && !isProcessing && (
            <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
              className="absolute inset-0 pointer-events-none" style={{ border: `2px solid ${FM.signal2}` }}>
              <motion.div className="absolute inset-0" style={{ border: `2px solid ${FM.signal2}` }}
                animate={{ opacity: [0.7, 0, 0.7] }} transition={{ duration: 1.5, repeat: Infinity }} />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Waveform when recording */}
        <AnimatePresence>
          {isRecording && (
            <motion.div initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} exit={{opacity:0,y:8}}
              className="absolute bottom-4 left-1/2 -translate-x-1/2 px-4 py-2"
              style={{ background: "rgba(243,239,230,0.92)", border: `1px solid ${FM.line}` }}>
              <AudioWaveform isRecording={isRecording} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {(isRecording || isProcessing || submittedText) && (
        <section aria-label="Your speech" className="shrink-0 px-4 py-3"
          style={{ background: FM.paper, border: `1px solid ${FM.line}` }}>
          <div className="mono" style={{ fontSize: 10, letterSpacing: ".12em", color: FM.signal2 }}>
            {submittedText ? "SUBMITTED ANSWER" : isProcessing ? "TRANSCRIBING" : captionUnavailable ? "RECORDING" : "LIVE CAPTIONS"}
          </div>
          <div ref={captionBox} aria-live="polite" aria-atomic="false"
            style={{ marginTop: 4, fontSize: 16, lineHeight: 1.5, maxHeight: "4.5em", overflowY: "auto",
              overflowWrap: "anywhere", color: submittedText || caption ? FM.ink : FM.inkSoft }}>
            {submittedText || (captionUnavailable
              ? "Live captions unavailable. Your transcript will appear after recording."
              : caption || (isProcessing ? "Checking your audio..." : "Listening for your voice..."))}
          </div>
        </section>
      )}

      {/* Timer (only when recording) */}
      <AnimatePresence>
        {isRecording && (
          <motion.div initial={{opacity:0,height:0}} animate={{opacity:1,height:"auto"}} exit={{opacity:0,height:0}}>
            <RecordingTimer isRecording={isRecording} maxSeconds={60} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mic error */}
      <AnimatePresence>
        {micError && (
          <motion.div initial={{opacity:0,y:4}} animate={{opacity:1,y:0}} exit={{opacity:0,y:4}}
            className="flex items-start gap-2 px-3 py-2.5" style={{ background: FM.paper, border: `1px solid ${FM.signal}` }}>
            <AlertCircle size={14} style={{ color: FM.signal, marginTop: 2, flexShrink: 0 }} />
            <div className="flex-1 min-w-0">
              <p style={{ fontSize: 12, color: FM.inkSoft, lineHeight: 1.4, margin: 0 }}>{micError}</p>
              <button onClick={retryRecording} className="uline mono" style={{ marginTop: 4, fontSize: 11, color: FM.signal, background: "transparent", border: 0, cursor: "pointer" }}>
                TRY AGAIN
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Control button */}
      {!reviewing && <button
        type="button"
        disabled={speaking || isProcessing || isSubmitting}
        onClick={isRecording ? stopRecording : startRecording}
        className="w-full py-4 font-semibold text-sm flex items-center justify-center gap-2 transition-all"
        style={{ background: btnBg, color: FM.paper, border: "none", cursor: (isProcessing || isSubmitting) ? "not-allowed" : "pointer" }}
      >
        {isProcessing ? (
          <><Loader2 size={16} className="animate-spin" /> Processing audio…</>
        ) : isRecording ? (
          <><MicOff size={16} /> Stop &amp; Submit Answer</>
        ) : isSubmitting ? (
          <><Loader2 size={16} className="animate-spin" /> AI is evaluating…</>
        ) : (
          <><Mic size={16} /> Start Speaking</>
        )}
      </button>}

      {/* Confidence meter */}
      <AnimatePresence>
        {reviewing && showConfidence && confidenceData && (
          <ConfidenceGauge
            score={confidenceData.confidence_score ?? 0}
            level={confidenceData.level ?? "Low"}
            signals={confidenceData.signals ?? []}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
