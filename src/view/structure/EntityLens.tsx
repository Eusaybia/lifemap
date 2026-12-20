'use client'

import { NodeViewWrapper } from '@tiptap/react'
import React, { createContext } from 'react'

export type LensDefinition = { tag: string; label: string; layout: 'inline' | 'block'; raised?: boolean }

export function defineLenses<const T extends readonly LensDefinition[]>(options: T) {
  return {
    options,
    resolve: (value: unknown, fallback: T[number]['tag']): T[number] =>
      options.find(item => item.tag === value) ?? options.find(item => item.tag === fallback)!,
  }
}

export type EntityGripProps = {
  actions?: readonly { label: string; onClick: () => void }[]
  entityName: string
  lens: string
  options: readonly LensDefinition[]
  selectLens: (tag: string) => void
}

// The host supplies its grip skin. Standalone editor consumers retain a native selector.
export const EntityGrip = createContext<React.ComponentType<EntityGripProps>>(
  ({ entityName, lens, options, selectLens, actions }) => <>
    <select aria-label={entityName + ' lenses'} value={lens} onChange={e => selectLens(e.target.value)}>
      {options.map(item => <option key={item.tag} value={item.tag}>{item.label}</option>)}
    </select>
    {actions?.map(action => <button type="button" key={action.label} onMouseDown={e => e.preventDefault()} onClick={action.onClick}>{action.label}</button>)}
  </>
)

// Pane sizing belongs to the Tiptap wrapper. Paint the chip or paper inside it.
export function LensAnchor({ layout, inline, children, ...attrs }: React.PropsWithChildren<{
  layout: LensDefinition['layout']
  inline: boolean
}>) {
  return <NodeViewWrapper as={inline ? 'span' : 'div'} contentEditable={false} style={{ display: layout }} {...attrs}>
    {children}
  </NodeViewWrapper>
}
