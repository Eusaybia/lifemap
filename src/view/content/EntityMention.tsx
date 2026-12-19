'use client'

import { Extension } from '@tiptap/core'
import { PluginKey } from '@tiptap/pm/state'
import { ReactRenderer } from '@tiptap/react'
import Suggestion, { exitSuggestion, type SuggestionProps } from '@tiptap/suggestion'
import React, { createContext, forwardRef, useContext, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import tippy, { type Instance } from 'tippy.js'
import { fetchTimePoints, timePointAttrs } from './TimePointMention'
import { locationAttrs, POPULAR_LOCATIONS } from './LocationMention'
import { fetchHashtags, toHashtagInsertAttrs } from './HashtagMention'

export type Entity = {
  kind: 'Note' | 'Project' | 'Person' | 'Place' | 'Time' | 'Tag'
  title: string
  inactive?: boolean
  type: 'noteMention' | 'person' | 'location' | 'timepoint' | 'hashtag'
  attrs: Record<string, unknown>
}

// Only the host can decide which private notes this editor is allowed to resolve.
export const EntitySource = createContext<((signal: AbortSignal) => Promise<Entity[]>) | null>(null)
const key = new PluginKey('entity-mention')
type Controls = { press: (key: string) => boolean }

function matches(local: Entity[], query: string) {
  const q = query.trim().toLowerCase()
  const rows: Entity[] = [...local]
  for (const place of POPULAR_LOCATIONS) {
    rows.push({ kind: 'Place', title: place.name, type: 'location', attrs: locationAttrs(place) })
  }
  for (const tag of fetchHashtags(q)) {
    if (!tag.id.startsWith('tag:new-')) rows.push({ kind: 'Tag', title: '#' + tag.label, type: 'hashtag', attrs: toHashtagInsertAttrs(tag) })
  }
  // Opening the general picker must never request geolocation for solar times.
  const times = fetchTimePoints(q || 'today', false).filter(time => time.id !== 'timepoint:today-template').slice(0, 5)
  for (const time of times) {
    rows.push({ kind: 'Time', title: time.label, type: 'timepoint', attrs: timePointAttrs(time) })
  }
  const unique = new Map<string, Entity>()
  for (const row of rows) {
    if (row.kind !== 'Time' && !row.title.toLowerCase().includes(q)) continue
    const id = row.type + '/' + (row.attrs.noteId ?? row.attrs.id ?? row.title)
    if (!unique.has(id)) unique.set(id, row)
  }
  const score = (row: Entity) => {
    if (!q) return ['Note', 'Project', 'Person', 'Place', 'Time', 'Tag'].indexOf(row.kind)
    const title = row.title.toLowerCase()
    return title === q ? 0 : title.startsWith(q) ? 1 : 2
  }
  const results = Array.from(unique.values()).sort((a, b) => score(a) - score(b) || a.title.localeCompare(b.title))
  // Give each type a visible first result even when one category has many hits.
  const first = new Map<string, Entity>()
  for (const row of results) if (!first.has(row.kind)) first.set(row.kind, row)
  return [...Array.from(first.values()), ...results.filter(row => first.get(row.kind) !== row)]
}

const EntityList = forwardRef<Controls, SuggestionProps<Entity, Entity>>(({ query, command }, ref) => {
  const load = useContext(EntitySource)
  const [local, setLocal] = useState<Entity[]>([])
  const [pending, setPending] = useState(!!load)
  const [index, setIndex] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!load) return
    const controller = new AbortController()
    load(controller.signal).then(rows => {
      if (!controller.signal.aborted) setLocal(rows)
    }).catch(() => setLocal([])).finally(() => setPending(false))
    return () => controller.abort()
  }, [load])
  const rows = useMemo(() => matches(local, query), [local, query])
  useEffect(() => setIndex(0), [rows])
  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [index, rows])
  useImperativeHandle(ref, () => ({
    press(key) {
      if (!rows.length) return false
      if (key === 'Enter' && rows[index]) command(rows[index])
      else if (key === 'ArrowDown' || key === 'ArrowUp') setIndex((index + (key === 'ArrowUp' ? -1 : 1) + rows.length) % rows.length)
      else return false
      return true
    },
  }))
  return <div ref={list} className="items entity-list" role="listbox" aria-label="Link an entity">
    {rows.map((row, i) => <button type="button" role="option" aria-selected={index === i} data-note-inactive={row.inactive || undefined}
      key={row.type + '/' + (row.attrs.noteId ?? row.attrs.id ?? row.title)}
      onMouseDown={event => event.preventDefault()} onClick={() => command(row)}>
      <span>{row.title}</span><small>{row.kind}</small>
    </button>)}
    {pending ? <small>Searching notes…</small> : !rows.length && <small>No matches</small>}
  </div>
})
EntityList.displayName = 'EntityList'

export const EntityMention = Extension.create({
  name: 'entityMention',
  addProseMirrorPlugins() {
    return [Suggestion<Entity, Entity>({
      editor: this.editor, pluginKey: key, char: '@', allowSpaces: true,
      command: ({ editor, range, props }) => {
        editor.chain().focus().insertContentAt(range, [
          { type: props.type, attrs: props.attrs }, { type: 'text', text: ' ' },
        ]).run()
      },
      render: () => {
        let component: ReactRenderer<Controls> | undefined
        let popup: Instance | undefined
        return {
          onStart(props) {
            component = new ReactRenderer(EntityList, { editor: props.editor, props })
            popup = tippy(document.body, {
              getReferenceClientRect: props.clientRect as () => DOMRect, content: component.element,
              appendTo: () => document.body, showOnCreate: true, interactive: true,
              trigger: 'manual', placement: 'bottom-start', zIndex: 10020,
            })
          },
          onUpdate(props) {
            component?.updateProps(props)
            popup?.setProps({ getReferenceClientRect: props.clientRect as () => DOMRect })
          },
          onKeyDown({ event, view }) {
            if (event.key === 'Escape') {
              exitSuggestion(view, key)
              return true
            }
            return component?.ref?.press(event.key) ?? false
          },
          onExit() {
            popup?.destroy()
            component?.destroy()
          },
        }
      },
    })]
  },
})
