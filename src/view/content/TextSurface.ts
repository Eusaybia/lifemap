import { Extension } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { loadTextPainter, textMaterials } from './textMaterials'

export const textLenses = [
  {
    name: 'material', label: 'Material', property: '--material',
    options: textMaterials,
  },
  {
    name: 'embossHeight', label: 'Thickness', property: '--thickness',
    options: [['0mm', 'Flat 0 mm'], ['2mm', '2 mm'], ['5mm', '5 mm']],
  },
] as const

export const TextSurface = Extension.create({
  name: 'textSurface',
  addProseMirrorPlugins() {
    return [new Plugin({
      view(view) {
        let painter: { update(): void; destroy(): void } | undefined
        let loading = false
        let disposed = false
        function update() {
          if (painter) return painter.update()
          if (loading || !loadTextPainter || !view.dom.querySelector('[data-text-material="glass"]')) return
          loading = true
          loadTextPainter().then(create => {
            if (!disposed) painter = create(view.dom)
          }).catch(error => console.warn('Using CSS text materials', error))
        }
        update()
        return {
          update(next, previous) { if (next.state.doc !== previous.doc) update() },
          destroy() { disposed = true; painter?.destroy() },
        }
      },
    })]
  },
  addGlobalAttributes() {
    return [{
      types: ['textStyle'],
      attributes: Object.fromEntries(textLenses.map(({ name, property, options }) => {
        const valid = (value: unknown) => options.some(([key]) => key === value)
        return [name, {
          default: null,
          parseHTML(element: HTMLElement) {
            const value = element.style.getPropertyValue(property).trim() ||
              (name === 'embossHeight' ? element.style.getPropertyValue('--emboss-height').trim() : '')
            return valid(value) ? value : null
          },
          renderHTML(attrs: Record<string, string>) {
            const value = attrs[name]
            return valid(value) ? { style: `${property}: ${value}`, [name === 'embossHeight' ? 'data-text-emboss-height' : 'data-text-material']: value } : {}
          },
        }]
      })),
    }]
  },
})
