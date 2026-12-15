import { Model3DExtension } from './Model3DExtension'
import React from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Editor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { expect, it, vi } from 'vitest'
import { InlinePair } from './InlinePair'
import { NoteUniqueID } from '../content/NoteUniqueID'
import { Archetype, NoteDocument, insertArchetype } from './Archetype'
import { getSchema } from '@tiptap/core'
import { findUnknownSchemaContent } from '../content/unknownSchemaContent'
import Collaboration from '@tiptap/extension-collaboration'
import * as Y from 'yjs'

it('keeps pairs inline and edits each field independently without admitting the retired block', async () => {
  const editor = new Editor({
    extensions: [StarterKit, InlinePair],
    content: '<p>Before <span data-inline-pair key="sample" value="one"></span><span data-inline-pair key="other" value="two"></span></p>',
  })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    expect(editor.schema.nodes.keyValuePair).toBeUndefined()
    expect(editor.schema.nodes.inlinePair.isInline).toBe(true)
    flushSync(() => root.render(<EditorContent editor={editor} />))
    await vi.waitFor(() => expect(host.querySelectorAll('input')).toHaveLength(4))
    const inputs = host.querySelectorAll('input')
    for (const [index, text] of ['any key', 'a longer value'].entries()) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(inputs[index], text)
      inputs[index].dispatchEvent(new Event('input', { bubbles: true }))
      await vi.waitFor(() => expect(editor.state.doc.firstChild!.child(1).attrs[index ? 'value' : 'key']).toBe(text))
    }
    expect(editor.state.doc.firstChild!.child(1).attrs).toMatchObject({ key: 'any key', value: 'a longer value' })
    expect(editor.state.doc.firstChild!.child(2).attrs.value).toBe('two')
  } finally {
    root.unmount()
    editor.destroy()
    host.remove()
  }
})

const extensions = [StarterKit.configure({ document: false, undoRedo: false }), NoteDocument, Archetype, InlinePair, Model3DExtension]

it('allows only one leading pair group, keeps a body and never fills a blank document with metadata', () => {
  const schema = getSchema(extensions)
  const { doc, paragraph, archetype, inlinePair } = schema.nodes
  const pair = inlinePair.create({ key: 'anything', value: 'any value' })
  const row = archetype.createChecked(null, [pair, pair])
  const body = paragraph.createChecked(null, [schema.text('prefix'), pair, schema.text('suffix')])
  expect(doc.createAndFill()!.toString()).toBe('doc(paragraph)')
  expect(() => doc.createChecked(null, [body])).not.toThrow()
  expect(() => doc.createChecked(null, [row, body, body])).not.toThrow()
  for (const nodes of [[row], [body, row], [row, row, body], [pair, body]]) {
    expect(() => doc.createChecked(null, nodes)).toThrow()
  }
  for (const nodes of [[], [body], [schema.text('x')]]) expect(() => archetype.createChecked(null, nodes)).toThrow()
  const legacy = new Y.Doc()
  legacy.getXmlFragment('default').push([new Y.XmlElement('keyValuePair')])
  expect(findUnknownSchemaContent(legacy.getXmlFragment('default'), schema).nodes).toEqual(['keyValuePair'])
  legacy.destroy()
})

it('adds a header explicitly without replacing the body and allows another pair', () => {
  const editor = new Editor({ extensions, content: '<p>Example</p>' })
  try {
    insertArchetype(editor)
    insertArchetype(editor)
    expect(editor.state.doc.toString()).toBe('doc(archetype(inlinePair), paragraph("Example"))')
    editor.view.dom.querySelector<HTMLButtonElement>('[aria-label="Add pair"]')!.click()
    expect(editor.state.doc.firstChild!.childCount).toBe(2)
  } finally { editor.destroy() }
})

it('opens a saved ordinary Yjs document without generating an update', async () => {
  const doc = new Y.Doc()
  const p = new Y.XmlElement('paragraph')
  doc.getXmlFragment('default').push([p])
  p.insert(0, [new Y.XmlText('Existing')])
  const before = Y.encodeStateAsUpdate(doc)
  const changed = vi.fn()
  doc.on('update', changed)
  const editor = new Editor({ extensions: [...extensions,
    NoteUniqueID.configure({ types: ['paragraph'], attributeName: 'quantaId' }),
    Collaboration.configure({ document: doc })] })
  try {
    await new Promise(resolve => setTimeout(resolve, 30))
    expect(editor.getText()).toBe('Existing')
    expect(changed).not.toHaveBeenCalled()
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before)
    editor.commands.insertContentAt(editor.state.doc.content.size, { type: 'paragraph' })
    expect(editor.state.doc.lastChild!.attrs.quantaId).toBeTruthy()
  } finally { editor.destroy(); doc.destroy() }
})

it('keeps the title and person row when the header is deleted, moved or replaced', () => {
  const title = { type: 'title', content: [{ type: 'text', text: 'Example' }] }
  const row = { type: 'archetype', content: [{ type: 'inlinePair', attrs: { key: 'archetype', value: 'person' } }] }
  const body = { type: 'paragraph', content: [{ type: 'text', text: 'Body' }] }
  const editor = new Editor({ extensions, content: { type: 'doc', content: [title, row, body] } })
  try {
    const original = editor.state.doc
    expect(original.firstChild!.type.name).toBe('title')
    expect(original.firstChild!.type.allowsMarkType(editor.schema.marks.bold)).toBe(false)
    const end = original.child(0).nodeSize + original.child(1).nodeSize
    for (const [from, to] of [[0, end], [0, original.child(0).nodeSize], [original.child(0).nodeSize, end]]) {
      editor.commands.deleteRange({ from, to })
      expect(editor.state.doc.eq(original)).toBe(true)
    }
    editor.view.dispatch(editor.state.tr.setNodeMarkup(original.child(0).nodeSize + 1, undefined, { key: 'archetype', value: 'other' }))
    expect(editor.state.doc.eq(original)).toBe(true)
    editor.commands.clearContent()
    editor.commands.setContent({ type: 'doc', content: [row, body] })
    expect(editor.state.doc.eq(original)).toBe(true)
    expect(() => original.type.createChecked(null, [original.child(2), original.child(0), original.child(1)])).toThrow()
    editor.view.dispatch(editor.state.tr.insertText('!', 2))
    expect(editor.state.doc.firstChild!.textContent).toBe('E!xample')
    editor.commands.insertContentAt(editor.state.doc.content.size, body)
    expect(editor.state.doc.childCount).toBe(4)
  } finally { editor.destroy() }
})

it('allows an empty model above a protected definition title and retains the heading when the model is removed', () => {
  const model = { type: 'model3D' }
  const title = { type: 'title', content: [{ type: 'text', text: 'Example' }] }
  const row = { type: 'archetype', content: [{ type: 'inlinePair', attrs: { key: 'archetype', value: 'archetype' } }] }
  const body = { type: 'paragraph' }
  const editor = new Editor({ extensions, content: { type: 'doc', content: [model, title, row, body] } })
  try {
    const original = editor.state.doc
    original.check()
    expect(original.firstChild!.attrs.src).toBe('')
    expect(editor.view.dom.querySelector('.definition-title')?.textContent).toBe('Example')
    editor.commands.clearContent()
    editor.view.dispatch(editor.state.tr.insertText('\n', 3))
    expect(editor.state.doc.eq(original)).toBe(true)
    editor.commands.deleteRange({ from: 1, to: 1 + original.child(1).nodeSize })
    expect(editor.state.doc.child(1).type.name).toBe('title')
    editor.view.dispatch(editor.state.tr.insertText('Example', 2))
    editor.commands.deleteRange({ from: 0, to: 1 })
    expect(editor.state.doc.firstChild!.type.name).toBe('title')
    expect(editor.view.dom.querySelector('.definition-title')?.textContent).toBe('Example')
    editor.commands.setContent({ type: 'doc', content: [row, body] })
    expect(editor.state.doc.firstChild!.type.name).toBe('title')
  } finally { editor.destroy() }
})
