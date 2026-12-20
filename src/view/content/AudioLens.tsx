import React, { useEffect, useState } from 'react'
import { progress, activeTranscripts, transcriptionErrors, transcribeMemo } from './memo-transcription'
import { getTranscript, type Transcript } from './voice-note-storage'
import { defineLenses } from '../structure/EntityLens'

export const mediaLenses = defineLenses([
  { tag: 'tag', label: 'Tag', layout: 'inline' },
  { tag: 'player', label: 'Player', layout: 'block', raised: true },
  { tag: 'transcript', label: 'Transcript', layout: 'block', raised: true },
])

export function MemoTranscript({ id, blob, seek }: { id: string; blob?: Blob; seek: (seconds: number) => void }) {
  const [segments, setSegments] = useState<Transcript | null>(null)
  const [error, setError] = useState('')
  const [part, setPart] = useState(progress.get(id))
  const [busy, setBusy] = useState(true)

  async function show(job: Promise<Transcript | null>) {
    setBusy(true)
    setError('')
    try {
      setSegments(await job)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Transcription unavailable.')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    function join(event: Event) {
      if ((event as CustomEvent).detail === id) void show(activeTranscripts.get(id)!)
    }
    const report = () => setPart(progress.get(id))
    window.addEventListener('media-progress', report)
    window.addEventListener('media-transcribing', join)
    if (id && transcriptionErrors.has(id)) {
      setError(transcriptionErrors.get(id)!)
      setBusy(false)
    } else if (id) void show(activeTranscripts.get(id) ?? getTranscript(id))
    return () => {
      window.removeEventListener('media-progress', report)
      window.removeEventListener('media-transcribing', join)
    }
  }, [id])

  if (!id) return <span>Recording unavailable on this device.</span>
  if (segments) return <>
    {segments.map(({ startSeconds, text }) =>
      <span key={startSeconds} style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 12 }}>
        <button type="button" onClick={() => seek(startSeconds)} style={{ color: '#64748b', fontVariantNumeric: 'tabular-nums' }}>
          {Math.floor(startSeconds / 60)}:{String(startSeconds % 60).padStart(2, '0')}
        </button>
        <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', userSelect: 'text' }}>{text}</span>
      </span>)}
  </>
  if (busy) return <span role="status">{activeTranscripts.has(id) ? 'Transcribing with Gemini…' : 'Loading transcript…'}{part && ' ' + part}</span>
  return <>
    <span>Send this recording to Gemini for transcription. The transcript stays on this device.</span>
    {error && <span role="alert" style={{ color: '#b42318' }}>{error}</span>}
    <button type="button" disabled={!blob} onClick={() => void transcribeMemo(id, blob).catch(() => {})}
      style={{ justifySelf: 'start', marginTop: 6, background: '#334155', color: 'white', borderRadius: 6, padding: '6px 12px' }}>
      {error ? 'Retry with Gemini' : 'Transcribe with Gemini'}
    </button>
  </>
}
