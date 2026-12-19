'use client'

import React, { createContext, useContext, type ComponentType } from 'react'
import { Plugin } from '@tiptap/pm/state'
import { Node } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'

type SearchAttributes = { tag: 'project' | 'people' | 'inactive'; lens: 'expanded' | 'flat' }
export type SearchProps = SearchAttributes & { change: (attrs: Partial<SearchAttributes>) => void }
export const SearchRenderer = createContext<ComponentType<SearchProps> | null>(null)

// Older planners allowed arbitrary text, with or without the hash.
function searchAttributes(attrs: Record<string, unknown>): SearchAttributes {
  const tag = String(attrs.tag).trim().replace(/^#/, '').toLowerCase()
  return {
    tag: tag === 'people' || tag === 'inactive' ? tag : 'project',
    lens: attrs.lens === 'flat' ? 'flat' : 'expanded',
  }
}

function SearchView({ node, updateAttributes }: NodeViewProps) {
  const Search = useContext(SearchRenderer)
  const attrs = searchAttributes(node.attrs)
  return <NodeViewWrapper contentEditable={false} data-note-search="">
    {Search ? <Search {...attrs} change={updateAttributes} /> : 'Search #' + attrs.tag}
  </NodeViewWrapper>
}

export const NoteSearch = Node.create({
  name: 'noteSearch',
  group: 'block',
  atom: true,
  // Search is currently only seeded in the planner. Preserve that required
  // block during replace-all and deletion without restricting other edits.
  addProseMirrorPlugins() {
    const type = this.type
    return [new Plugin({ filterTransaction(tr, state) {
      return !tr.docChanged || !state.doc.content.content.some(node => node.type === type) ||
        tr.doc.content.content.some(node => node.type === type)
    } })]
  },
  addAttributes: () => ({ tag: { default: 'project' }, lens: { default: 'expanded' } }),
  renderHTML: ({ node }) => ['div', { 'data-note-search': searchAttributes(node.attrs).tag }, 'Search #' + searchAttributes(node.attrs).tag],
  addNodeView: () => ReactNodeViewRenderer(SearchView),
})
