import React from 'react'
import type { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'

export interface Player {
  id: string
  element: HTMLElement
  media: HTMLMediaElement
  position: () => number | undefined
  occurrence: () => string | undefined
  audio: boolean
  playAt: (seconds: number) => void
}

// Selection and playback belong to this editor instance, never the shared document.
class Playback {
  players = new Set<Player>()
  active?: Player
  listeners = new Set<() => void>()
  subscribe = (notify: () => void) => {
    this.listeners.add(notify)
    return () => { this.listeners.delete(notify) }
  }
  snapshot = () => this.active
  select(player?: Player) {
    if (this.active === player) return
    this.active?.media.pause()
    this.active = player
    this.listeners.forEach(notify => notify())
  }
  register(player: Player) {
    this.players.add(player)
    this.listeners.forEach(notify => notify())
    return () => {
      if (this.active === player) this.select()
      this.players.delete(player)
      this.listeners.forEach(notify => notify())
    }
  }
  find(id: string, occurrence?: string) {
    if (occurrence) {
      const match = Array.from(this.players).find(p => p.id === id && p.occurrence() === occurrence)
      if (match) return match
    }
    return this.active?.id === id ? this.active : Array.from(this.players).find(p => p.id === id)
  }
}

const sessions = new WeakMap<Editor, Playback>()
export function playback(editor: Editor) {
  let session = sessions.get(editor)
  if (!session) sessions.set(editor, session = new Playback())
  return session
}

export function insertActiveTimestamp(editor: Editor) {
  const player = playback(editor).active
  if (!player || !editor.isEditable || editor.isDestroyed) return false
  const { selection, schema, tr } = editor.state
  const pos = selection.to
  if (!selection.$to.parent.inlineContent) return false
  const at = player.position()
  if (at == null || !schema.nodes.videoTimestamp) return false
  const occurrence = player.occurrence() || crypto.randomUUID()
  if (!player.occurrence()) tr.setNodeAttribute(at, 'occurrence', occurrence)
  const stamp = schema.nodes.videoTimestamp.create({
    [player.audio ? 'audioId' : 'videoId']: player.id, seconds: player.media.currentTime, occurrence,
  })
  tr.insert(pos, stamp)
  tr.setSelection(TextSelection.create(tr.doc, pos + stamp.nodeSize))
  editor.view.dispatch(tr.scrollIntoView())
  editor.view.focus()
  return true
}

export function TimestampAction({ editor }: { editor: Editor }) {
  const session = playback(editor)
  const player = React.useSyncExternalStore(session.subscribe, session.snapshot, () => undefined)
  if (!player) return null
  return <button type="button" title={player.media.title} onMouseDown={e => e.preventDefault()}
    onClick={() => insertActiveTimestamp(editor)}>Insert timestamp</button>
}
