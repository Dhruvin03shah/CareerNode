// Browser recognition previews the recording. Only finalized segments can
// serve as a backup if the server cannot transcribe the audio.
export function startCaptions(Recognition, onPreview, onUnavailable) {
  if (!Recognition) {
    onUnavailable()
    return null
  }

  let recognition
  let previous = ""
  let finalized = ""
  let listening = true
  const join = (...parts) => parts.filter(Boolean).join(" ")

  function close() {
    listening = false
    if (!recognition) return
    recognition.onresult = recognition.onend = recognition.onerror = null
    try { recognition.abort() } catch { /* Already closed */ }
  }

  function unavailable() {
    if (listening) onUnavailable()
    close()
  }

  try {
    recognition = new Recognition()
    recognition.continuous = true
    recognition.interimResults = true
    recognition.onresult = ({ results }) => {
      // Each result list includes earlier final segments and revisable text.
      const segments = Array.from(results)
      const text = segment => segment[0].transcript.trim()
      finalized = join(previous, ...segments.filter(s => s.isFinal).map(text))
      onPreview(join(previous, ...segments.map(text)))
    }
    recognition.onerror = event => {
      if (event.error !== "no-speech") unavailable()
    }
    recognition.onend = () => {
      if (!listening) return
      previous = finalized
      try { recognition.start() } catch { unavailable() }
    }
    recognition.start()
  } catch {
    unavailable()
  }

  return {
    stop() {
      listening = false
      // Allow the browser to finish its last segment during transcription.
      try { recognition?.stop() } catch { /* Already stopped */ }
    },
    close,
    transcript: () => finalized,
  }
}
