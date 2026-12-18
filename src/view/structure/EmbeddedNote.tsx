'use client'

import React, { createContext, useContext, type ComponentType } from 'react'
import { Plugin, type Transaction } from '@tiptap/pm/state'
import { Node } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'

// Only the owning application can resolve a reference. Shared previews and
// editors without a local owner must never open a viewer's private note.
export type EmbeddedNoteProps = {
  noteId: string
  lens: 'expanded' | 'flat' | 'tag' | 'aura'
  paper: string | null
  selectPaper: (paper: string | null) => void
  selectNote: () => void
  selectLens: (lens: EmbeddedNoteProps['lens']) => void
}
export const EmbeddedNoteRenderer = createContext<ComponentType<EmbeddedNoteProps> | null>(null)

// Keep the reference inside its sentence. The node view supplies the block
// layout, so switching lenses never moves text that another editor can edit.
export function switchNoteLens(tr: Transaction, pos: number, lens: EmbeddedNoteProps['lens']) {
  const node = tr.doc.nodeAt(pos)
  if (!node) return false
  const { paragraph, embeddedNote, noteMention } = tr.doc.type.schema.nodes
  if (node.type === noteMention) {
    tr.setNodeAttribute(pos, 'lens', lens === 'tag' ? null : lens)
    return true
  }
  // Existing block embeds migrate on first collapse. Respect the saved
  // paragraph ids from the original split-and-rejoin implementation.
  const { noteId } = node.attrs
  const at = tr.doc.resolve(pos)
  if (lens === 'tag' && node.type === embeddedNote) {
    const prev = at.nodeBefore
    const next = tr.doc.resolve(pos + node.nodeSize).nodeAfter
    const left = node.attrs.left && prev?.type === paragraph && prev.attrs.quantaId === node.attrs.left ? prev : null
    const right = node.attrs.right && next?.type === paragraph && next.attrs.quantaId === node.attrs.right ? next : null
    const content = [noteMention.create({ noteId, paper: node.attrs.paper })]
    if (left) content.unshift(...left.content.content)
    if (right) content.push(...right.content.content)
    tr.replaceWith(pos - (left?.nodeSize ?? 0), pos + node.nodeSize + (right?.nodeSize ?? 0),
      paragraph.create(left?.attrs ?? right?.attrs, content))
    return true
  }
  if (node.type === embeddedNote) {
    tr.setNodeAttribute(pos, 'lens', lens === 'expanded' ? null : lens)
    return true
  }
  return false
}

function NoteView({ node, editor, getPos }: NodeViewProps) {
  const Renderer = useContext(EmbeddedNoteRenderer)
  const { noteId } = node.attrs
  const lens = node.attrs.lens ?? (node.isInline ? 'tag' : 'expanded')
  const selectNote = () => {
    const pos = getPos()
    if (typeof pos === 'number') editor.chain().focus().setNodeSelection(pos).run()
  }
  const selectPaper = (paper: string | null) => {
    const pos = getPos()
    if (typeof pos === 'number') editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, 'paper', paper))
  }
  const selectLens = (next: EmbeddedNoteProps['lens']) => {
    const pos = getPos()
    if (next !== lens && typeof pos === 'number') {
      editor.commands.command(({ tr }) => switchNoteLens(tr, pos, next))
    }
  }
  return (
    <NodeViewWrapper as={node.isInline ? 'span' : 'div'} contentEditable={false} data-embedded-note="" style={{ display: lens === 'tag' ? 'inline' : 'block' }}>
      {Renderer && typeof noteId === 'string' && /^[a-zA-Z0-9_-]+$/.test(noteId)
        ? <Renderer key={noteId} noteId={noteId} lens={lens} paper={node.attrs.paper} selectPaper={selectPaper} selectLens={selectLens} selectNote={selectNote} />
        : <span>Embedded note unavailable</span>}
    </NodeViewWrapper>
  )
}

export const EmbeddedNote = Node.create({
  name: 'embeddedNote',
  // Tiptap arms the drag in NodeView.stopEvent. Leave native mousedown
  // intact after that, even when two quick grip clicks precede the drag
  // (ProseMirror's triple-click handler would select the paragraph).
  addProseMirrorPlugins() {
    return [new Plugin({ props: { handleDOMEvents: {
      mousedown: (_, event) => event.target instanceof Element &&
        !!event.target.closest('[data-embedded-note] [data-drag-handle]'),
    } } })]
  },
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes: () => ({ noteId: { default: null }, lens: { default: null }, paper: { default: null }, left: { default: null }, right: { default: null } }),
  renderHTML: () => ['div', { 'data-embedded-note': '' }, 'Embedded note'],
  addNodeView: () => ReactNodeViewRenderer(NoteView),
})

export const NoteMentionNode = EmbeddedNote.extend({
  name: 'noteMention',
  addProseMirrorPlugins: () => [],
  inline: true,
  group: 'inline',
  addAttributes: () => ({ noteId: { default: null }, lens: { default: null }, paper: { default: null } }),
  renderHTML: () => ['span', { 'data-note-mention': '' }, 'Embedded note'],
})
