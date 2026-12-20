import { getLocalAudioBlob, storeTranscript, type Transcript } from './voice-note-storage'

// Demiurge CloudSpeech.wave — normalize Safari AAC and Chromium Opus locally.
function wave(samples: Float32Array) {
  const buffer = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(buffer)
  const tag = (at: number, value: string) =>
    new Uint8Array(buffer, at, 4).set(new TextEncoder().encode(value))
  tag(0, "RIFF")
  view.setUint32(4, buffer.byteLength - 8, true)
  tag(8, "WAVE")
  tag(12, "fmt ")
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, 16_000, true)
  view.setUint32(28, 32_000, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  tag(36, "data")
  view.setUint32(40, buffer.byteLength - 44, true)
  for (let index = 0; index < samples.length; index++) {
    const sample = Math.max(-1, Math.min(1, samples[index]!))
    view.setInt16(44 + index * 2, Math.round(sample * (sample < 0 ? 32768 : 32767)), true)
  }
  return buffer
}

// A lens can unmount while Gemini is working. Rejoin the same request on return.
export const progress = new Map<string, string>()
export const activeTranscripts = new Map<string, Promise<Transcript>>()

// Start only at creation. Rendering a saved or shared reference must never send it again.
export const transcriptionErrors = new Map<string, string>()
export function transcribeNewMemo(id: string, source?: Blob) {
  void transcribeMemo(id, source).catch(() => { /* The Transcript lens presents the error and retry action. */ })
}

export function transcribeMemo(id: string, source?: Blob) {
  const active = activeTranscripts.get(id)
  if (active) return active
  transcriptionErrors.delete(id)
  const job = transcribe(id, source).catch(error => {
    transcriptionErrors.set(id, error instanceof Error ? error.message : 'Transcription unavailable.')
    throw error
  }).finally(() => {
    progress.delete(id)
    activeTranscripts.delete(id)
  })
  activeTranscripts.set(id, job)
  window.dispatchEvent(new CustomEvent('media-transcribing', { detail: id }))
  return job
}

async function transcribe(id: string, source?: Blob) {
  const blob = source ?? await getLocalAudioBlob(id)
  if (!blob) throw new Error('This recording is unavailable on this device.')
  const rate = 16_000
  const decoded = await decodeStream(id, blob)
  const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i))
  const segments: Transcript = []
  // Bound each inline request below 4 MB. Times refer to real audio boundaries.
  const chunk = rate * 120
  for (let offset = 0; offset < decoded.length; offset += chunk) {
    if (decoded.length > chunk) {
      progress.set(id, 'Part ' + (1 + offset / chunk) + ' of ' + Math.ceil(decoded.length / chunk))
      window.dispatchEvent(new CustomEvent('media-progress', { detail: id }))
    }
    const mono = new Float32Array(Math.min(chunk, decoded.length - offset))
    for (const channel of channels) {
      for (let i = 0; i < mono.length; i++) mono[i] += channel[offset + i] / channels.length
    }
    const response = await fetch('/api/lifemap/transcription/memo', {
      method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: wave(mono),
      signal: AbortSignal.timeout(65_000),
    })
    const result = await response.json().catch(() => null)
    if (!response.ok || typeof result?.text !== 'string') {
      throw new Error(result?.error || 'Unable to transcribe this recording.')
    }
    if (result.text.trim()) segments.push({ startSeconds: offset / rate, text: result.text.trim() })
  }
  if (!segments.length) throw new Error('No speech detected.')
  await storeTranscript(id, segments)
  return segments
}

// Share the in-flight decode, but release PCM as soon as consumers finish.
const decoding = new Map<string, Promise<AudioBuffer>>()
export function decodeStream(id: string, blob: Blob) {
  const existing = decoding.get(id)
  if (existing) return existing
  const task = blob.arrayBuffer().then(bytes => new OfflineAudioContext(1, 1, 16000).decodeAudioData(bytes))
    .catch(() => { throw new Error('No decodable audio track.') })
    .finally(() => decoding.delete(id))
  decoding.set(id, task)
  return task
}
