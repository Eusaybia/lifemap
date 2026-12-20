'use client'

import React, { createContext, useContext, type ComponentType } from 'react'
import { Plugin, type Transaction } from '@tiptap/pm/state'
import { Node } from '@tiptap/core'
import { ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'

import { defineLenses, LensAnchor } from './EntityLens'

export const noteLenses = defineLenses([
  { tag: 'aura', label: 'Aura view', layout: 'block' },
  { tag: 'expanded', label: '2.5D Note', layout: 'block', raised: true },
  { tag: 'flat', label: '2D Flat note', layout: 'block' },
  { tag: 'tag', label: '1D Mention', layout: 'inline' },
])

// Only the owning application can resolve a reference. Shared previews and
// editors without a local owner must never open a viewer's private note.
export type EmbeddedNoteProps = {
  noteId: string
  lens: typeof noteLenses.options[number]['tag']
  paper: string | null
  selectPaper: (paper: string | null) => void
  selectNote: () => void
  removeReference?: () => void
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

function NoteView({ node, editor, getPos, deleteNode }: NodeViewProps) {
  const Renderer = useContext(EmbeddedNoteRenderer)
  const { noteId } = node.attrs
  const { tag: lens, layout } = noteLenses.resolve(node.attrs.lens, node.isInline ? 'tag' : 'expanded')
  const selectNote = () => {
    const pos = getPos()
    if (typeof pos !== 'number') return
    editor.commands.setNodeSelection(pos)
    // Copy can arrive before Tiptap's deferred focus, especially across frames.
    editor.view.focus()
  }
  const removeReference = () => {
    if (!editor.isEditable || editor.isDestroyed) return
    // The node view owns this occurrence. The current selection can be in
    // another paragraph or even inside the referenced note's iframe.
    deleteNode()
    editor.view.focus()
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
    <LensAnchor inline={node.isInline} layout={layout} data-embedded-note="">
      {Renderer && typeof noteId === 'string' && /^[a-zA-Z0-9_-]+$/.test(noteId)
        ? <Renderer key={noteId} noteId={noteId} lens={lens} paper={node.attrs.paper} selectPaper={selectPaper} selectLens={selectLens} selectNote={selectNote}
            removeReference={editor.isEditable ? removeReference : undefined} />
        : <span>Embedded note unavailable</span>}
    </LensAnchor>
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
  // Copy the reference only. Pasting never imports another editor's note body.
  parseHTML: () => [{
    tag: 'span[data-note-mention]',
    getAttrs: element => {
      const noteId = element.getAttribute('data-note-mention')
      return noteId && /^[a-zA-Z0-9_-]+$/.test(noteId)
        ? { noteId, paper: element.getAttribute('data-note-paper') } : false
    },
  }],
  renderHTML: ({ node }) => ['span', {
    'data-note-mention': node.attrs.noteId,
    'data-note-paper': node.attrs.paper,
  }, 'Embedded note'],
})
