import { Extension } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { detectPeople, type KnownPerson } from './detectPeople'
import { personAttributes } from './personAttributes'

declare global {
  interface Window { __LIFEMAP_PEOPLE__?: KnownPerson[] }
}

export const PersonScanExtension = Extension.create({
  name: 'typingPersonScan',
  addProseMirrorPlugins() {
    let timer: ReturnType<typeof setTimeout> | undefined
    let pending: { start: number; end: number } | undefined
    return [new Plugin({
      view: () => ({ destroy: () => clearTimeout(timer) }),
      props: {
        handleDOMEvents: {
          // A document update can also be hydration, undo or remote editing.
          // Only a real text insertion in this editor should begin a scan.
          input(view, event) {
            clearTimeout(timer)
            const previous = pending
            pending = undefined
            const win = view.dom.ownerDocument.defaultView
            if (!(event instanceof InputEvent) || !win?.__LIFEMAP_PEOPLE__?.length || event.inputType !== 'insertText' || !event.data || event.isComposing) return false
            const typed = event.data
            // Wait for ProseMirror to incorporate the native DOM edit.
            queueMicrotask(() => {
              if (view.isDestroyed) return
              const { doc, selection } = view.state
              const { $from } = selection
              if (!selection.empty || !['paragraph', 'heading'].includes($from.parent.type.name)) return
              const block = $from.parent
              const text = block.textBetween(0, block.content.size, '', '\uFFFC')
              const end = $from.parentOffset
              if (!text.slice(0, end).endsWith(typed)) return
              const start = $from.start()
              const inserted = $from.pos - typed.length
              const from = previous?.end === inserted && previous.start >= start ? previous.start : inserted
              pending = { start: from, end: $from.pos }
              clearTimeout(timer)
              timer = setTimeout(() => {
                pending = undefined
                if (view.isDestroyed || view.composing || !view.editable || !view.hasFocus() ||
                    view.state.doc !== doc || !view.state.selection.eq(selection)) return
                const earlier = new Set<string>()
                doc.nodesBetween(0, $from.pos, node => {
                  if (node.type.name === 'person') earlier.add(node.attrs['data-name'])
                })
                const tr = view.state.tr
                for (const hit of detectPeople(text, win.__LIFEMAP_PEOPLE__ ?? [], earlier).reverse()) {
                  // Include names earlier in the same burst of typing, but
                  // leave unrelated words in the paragraph untouched.
                  if (hit.to > end || start + hit.to <= from) continue
                  const link = view.state.schema.marks.link
                  if (link && block.rangeHasMark(hit.from, hit.to, link)) continue
                  if (/(?:^|\s)%[^%\n\uFFFC]*$/.test(text.slice(0, hit.from))) continue
                  const attrs = personAttributes(hit.name, text.slice(hit.from, hit.to))
                  tr.replaceWith(start + hit.from, start + hit.to, view.state.schema.nodes.person.create(attrs))
                }
                if (tr.docChanged) view.dispatch(tr)
              }, 300)
            })
            return false
          },
        },
      },
    })]
  },
})
