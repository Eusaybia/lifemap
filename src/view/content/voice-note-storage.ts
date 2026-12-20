import { readRecord, storeRecord } from './local-media-storage'

const DB_NAME = 'kairos-voice-notes'

// Highest-quality capture we can negotiate in the browser. AAC (audio/mp4) is
// preferred because it plays natively in <audio> on Safari/WKWebView; Opus is
// the fallback for Chromium where mp4 recording is unavailable.
export const AUDIO_BITS_PER_SECOND = 256000

const MIME_CANDIDATES = [
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mp4',
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
]

export function pickAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return ''
  for (const candidate of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(candidate)) return candidate
    } catch {
      // isTypeSupported can throw on some engines; keep probing.
    }
  }
  return ''
}

// Separate database so older open tabs need no audio schema upgrade.
const TRANSCRIPTS = 'kairos-voice-transcripts'
export type Transcript = { startSeconds: number; text: string }[]
export const storeLocalAudio = (id: string, blob: Blob) => storeRecord(DB_NAME, id, blob)
export const getLocalAudioBlob = (id: string) => readRecord<Blob>(DB_NAME, id)
export const storeTranscript = (id: string, segments: Transcript) => storeRecord(TRANSCRIPTS, id, segments)
export const getTranscript = (id: string) => readRecord<Transcript>(TRANSCRIPTS, id)
