import React, { useEffect, useState } from 'react'
import { activeTranscripts, transcriptionErrors, transcribeMemo } from './memo-transcription'
import { getTranscript, type Transcript } from './voice-note-storage'
import { defineLenses } from '../structure/EntityLens'

export const audioLenses = defineLenses([
  { tag: 'embedding', label: 'Embedding', layout: 'block', raised: true },
  { tag: 'transcript', label: 'Transcript', layout: 'block', raised: true },
  { tag: 'tag', label: 'Tag', layout: 'inline' },
])

export function AudioPreview({ lens, audioId }: { audioId: string | null; lens: 'transcript' | 'embedding' }) {
  const transcript = lens === 'transcript'
  return <span style={{ display: 'grid', gap: 4, padding: 6, font: '13px/1.45 system-ui', color: '#334155' }}>
    <strong>{transcript ? 'Transcript' : 'Embedding'}</strong>
    {transcript ? <MemoTranscript key={audioId} id={audioId} /> :
      <span>Eventually this will use an embedding model to make this audio more searchable.</span>}
  </span>
}

function MemoTranscript({ id }: { id: string | null }) {
  const [segments, setSegments] = useState<Transcript | null>(null)
  const [error, setError] = useState('')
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
    if (id && transcriptionErrors.has(id)) {
      setError(transcriptionErrors.get(id)!)
      setBusy(false)
      return
    }
    if (id) void show(activeTranscripts.get(id) ?? getTranscript(id))
  }, [id])

  if (!id) return <span>Recording unavailable on this device.</span>
  if (segments) return <>
    {segments.map(({ startSeconds, text }) =>
      <span key={startSeconds} style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 12 }}>
        <span style={{ color: '#64748b', fontVariantNumeric: 'tabular-nums' }}>
          {Math.floor(startSeconds / 60)}:{String(startSeconds % 60).padStart(2, '0')}
        </span>
        <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', userSelect: 'text' }}>{text}</span>
      </span>)}
  </>
  if (busy) return <span role="status">{activeTranscripts.has(id) ? 'Transcribing with Gemini…' : 'Loading transcript…'}</span>
  return <>
    <span>Send this recording to Gemini for transcription. The transcript stays on this device.</span>
    {error && <span role="alert" style={{ color: '#b42318' }}>{error}</span>}
    <button type="button" onClick={() => void show(transcribeMemo(id))}
      style={{ justifySelf: 'start', marginTop: 6, background: '#334155', color: 'white', borderRadius: 6, padding: '6px 12px' }}>
      {error ? 'Retry with Gemini' : 'Transcribe with Gemini'}
    </button>
  </>
}
