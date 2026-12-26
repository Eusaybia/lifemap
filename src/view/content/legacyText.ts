import type { JSONContent } from '@tiptap/core'
import * as Y from 'yjs'

// Old size was in board units (128 px/unit, 72% cap height).
function formatting({ size, depth, color, align, leading, ...rest }: Record<string, unknown>, welcome: boolean) {
  return {
    type: welcome ? 'heading' : 'paragraph',
    attrs: { ...rest, textAlign: align ?? 'center', ...(welcome && { level: 1 }) },
    style: {
      fontSize: Math.round(Math.max(.12, Math.min(.8, Number(size) || .25)) * 128 / .72) + 'px',
      color: typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? color : '#2e2a24',
      embossHeight: Number(depth) <= .08 ? '2mm' : '5mm',
    },
  }
}

function mergeStyle(style: Record<string, unknown>, existing?: Record<string, unknown>) {
  return { ...style, ...Object.fromEntries(Object.entries(existing ?? {}).filter(([, v]) => v != null)) }
}

export function migrateLegacyJSON(node: JSONContent): JSONContent {
  if (node.type !== 'text3D') {
    return node.content ? { ...node, content: node.content.map(migrateLegacyJSON) } : node
  }
  const { type, attrs, style } = formatting(node.attrs ?? {}, false)
  return { type, attrs, content: node.content?.map(child => {
    if (!child.text) return child
    const marks = child.marks ?? []
    const existing = marks.find(mark => mark.type === 'textStyle')
    return { ...child, marks: [...marks.filter(mark => mark !== existing),
      { type: 'textStyle', attrs: mergeStyle(style, existing?.attrs) }] }
  }) }
}

// Replace only retired blocks before y-prosemirror binds. Cloning the inline
// delta keeps marks and hard breaks without rebuilding unrelated shared nodes.
export function migrateLegacyText(root: Y.XmlFragment) {
  const visit = (parent: Y.XmlFragment) => {
    parent.toArray().forEach((block, index) => {
      if (!(block instanceof Y.XmlElement)) return
      if (block.nodeName !== 'text3D') return visit(block)
      const children = block.toArray()
      if (!children.every(child => child instanceof Y.XmlText || child instanceof Y.XmlElement)) return
      const welcome = parent === root && (children.map(child => child.toString()).join('') === 'Welcome to Kairos Lifemap'
        || (root.doc?.getMap('lifemap-meta').get('welcome3D') && index <= 1))
      const { type, attrs, style } = formatting(block.getAttributes(), !!welcome)
      const replacement = new Y.XmlElement<Record<string, any>>(type)
      for (const [key, value] of Object.entries(attrs)) replacement.setAttribute(key, value)
      replacement.push(children.map(child => {
        if (!(child instanceof Y.XmlText)) return child.clone()
        const text = new Y.XmlText()
        text.applyDelta(child.toDelta().map((run: { attributes?: Record<string, any> }) => ({
          ...run, attributes: { ...run.attributes, textStyle: mergeStyle(style, run.attributes?.textStyle) },
        })))
        return text
      }))
      parent.delete(index, 1)
      parent.insert(index, [replacement])
    })
  }
  root.doc?.transact(() => visit(root), 'legacy-text')
}

export function migrateLegacyHTML(html: string) {
  if (!html.includes('text-3d') || typeof document === 'undefined') return html
  const template = document.createElement('template')
  template.innerHTML = html
  for (const block of Array.from(template.content.querySelectorAll<HTMLElement>('div[data-type="text-3d"]'))) {
    const { 'text-3dSize': size, 'text-3dDepth': depth, 'text-3dColor': color, 'text-3dAlign': align } = block.dataset
    const { style } = formatting({ size, depth, color }, false)
    const p = document.createElement('p')
    p.style.textAlign = align ?? 'center'
    const span = document.createElement('span')
    span.style.color = style.color
    span.style.fontSize = style.fontSize
    span.style.setProperty('--thickness', style.embossHeight)
    span.append(...Array.from(block.childNodes))
    p.append(span)
    block.replaceWith(p)
  }
  return template.innerHTML
}
