// Keep a small page-local cache of question blobs. Each playback owns its URL.
export function questionAudioCache(load) {
  const questions = new Map()
  return async (text, isQuestion) => {
    if (!isQuestion) return load(text)
    if (!questions.has(text)) {
      if (questions.size >= 12) questions.delete(questions.keys().next().value)
      questions.set(text, load(text))
    }
    const request = questions.get(text)
    let blob
    try {
      blob = await request
      return blob
    } finally {
      if (!blob && questions.get(text) === request) questions.delete(text)
    }
  }
}
