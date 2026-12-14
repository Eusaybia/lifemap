import React from 'react'
import { Node } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { Tag } from '../content/Tag'

// Kongwei, 2026-12-14: "the previous design for key value pair is perfect for this."
// Keep the retired block's name out of the schema so its guard still works.
function PairView({ node, updateAttributes, editor, deleteNode }: NodeViewProps) {
  const field = (key: 'key' | 'value') => (
    <input aria-label={key === 'key' ? 'Property name' : 'Property value'}
      readOnly={!editor.isEditable} value={node.attrs[key]} placeholder={key}
      onChange={event => updateAttributes({ [key]: event.target.value })}
      onKeyDown={event => {
        if (event.key === 'Backspace' && !node.attrs.key && !node.attrs.value && editor.isEditable) {
          event.preventDefault()
          deleteNode()
        }
      }}
      style={{ fieldSizing: 'content', minWidth: '2ch', maxWidth: 'min(40ch, 28vw)', padding: 0,
        border: 0, background: 'transparent', color: 'inherit', font: 'inherit' } as React.CSSProperties} />
  )
  return <NodeViewWrapper as="span" data-inline-pair="" contentEditable={false} style={{ display: 'inline-flex', fontFamily: 'ui-sans-serif, system-ui, sans-serif', fontSize: 14, lineHeight: 1.4, borderRadius: 5, verticalAlign: 'middle' }}>
    <Tag>{field('key')}:<span style={{ fontSize: 13, fontWeight: 500 }}><Tag>{field('value')}</Tag></span></Tag>
  </NodeViewWrapper>
}

export const InlinePair = Node.create({
  name: 'inlinePair', inline: true, group: 'inline', atom: true,
  addAttributes: () => ({ key: { default: '' }, value: { default: '' } }),
  parseHTML: () => [{ tag: 'span[data-inline-pair]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', { ...HTMLAttributes, 'data-inline-pair': '' },
    HTMLAttributes.key + ': ' + HTMLAttributes.value],
  addNodeView: () => ReactNodeViewRenderer(PairView),
})
