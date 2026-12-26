import { migrateLegacyText } from './legacyText'
import type { Editor } from '@tiptap/core'
import type { Schema } from '@tiptap/pm/model'
import * as Y from 'yjs'

// y-prosemirror stores overlapping marks under `${markName}--${hash}` (yattr2markname in its sync-plugin).
const hashedMarkName = /(.*)(--[a-zA-Z0-9+/=]{8})$/

export type UnknownSchemaContent = { nodes: string[]; marks: string[] }

export const findUnknownSchemaContent = (fragment: Y.XmlFragment, schema: Schema): UnknownSchemaContent => {
  const nodes = new Set<string>()
  const marks = new Set<string>()
  const visit = (type: unknown) => {
    if (type instanceof Y.XmlText) {
      for (const segment of type.toDelta() as { attributes?: Record<string, unknown> }[]) {
        for (const key in segment.attributes ?? {}) {
          const name = hashedMarkName.exec(key)?.[1] ?? key
          if (!schema.marks[name]) marks.add(name)
        }
      }
    } else if (type instanceof Y.XmlElement) {
      if (!schema.nodes[type.nodeName]) nodes.add(type.nodeName)
      type.toArray().forEach(visit)
    }
  }
  fragment.toArray().forEach(visit)
  return { nodes: Array.from(nodes).sort(), marks: Array.from(marks).sort() }
}

export const unknownSchemaNames = (fragment: Y.XmlFragment, schema: Schema): string[] => {
  const { nodes, marks } = findUnknownSchemaContent(fragment, schema)
  if (nodes.length === 1 && nodes[0] === 'text3D' && !marks.length && schema.marks.textStyle) {
    migrateLegacyText(fragment)
    const remaining = findUnknownSchemaContent(fragment, schema)
    return [...remaining.nodes, ...remaining.marks]
  }
  return [...nodes, ...marks]
}

// y-prosemirror deletes from the Y.Doc any element or text it cannot build in the schema,
// so this runs in onBeforeCreate (before the view binds) and in beforeObserverCalls (before its observer).
export const guardEditorAgainstUnknownSchemaContent = (
  editor: Editor,
  fragment: Y.XmlFragment,
  onUnknown: (names: string[]) => void,
) => {
  const found = unknownSchemaNames(fragment, editor.schema)
  if (found.length) {
    editor.setOptions({ element: null })
    onUnknown(found)
    return
  }
  const doc = fragment.doc
  if (!doc) return
  const checkRemote = (transaction: Y.Transaction) => {
    if (transaction.local || editor.isDestroyed) return
    const late = unknownSchemaNames(fragment, editor.schema)
    if (!late.length) return
    editor.destroy()
    onUnknown(late)
  }
  doc.on('beforeObserverCalls', checkRemote)
  editor.on('destroy', () => doc.off('beforeObserverCalls', checkRemote))
}
