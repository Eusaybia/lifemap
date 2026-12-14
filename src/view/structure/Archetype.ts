import { Node, type Editor } from '@tiptap/core'
import Document from '@tiptap/extension-document'

// Kongwei, 2026-12-14: "We're essentially trying to define the schema for TipTap here and it's saying we have to have one node which is the archetype... It's an archetype of a person note, at the very top of a person note page. And then the rest is whatever. Plus there's the ability to have additional key value pairs outside of the archetype if necessary."
export const NoteDocument = Document.extend({ content: 'archetype? block+' })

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
  if (editor.state.doc.firstChild?.type.name === 'archetype') return
  editor.commands.insertContentAt(0, {
    type: 'archetype', content: [{ type: 'inlinePair', attrs: { key: 'archetype', value: '' } }],
  }, { updateSelection: false })
}
