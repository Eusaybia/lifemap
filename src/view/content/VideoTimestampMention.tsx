'use client'

import './MentionList.scss'
import React from 'react'
import { autoUpdate } from '@floating-ui/dom'
import { createPortal } from 'react-dom'
import { defineLenses, EntityGrip, LensAnchor } from '../structure/EntityLens'
import { playback } from './videoPlayback'
import { Node, mergeAttributes } from '@tiptap/core'
import { NodeViewProps, ReactNodeViewRenderer } from '@tiptap/react'

declare global {
  interface Window {
    webkit?: {
      messageHandlers?: {
        kairosVideoTimestamp?: {
          postMessage: (payload: { seconds: number; label: string }) => void
        }
      }
    }
  }
}

const readTimestampSeconds = (value: unknown): number => {
  const numberValue = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(numberValue) && numberValue >= 0 ? numberValue : 0
}

const formatTimestampLabel = (seconds: number): string => {
  const roundedSeconds = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(roundedSeconds / 3600)
  const minutes = Math.floor((roundedSeconds % 3600) / 60)
  const remainingSeconds = roundedSeconds % 60
  const paddedSeconds = String(remainingSeconds).padStart(2, '0')

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${paddedSeconds}`
  }

  return `${minutes}:${paddedSeconds}`
}

export const readVideoTimestampSeconds = readTimestampSeconds
export const formatVideoTimestampLabel = formatTimestampLabel

const postTimestampSeek = (seconds: number, label: string) => {
  try {
    window.webkit?.messageHandlers?.kairosVideoTimestamp?.postMessage({ seconds, label })
  } catch {
    // Native bridge is only present inside the iOS WKWebView.
  }
}

const lenses = defineLenses([
  { tag: 'tag', label: 'Tag', layout: 'inline' },
  { tag: 'link', label: 'Tag + Link', layout: 'inline' },
])

function Connector({ editor, videoId, occurrence, anchor }: {
  editor: NodeViewProps['editor']; videoId: string; occurrence?: string; anchor: React.RefObject<HTMLSpanElement | null>
}) {
  const line = React.useRef<SVGLineElement>(null)
  React.useEffect(() => {
    const session = playback(editor)
    let stop: (() => void) | undefined
    let previous = ''
    // Both ends can move independently during scroll, drag, resizing or lens transitions.
    function draw() {
      const a = anchor.current?.getBoundingClientRect()
      const b = playback(editor).find(videoId, occurrence)?.element.getBoundingClientRect()
      const path = line.current
      if (!path) return
      if (a?.width && b?.width) {
        const x = a.left + a.width / 2
        const y = a.top + a.height / 2
        const dx = b.left + b.width / 2 - x
        const dy = b.top + b.height / 2 - y
        const edge = (rect: DOMRect) => 0.5 / Math.max(Math.abs(dx) / rect.width, Math.abs(dy) / rect.height, 0.001)
        const start = edge(a)
        const end = 1 - edge(b)
        const coords = [x + dx * start, y + dy * start, x + dx * end, y + dy * end]
        if (previous !== coords.join()) {
          previous = coords.join()
          path.style.display = start < end ? '' : 'none'
          coords.forEach((v, i) => path.setAttribute(['x1', 'y1', 'x2', 'y2'][i], String(v)))
        }
      } else {
        previous = ''
        path.style.display = 'none'
      }
    }
    function observe() {
      stop?.()
      const target = session.find(videoId, occurrence)?.element
      if (anchor.current && target) stop = autoUpdate(anchor.current, target, draw)
      else draw()
    }
    observe()
    const unsubscribe = session.subscribe(observe)
    return () => { unsubscribe(); stop?.() }
  }, [editor, videoId, occurrence, anchor])
  return createPortal(<svg aria-hidden="true" data-timestamp-link={videoId}
    style={{ position: 'fixed', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 100 }}>
    <line ref={line} stroke="#4776b5" strokeWidth="1.6" strokeLinecap="round" />
  </svg>, editor.view.dom.ownerDocument.body)
}

const VideoTimestampNodeView = ({ node, selected, editor, getPos }: NodeViewProps) => {
  const seconds = readTimestampSeconds(node.attrs.seconds)
  const label = node.attrs.label || formatTimestampLabel(seconds)
  const { audioId, occurrence } = node.attrs
  const videoId = audioId || node.attrs.videoId
  const lens = lenses.resolve(node.attrs.lens, 'tag')
  const Grip = React.useContext(EntityGrip)
  const anchor = React.useRef<HTMLSpanElement>(null)
  const [missing, setMissing] = React.useState(false)
  function seek() {
    if (!videoId) return postTimestampSeek(seconds, label)
    const target = playback(editor).find(videoId, occurrence)
    setMissing(!target)
    if (!target) return
    target.playAt(seconds)
    requestAnimationFrame(() => target.element.scrollIntoView({ block: 'nearest' }))
  }
  return <LensAnchor inline layout="inline">
    <span ref={anchor} style={{ display: 'inline-flex', position: 'relative', alignItems: 'center' }}>
      <button type="button" className={'video-timestamp-mention' + (selected ? ' selected' : '')}
        data-type="video-timestamp" data-audio-id={audioId} data-video-id={node.attrs.videoId} data-video-timestamp-seconds={seconds}
        data-video-timestamp-label={label} title={'Seek to ' + label}
        onMouseDown={e => e.preventDefault()} onClick={seek}>
        <span className="duration-badge-emoji video-timestamp-icon" aria-hidden="true">▶</span>
        <span className="duration-badge-label">{label}</span>
      </button>
      {videoId && <Grip entityName="Timestamp" lens={lens.tag} options={lenses.options} selectLens={tag => {
        const pos = getPos()
        if (typeof pos === 'number') editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, 'lens', tag))
      }} />}
      {missing && <span role="status">Media missing from this note</span>}
      {videoId && lens.tag === 'link' && <Connector occurrence={occurrence} editor={editor} anchor={anchor} videoId={videoId} />}
    </span>
  </LensAnchor>
}

export const VideoTimestampNode = Node.create({
  name: 'videoTimestamp',
  group: 'inline',
  inline: true,
  selectable: true,
  atom: true,

  addAttributes() {
    return {
      occurrence: { default: null },
      audioId: { default: null, parseHTML: el => el.getAttribute('data-audio-id'),
        renderHTML: attrs => attrs.audioId ? { 'data-audio-id': attrs.audioId } : {} },
      videoId: { default: null, parseHTML: el => el.getAttribute('data-video-id'),
        renderHTML: attrs => attrs.videoId ? { 'data-video-id': attrs.videoId } : {} },
      lens: { default: 'tag' },
      seconds: {
        default: 0,
        parseHTML: element => readTimestampSeconds(element.getAttribute('data-video-timestamp-seconds')),
        renderHTML: attributes => ({
          'data-video-timestamp-seconds': readTimestampSeconds(attributes.seconds),
        }),
      },
      label: {
        default: null,
        parseHTML: element => element.getAttribute('data-video-timestamp-label'),
        renderHTML: attributes => ({
          'data-video-timestamp-label': attributes.label || formatTimestampLabel(readTimestampSeconds(attributes.seconds)),
        }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-type="video-timestamp"]' }]
  },

  renderHTML({ node, HTMLAttributes }) {
    const seconds = readTimestampSeconds(node.attrs.seconds)
    const label = node.attrs.label || formatTimestampLabel(seconds)

    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        class: 'duration-badge video-timestamp-mention',
        'data-type': 'video-timestamp',
        'data-id': `video-timestamp:${seconds}`,
        'data-video-timestamp-seconds': seconds,
        'data-video-timestamp-label': label,
        role: 'button',
        title: `Seek to ${label}`,
      }),
      ['span', { class: 'duration-badge-emoji video-timestamp-icon', 'aria-hidden': 'true' }, '▶'],
      ['span', { class: 'duration-badge-label' }, label],
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(VideoTimestampNodeView, {
      stopEvent: ({ event }) => event.target instanceof Element &&
        !!event.target.closest('button,[role="button"],select') && !event.type.startsWith('drag') && event.type !== 'drop',
    })
  },
})
