'use client'

import React, { createContext, useContext, type ComponentType } from 'react'
import type { Transaction } from '@tiptap/pm/state'
import { Node } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'

// Only the owning application can resolve a reference. Shared previews and
// editors without a local owner must never open a viewer's private note.
export type EmbeddedNoteProps = {
  noteId: string
  lens: 'expanded' | 'tag'
  selectLens: (lens: 'expanded' | 'tag') => void
}
export const EmbeddedNoteRenderer = createContext<ComponentType<EmbeddedNoteProps> | null>(null)

// A ProseMirror node's inline/block classification is fixed by its schema.
// Keep the same target and only rejoin paragraphs split by this expansion.
export function switchNoteLens(tr: Transaction, pos: number, lens: EmbeddedNoteProps['lens']) {
  const node = tr.doc.nodeAt(pos)
  if (!node) return false
  const { paragraph, embeddedNote, noteMention } = tr.doc.type.schema.nodes
  const { noteId } = node.attrs
  const at = tr.doc.resolve(pos)
  if (lens === 'expanded' && node.type === noteMention && at.parent.type === paragraph) {
    const before = at.parent.content.cut(0, at.parentOffset)
    const after = at.parent.content.cut(at.parentOffset + node.nodeSize)
    const nodes = []
    if (before.size) nodes.push(at.parent.copy(before))
    const right = after.size ? paragraph.create({ ...at.parent.attrs, quantaId: before.size ? crypto.randomUUID() : at.parent.attrs.quantaId }, after) : null
    nodes.push(embeddedNote.create({ noteId, left: before.size ? at.parent.attrs.quantaId : null, right: right?.attrs.quantaId }))
    if (right) nodes.push(right)
    if (!at.node(-1).canReplaceWith(at.index(-1), at.index(-1) + 1, embeddedNote) && !before.size) return false
    tr.replaceWith(at.before(), at.after(), nodes)
    return true
  }
  if (lens === 'tag' && node.type === embeddedNote) {
    const prev = at.nodeBefore
    const next = tr.doc.resolve(pos + node.nodeSize).nodeAfter
    const left = node.attrs.left && prev?.type === paragraph && prev.attrs.quantaId === node.attrs.left ? prev : null
    const right = node.attrs.right && next?.type === paragraph && next.attrs.quantaId === node.attrs.right ? next : null
    const content = [noteMention.create({ noteId })]
    if (left) content.unshift(...left.content.content)
    if (right) content.push(...right.content.content)
    tr.replaceWith(pos - (left?.nodeSize ?? 0), pos + node.nodeSize + (right?.nodeSize ?? 0),
      paragraph.create(left?.attrs ?? right?.attrs, content))
    return true
  }
  if (lens === 'expanded' && node.type === embeddedNote && node.attrs.lens === 'tag') {
    tr.setNodeMarkup(pos, undefined, { ...node.attrs, lens: null })
    return true
  }
  return false
}

function NoteView({ node, editor, getPos }: NodeViewProps) {
  const Renderer = useContext(EmbeddedNoteRenderer)
  const { noteId } = node.attrs
  const lens = node.isInline || node.attrs.lens === 'tag' ? 'tag' : 'expanded'
  return (
    <NodeViewWrapper as={node.isInline ? 'span' : 'div'} contentEditable={false} data-embedded-note="">
      {Renderer && typeof noteId === 'string' && /^[a-zA-Z0-9_-]+$/.test(noteId)
        ? <Renderer key={noteId} noteId={noteId} lens={lens} selectLens={next => { const pos = getPos()
          if (next !== lens && typeof pos === 'number') editor.commands.command(({ tr }) => switchNoteLens(tr, pos, next)) }} />
        : <span>Embedded note unavailable</span>}
    </NodeViewWrapper>
  )
}

export const EmbeddedNote = Node.create({
  name: 'embeddedNote',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes: () => ({ noteId: { default: null }, lens: { default: null }, left: { default: null }, right: { default: null } }),
  renderHTML: () => ['div', { 'data-embedded-note': '' }, 'Embedded note'],
  addNodeView: () => ReactNodeViewRenderer(NoteView),
})

export const NoteMentionNode = EmbeddedNote.extend({
  name: 'noteMention',
  inline: true,
  group: 'inline',
  addAttributes: () => ({ noteId: { default: null } }),
  renderHTML: () => ['span', { 'data-note-mention': '' }, 'Embedded note'],
})
