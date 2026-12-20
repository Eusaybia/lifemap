'use client'

import React, { useEffect, useRef, useState } from 'react'
import type { NodeViewProps } from '@tiptap/react'
import { EntityGrip, LensAnchor } from '../structure/EntityLens'
import { raisedPaperStyle } from '../structure/PaperSurface'
import { getColorForHashtag, POPULAR_HASHTAGS } from './hashtagVisuals'
import { mediaLenses, MemoTranscript } from './AudioLens'
import { mediaSource, localMedia, waveform } from './mediaSource'
import { pending, uploadMedia } from './videoTransfer'
import { playback, insertActiveTimestamp, type Player } from './videoPlayback'
import { formatVideoTimestampLabel as clock } from './VideoTimestampMention'

export const mediaAttributes = {
  // Clipboard copies become independent occurrences, while Yjs keeps the original target.
  occurrence: { default: null, rendered: false },
  mediaTags: { default: '', parseHTML: (el: HTMLElement) => el.getAttribute('data-media-tags') || '',
    renderHTML: (attrs: Record<string, string>) => ({ 'data-media-tags': attrs.mediaTags }) },
}

export function MediaView(props: NodeViewProps) {
  const audio = props.node.type.name === 'voiceNote'
  const id = audio ? props.node.attrs.audioId || props.node.attrs.id : props.node.attrs.videoId
  return <MediaReference key={id} {...props} id={id} audio={audio} />
}

function MediaReference({ editor, node, getPos, id, audio, selected }: NodeViewProps & { id: string; audio: boolean }) {
  const { remoteUrl, cloudUrl, cloudKey } = node.attrs
  const [label, setLabel] = useState(node.attrs.label || (audio ? 'Voice memo' : 'Video'))
  const lens = mediaLenses.resolve(node.attrs.lens === 'video' ? 'player' : node.attrs.lens, 'tag')
  const inline = lens.tag === 'tag'
  const expanded = lens.tag === 'player'
  const Grip = React.useContext(EntityGrip)
  const host = useRef<HTMLSpanElement>(null)
  const ref = useRef<HTMLMediaElement | null>(null)
  const player = useRef<Player | null>(null)
  const [blob, setBlob] = useState<Blob>()
  const [peaks, setPeaks] = useState<number[]>([])
  const [silent, setSilent] = useState(false)
  const [error, setError] = useState('')
  const [sync, setSync] = useState('')
  const [attempt, retry] = React.useReducer(n => n + 1, 0)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState<number>(node.attrs.duration || 0)
  const [markers, setMarkers] = useState<number[]>([])
  const [speed, setSpeed] = useState(1)
  const [volume, setVolume] = useState(1)
  const session = playback(editor)
  const position = useRef(getPos)
  position.current = getPos
  const selectLens = React.useCallback((tag: string) => {
    const pos = position.current()
    if (typeof pos !== 'number' || editor.isDestroyed || !editor.isEditable) return
    const attrs = editor.state.doc.nodeAt(pos)?.attrs
    if (attrs && (attrs.audioId || attrs.videoId || attrs.id) === id && attrs.lens !== tag)
      editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, 'lens', tag))
  }, [editor, id])

  useEffect(() => {
    if (!id) return
    let live = true
    setSync('')
    async function syncNew() {
      if (!await pending(id) || !live) return
      const file = await localMedia(id, audio)
      if (!live || !file) return
      setSync('Uploading…')
      await uploadMedia(id, file)
      if (live) setSync('')
    }
    syncNew().catch(err => { if (live) setSync(err.message === 'Sign in to upload' ? err.message : 'Not synced') })
    window.addEventListener('online', retry)
    return () => { live = false; window.removeEventListener('online', retry) }
  }, [id, audio, attempt])

  useEffect(() => {
    if (!id || blob) return
    let live = true
    setError('')
    mediaSource(id, audio, remoteUrl, cloudUrl, cloudKey).then(value => {
      if (live) setBlob(value)
    }).catch(() => { if (live) setError('Media unavailable') })
    return () => { live = false }
  }, [id, audio, remoteUrl, cloudUrl, cloudKey, attempt, blob])

  useEffect(() => {
    const media = ref.current!
    let live = true
    let queued: number | undefined
    const current: Player = {
      id, audio, element: host.current!, media,
      position: () => position.current(),
      occurrence() {
        const pos = this.position()
        return pos == null ? undefined : editor.state.doc.nodeAt(pos)?.attrs.occurrence
      },
      playAt(seconds) {
        session.select(current)
        selectLens('player')
        if (!media.src) { queued = seconds; return }
        media.currentTime = seconds
        void media.play().catch(err => {
          if (live && err.name !== 'AbortError') setError('Playback unavailable')
        })
      },
    }
    player.current = current
    const unregister = session.register(current)
    const ready = () => {
      if (queued != null && session.active === current) current.playAt(queued)
      queued = undefined
    }
    media.addEventListener('loadedmetadata', ready)
    return () => {
      live = false
      media.removeEventListener('loadedmetadata', ready)
      unregister()
      media.pause()
    }
  }, [editor, session, id, audio, selectLens])

  useEffect(() => {
    if (!blob) return
    const media = ref.current!
    let live = true
    const url = URL.createObjectURL(blob)
    media.src = url
    waveform(id, blob).then(values => { if (live) setPeaks(values) })
      .catch(() => { if (live) setSilent(true) })
    return () => {
      live = false
      media.removeAttribute('src')
      media.load()
      URL.revokeObjectURL(url)
    }
  }, [blob, id])

  useEffect(() => {
    if (!expanded && (!audio || !inline)) ref.current?.pause()
    if (!expanded) return
    function refresh() {
      const times: number[] = []
      editor.state.doc.descendants(n => {
        if (n.type.name === 'videoTimestamp' && (n.attrs.audioId || n.attrs.videoId) === id) times.push(n.attrs.seconds)
      })
      setMarkers(Array.from(new Set(times)).sort((a, b) => a - b))
    }
    refresh()
    editor.on('update', refresh)
    return () => { editor.off('update', refresh) }
  }, [editor, id, expanded, audio, inline])

  // Entity metadata stays outside the containing note's hashtag nodes.
  const key = 'media-tags:' + id
  const [tags, setTags] = useState<string>(node.attrs.mediaTags || '')
  useEffect(() => {
    function read() {
      setTags(localStorage.getItem(key) ?? node.attrs.mediaTags ?? '')
      setLabel(localStorage.getItem('media-label:' + id) || node.attrs.label || (audio ? 'Voice memo' : 'Video'))
    }
    read()
    window.addEventListener('storage', read)
    window.addEventListener('media-tags', read)
    return () => { window.removeEventListener('storage', read); window.removeEventListener('media-tags', read) }
  }, [key, node.attrs.mediaTags, node.attrs.label, id, audio])
  function editTags() {
    const value = window.prompt('Media hashtags', tags)
    if (value == null || !editor.isEditable) return
    const next = Array.from(new Set(value.split(/[\s,]+/).filter(Boolean).map(tag => '#' + tag.replace(/^#+/, '')))).join(' ')
    updateEntity('mediaTags', next)
  }
  function rename() {
    const next = window.prompt('Media title', label)?.trim()
    if (next && editor.isEditable) updateEntity('label', next)
  }
  function updateEntity(field: 'mediaTags' | 'label', next: string) {
    const tr = editor.state.tr
    tr.doc.descendants((n, pos) => {
      if (n.type === node.type && (n.attrs.audioId || n.attrs.videoId || n.attrs.id) === id) tr.setNodeAttribute(pos, field, next)
    })
    localStorage.setItem(field === 'label' ? 'media-label:' + id : key, next)
    window.dispatchEvent(new Event('media-tags'))
    editor.view.dispatch(tr)
  }

  const activate = () => { if (player.current) session.select(player.current) }
  const seek = (seconds: number) => player.current?.playAt(seconds)
  const events: React.MediaHTMLAttributes<HTMLMediaElement> = {
    title: label, preload: 'metadata',
    onPlay: () => { activate(); setPlaying(true); setError('') },
    onPause: () => setPlaying(false),
    onTimeUpdate: e => setTime(e.currentTarget.currentTime),
    onDurationChange: e => { if (Number.isFinite(e.currentTarget.duration)) setDuration(e.currentTarget.duration) },
    onVolumeChange: e => setVolume(e.currentTarget.muted ? 0 : e.currentTarget.volume),
    onRateChange: e => setSpeed(e.currentTarget.playbackRate),
    onError: e => { if (e.currentTarget.src) setError('Playback unavailable') },
  }
  const bars = inline ? Array.from({ length: 28 }, (_, i) => Math.max(0, ...peaks.slice(i * 10, i * 10 + 10))) : peaks
  const play = <button type="button" className="voice-note-play-btn" disabled={!blob}
    title={playing ? 'Pause playback' : 'Play recording'} aria-label={(playing ? 'Pause ' : 'Play ') + label}
    onMouseDown={e => e.preventDefault()} onClick={() => {
      const media = ref.current!
      if (playing) media.pause()
      else if (!audio && inline) seek(media.currentTime)
      else { activate(); void media.play().catch(() => setError('Playback unavailable')) }
    }}>{playing ? 'Ⅱ' : '▶'}</button>
  const wave = <span style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 1,
    width: inline ? 83 : '100%', height: inline ? 20 : 96, background: inline ? undefined : '#f5f8fb', borderRadius: 6 }}>
    {silent ? <span style={{ fontSize: 11 }}>No audio track</span> : bars.map((level, i) =>
      <span key={i} className={'voice-note-bar' + (i / bars.length < time / duration ? ' voice-note-bar-played' : '')}
        style={{ flex: 1, transition: 'none', minWidth: 0, height: Math.max(3, level * 96) + '%', background: i / bars.length < time / duration ? '#2563eb' : '#91a9bf' }} />)}
    {!inline && <>
      <span style={{ position: 'absolute', height: '100%', left: (duration ? time / duration * 100 : 0) + '%', borderLeft: '2px solid #2563eb' }} />
      <input type="range" aria-label="Seek" min={0} max={duration} step="any" value={time}
        style={{ position: 'absolute', inset: 0, margin: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }}
        onChange={e => { activate(); ref.current!.currentTime = e.target.valueAsNumber; setTime(e.target.valueAsNumber) }} />
      {duration > 0 && markers.map(t => <button key={t} type="button" title={'Seek to ' + clock(t)}
        style={{ position: 'absolute', top: -5, left: Math.min(100, t / duration * 100) + '%', color: '#ba5705', transform: 'translateX(-50%)' }}
        onClick={() => seek(t)}>▼</button>)}
    </>}
  </span>
  return <LensAnchor inline layout={lens.layout}>
    <span ref={host} data-video-id={audio ? undefined : id} data-audio-id={audio ? id : undefined}
      data-audio-lens={audio ? lens.tag : undefined} data-media-lens={lens.tag} data-id={node.attrs.id}
      data-note-paper={inline ? undefined : ''} data-media-tags={tags} title={label}
      className={[(inline ? 'note-mention' : ''), audio ? 'voice-note-node' : 'video-note-node', selected ? 'selected' : ''].join(' ')}
      style={{ ...(inline ? {} : raisedPaperStyle), position: 'relative', font: '13px/1.5 system-ui', color: '#334155',
        ...(inline ? { display: 'inline-flex', alignItems: 'center', gap: 5, verticalAlign: 'middle' }
          : { display: 'flex', flexDirection: 'column', gap: 12, whiteSpace: 'normal', background: 'white', padding: '16px 46px 16px 16px', margin: '16px 4px 24px' }) }}>
      {!inline && <strong>{lens.label} · {label}</strong>}
      {audio ? <audio ref={el => { ref.current = el }} {...events} /> :
        <video ref={el => { ref.current = el }} {...events} controls playsInline data-expanded={expanded}
          style={{ display: expanded ? 'block' : 'none', width: '100%', maxHeight: '55vh', background: '#111' }}
          onPointerDown={activate} onFocus={activate} />}
      {inline ? <>{play}{wave}<span>{clock(duration)}</span></> : expanded ? <>
        {wave}
        <span style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12, fontVariantNumeric: 'tabular-nums' }}>
          {play} {clock(time)} / {clock(duration)}
          <select aria-label="Playback speed" value={speed} onChange={e => { ref.current!.playbackRate = Number(e.target.value) }}>
            {[0.5, 0.75, 1, 1.25, 1.5, 2].map(rate => <option key={rate} value={rate}>{rate}×</option>)}
          </select>
          Volume <input aria-label="Volume" type="range" min={0} max={1} step={0.01} value={volume}
            onChange={e => { ref.current!.muted = false; ref.current!.volume = e.target.valueAsNumber }} />
        </span>
      </> : <MemoTranscript id={id} blob={blob} seek={seek} />}
      {tags && <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 4 }}>
        {tags.split(' ').map(tag => <span key={tag} style={{
          color: POPULAR_HASHTAGS.find(item => item.id === 'tag:' + tag.slice(1))?.color || getColorForHashtag(tag),
        }}>{tag}</span>)}
      </span>}
      {sync && <span role="status">{sync} {sync !== 'Uploading…' && <button type="button" onMouseDown={e => e.preventDefault()} onClick={retry}>Retry</button>}</span>}
      {error && <span role="status" title={error}>{!inline && error} <button type="button" aria-label={error + '. Retry'} onClick={() => { setBlob(undefined); retry() }}>{inline ? '↻' : 'Retry'}</button></span>}
      <Grip entityName={audio ? 'Audio' : 'Video'} lens={lens.tag} options={mediaLenses.options} selectLens={selectLens}
        actions={[{ label: 'Insert timestamp', onClick: () => { activate(); insertActiveTimestamp(editor) } },
          { label: 'Edit hashtags', onClick: editTags }, { label: 'Rename', onClick: rename }]} />
    </span>
  </LensAnchor>
}
