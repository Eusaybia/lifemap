import { Node, type Editor } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import type { Node as DocNode } from '@tiptap/pm/model'
import Document from '@tiptap/extension-document'

// Kongwei, 2026-12-14: "We're essentially trying to define the schema for TipTap here and it's saying we have to have one node which is the archetype... It's an archetype of a person note, at the very top of a person note page. And then the rest is whatever. Plus there's the ability to have additional key value pairs outside of the archetype if necessary."
// Kongwei, 2026-12-14: "Personal note should always have a title, very top. And then after that, below the title, it should have an archetype. And then below that it's block plus."
export const NoteTitle = Node.create({
  name: 'title', content: 'text*', marks: '', isolating: true,
  parseHTML: () => [{ tag: 'div[data-note-title]' }],
  renderHTML: () => ['div', { 'data-note-title': '', style:
    'position:sticky;top:0;z-index:1;background:white;white-space:nowrap;overflow-x:auto;font:400 16px/24px ui-sans-serif,system-ui,sans-serif;margin-bottom:20px' }, 0],
})

function titledPerson(doc: DocNode) {
  if (doc.firstChild?.type.name !== 'title') return false
  const header = doc.maybeChild(1)
  if (header?.type.name !== 'archetype') return false
  const kind = header.content.content.find(pair => String(pair.attrs.key).trim().toLowerCase() === 'archetype')
  return String(kind?.attrs.value).trim().toLowerCase() === 'person'
}

// Keep the original shapes valid. Protect a titled person on edit instead
// of filling in required nodes during load of a legacy document.
export const NoteDocument = Document.extend({
  content: 'block+ | archetype block+ | title archetype block+',
  addExtensions: () => [NoteTitle],
  addProseMirrorPlugins() {
    return [new Plugin({
      filterTransaction(tr, state) {
        if (!tr.docChanged) return true
        const title = tr.doc.firstChild
        if (title?.type.name === 'title' && /[\r\n]/.test(title.textContent)) return false
        return !titledPerson(state.doc) || titledPerson(tr.doc)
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
  if (['title', 'archetype'].includes(editor.state.doc.firstChild?.type.name ?? '')) return
  editor.commands.insertContentAt(0, {
    type: 'archetype', content: [{ type: 'inlinePair', attrs: { key: 'archetype', value: '' } }],
  }, { updateSelection: false })
}
