import { Node, type Editor } from '@tiptap/core'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { Plugin } from '@tiptap/pm/state'
import type { Node as DocNode } from '@tiptap/pm/model'
import Document from '@tiptap/extension-document'

// Kongwei, 2026-12-14: "We're essentially trying to define the schema for TipTap here and it's saying we have to have one node which is the archetype... It's an archetype of a person note, at the very top of a person note page. And then the rest is whatever. Plus there's the ability to have additional key value pairs outside of the archetype if necessary."
// Kongwei, 2026-12-14: "Personal note should always have a title, very top. And then after that, below the title, it should have an archetype. And then below that it's block plus."
export const NoteTitle = Node.create({
  name: 'title', content: 'text*', marks: '', isolating: true,
  parseHTML: () => [{ tag: 'div[data-note-title]' }],
  renderHTML: () => ['div', { 'data-note-title': '' }, 0],
})

function titledHeader(doc: DocNode) {
  const model = doc.firstChild?.type.name === 'model3D' ? doc.firstChild : null
  const index = model ? 1 : 0
  const title = doc.maybeChild(index)
  if (title?.type.name !== 'title') return
  const header = doc.maybeChild(index + 1)
  if (header?.type.name !== 'archetype') return
  const pair = header.content.content.find(node => String(node.attrs.key).trim().toLowerCase() === 'archetype')
  return { title, offset: model?.nodeSize ?? 0, kind: String(pair?.attrs.value).trim().toLowerCase() }
}

// Keep the model branch explicit. A leading model3D? makes createAndFill
// choose a title instead of a paragraph for blank documents.
// Retain the legacy alternatives. Only protect a header once authored,
// so opening an untitled Yjs document never requires a repair transaction.
export const NoteDocument = Document.extend({
  content: 'block+ | archetype block+ | title archetype block+ | model3D title archetype block+',
  addExtensions: () => [NoteTitle],
  addProseMirrorPlugins() {
    return [new Plugin({
      props: {
        decorations({ doc }) {
          const header = titledHeader(doc)
          if (header?.kind !== 'archetype') return null
          const { offset, title } = header
          return DecorationSet.create(doc, [Decoration.node(offset, offset + title.nodeSize, {
            class: 'definition-title', role: 'heading', 'aria-level': '1',
          })])
        },
      },
      filterTransaction(tr, state) {
        if (!tr.docChanged) return true
        const next = titledHeader(tr.doc)
        if (next && /[\r\n]/.test(next.title.textContent)) return false
        if (next?.offset && next.kind !== 'archetype') return false
        const kind = titledHeader(state.doc)?.kind
        return (kind !== 'person' && kind !== 'archetype') || next?.kind === kind
      },
    })]
  },
})

// Deliberately outside the block group so this cannot appear inside a list,
// in the middle of the body, or as a second header.
export const Archetype = Node.create({
  name: 'archetype',
  content: 'inlinePair+',
  isolating: true,
  parseHTML: () => [{ tag: 'div[data-archetype]' }],
  renderHTML: () => ['div', { 'data-archetype': '' }, 0],
  addNodeView() {
    return ({ editor, getPos }) => {
      const dom = document.createElement('div')
      dom.dataset.archetype = ''
      Object.assign(dom.style, {
        display: 'flex', alignItems: 'center', gap: '8px', width: 'fit-content', maxWidth: '100%',
        padding: '10px', borderRadius: '8px', border: '1px solid #aaa', marginBottom: '20px',
      })
      const contentDOM = dom.appendChild(document.createElement('div'))
      Object.assign(contentDOM.style, { display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' })
      const add = dom.appendChild(document.createElement('button'))
      add.type = 'button'
      add.contentEditable = 'false'
      add.title = 'Add pair'
      add.setAttribute('aria-label', add.title)
      add.textContent = '+'
      add.style.cssText = 'padding:0 4px;color:#777;cursor:pointer'
      add.onmousedown = event => event.preventDefault()
      add.onclick = () => {
        const pos = getPos()
        if (!editor.isEditable || pos === undefined) return
        const header = editor.state.doc.nodeAt(pos)
        if (header) editor.commands.insertContentAt(pos + header.nodeSize - 1, { type: 'inlinePair' })
      }
      return { dom, contentDOM, stopEvent: event => event.target === add }
    }
  },
})

export function insertArchetype(editor: Editor) {
  if (titledHeader(editor.state.doc) || ['title', 'archetype'].includes(editor.state.doc.firstChild?.type.name ?? '')) return
  editor.commands.insertContentAt(0, {
    type: 'archetype', content: [{ type: 'inlinePair', attrs: { key: 'archetype', value: '' } }],
  }, { updateSelection: false })
}
