import { describe, expect, it, vi } from 'vitest'
import { Editor, getSchema } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import Collaboration from '@tiptap/extension-collaboration'
import * as Y from 'yjs'
import { findUnknownSchemaContent, guardEditorAgainstUnknownSchemaContent } from './unknownSchemaContent'

const extensions = [StarterKit.configure({ undoRedo: false })]
const schema = getSchema(extensions)

const paragraph = (text: string, attributes?: Record<string, unknown>) => {
  const element = new Y.XmlElement('paragraph')
  const yText = new Y.XmlText()
  yText.insert(0, text, attributes)
  element.insert(0, [yText])
  return element
}

const docWith = (build: () => Y.XmlElement[]) => {
  const doc = new Y.Doc()
  doc.getXmlFragment('default').insert(0, build())
  return doc
}

const groupDoc = () => docWith(() => {
  const group = new Y.XmlElement('group')
  group.insert(0, [paragraph('kept inside a group')])
  return [paragraph('before'), group]
})

const fragmentNodeNames = (doc: Y.Doc) => doc.getXmlFragment('default').toArray().map((type) => (type as Y.XmlElement).nodeName)

describe('findUnknownSchemaContent', () => {
  it('reports an unknown node at the top level', () => {
    expect(findUnknownSchemaContent(groupDoc().getXmlFragment('default'), schema)).toEqual({ nodes: ['group'], marks: [] })
  })

  it('reports an unknown node nested inside a known node', () => {
    const doc = docWith(() => {
      const quote = new Y.XmlElement('blockquote')
      const calendar = new Y.XmlElement('calendar')
      calendar.insert(0, [paragraph('inner')])
      quote.insert(0, [calendar])
      return [quote]
    })
    expect(findUnknownSchemaContent(doc.getXmlFragment('default'), schema)).toEqual({ nodes: ['calendar'], marks: [] })
  })

  it('reports an unknown mark on text, including y-prosemirror hashed overlapping mark keys', () => {
    const doc = docWith(() => [
      paragraph('aura', { auraHighlight: { color: 'red' } }),
      paragraph('overlap', { 'comment--abcdEFGH': {}, 'bold--1234abcd': {} }),
    ])
    expect(findUnknownSchemaContent(doc.getXmlFragment('default'), schema)).toEqual({ nodes: [], marks: ['auraHighlight', 'comment'] })
  })

  it('returns nothing for a fully known document', () => {
    const doc = docWith(() => {
      const quote = new Y.XmlElement('blockquote')
      quote.insert(0, [paragraph('quoted', { italic: {} })])
      return [paragraph('bold', { bold: {} }), quote]
    })
    expect(findUnknownSchemaContent(doc.getXmlFragment('default'), schema)).toEqual({ nodes: [], marks: [] })
  })

  it('returns nothing for an empty document', () => {
    expect(findUnknownSchemaContent(new Y.Doc().getXmlFragment('default'), schema)).toEqual({ nodes: [], marks: [] })
  })

  it('only reads the document', () => {
    const doc = groupDoc()
    const before = Y.encodeStateAsUpdate(doc)
    findUnknownSchemaContent(doc.getXmlFragment('default'), schema)
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before)
  })
})

describe('binding a Y.Doc with unknown content to an editor', () => {
  const bind = (doc: Y.Doc, onUnknown?: (names: string[]) => void) => new Editor({
    extensions: [...extensions, Collaboration.configure({ document: doc, field: 'default' })],
    enableContentCheck: true,
    onContentError: () => {},
    ...(onUnknown && { onBeforeCreate: ({ editor }) => guardEditorAgainstUnknownSchemaContent(editor, doc.getXmlFragment('default'), onUnknown) }),
  })

  const remoteGroupUpdate = (doc: Y.Doc) => {
    const remote = new Y.Doc()
    Y.applyUpdate(remote, Y.encodeStateAsUpdate(doc))
    const group = new Y.XmlElement('group')
    group.insert(0, [paragraph('arrived later')])
    remote.getXmlFragment('default').push([group])
    return { remote, update: Y.encodeStateAsUpdate(remote, Y.encodeStateVector(doc)) }
  }

  it('control: without the guard y-prosemirror deletes the unknown node from the Y.Doc', () => {
    const doc = groupDoc()
    const before = Y.encodeStateAsUpdate(doc)
    const editor = bind(doc)
    expect(Y.encodeStateAsUpdate(doc)).not.toEqual(before)
    expect(fragmentNodeNames(doc)).toEqual(['paragraph'])
    editor.destroy()
  })

  it('with the guard the editor never binds and the Y.Doc stays byte-identical', () => {
    const doc = groupDoc()
    const before = Y.encodeStateAsUpdate(doc)
    const onUnknown = vi.fn()
    const editor = bind(doc, onUnknown)
    expect(onUnknown).toHaveBeenCalledWith(['group'])
    expect(editor.isDestroyed).toBe(true)
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before)
    expect(fragmentNodeNames(doc)).toEqual(['paragraph', 'group'])
    editor.destroy()
  })

  it('control: without the guard a remote update with an unknown node is deleted by the bound editor', () => {
    const doc = docWith(() => [paragraph('clean')])
    const editor = bind(doc)
    const { update } = remoteGroupUpdate(doc)
    Y.applyUpdate(doc, update, 'remote')
    expect(fragmentNodeNames(doc)).toEqual(['paragraph'])
    editor.destroy()
  })

  it('with the guard a remote update with an unknown node tears the editor down before y-prosemirror sees it', () => {
    const doc = docWith(() => [paragraph('clean')])
    const onUnknown = vi.fn()
    const editor = bind(doc, onUnknown)
    expect(editor.isDestroyed).toBe(false)
    const { remote, update } = remoteGroupUpdate(doc)
    Y.applyUpdate(doc, update, 'remote')
    expect(onUnknown).toHaveBeenCalledWith(['group'])
    expect(editor.isDestroyed).toBe(true)
    expect(fragmentNodeNames(doc)).toEqual(['paragraph', 'group'])
    expect(Y.encodeStateAsUpdate(doc)).toEqual(Y.encodeStateAsUpdate(remote))
    editor.destroy()
  })
})
