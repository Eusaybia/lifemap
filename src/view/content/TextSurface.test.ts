import { describe, expect, it } from 'vitest'
import { Editor, getSchema } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { TextStyle, Color } from '@tiptap/extension-text-style'
import Collaboration from '@tiptap/extension-collaboration'
import * as Y from 'yjs'
import { TextSurface, textLenses } from './TextSurface'
import { migrateLegacyHTML, migrateLegacyJSON } from './legacyText'
import { guardEditorAgainstUnknownSchemaContent, unknownSchemaNames } from './unknownSchemaContent'

const extensions = [StarterKit, TextStyle, Color, TextSurface]

describe('ordinary text surfaces', () => {
  it('keeps text and thickness when opening retired paper marks', () => {
    const editor = new Editor({ extensions, content: '<p>Paper</p>' })
    editor.chain().selectAll().setMark('textStyle', { material: 'paper', embossHeight: '5mm' }).run()
    editor.commands.setContent(editor.getHTML())
    expect(editor.getText()).toBe('Paper')
    expect(editor.getHTML()).not.toContain('--material')
    expect(editor.getHTML()).toContain('--thickness: 5mm')
    editor.destroy()
  })

  it('shows retired emissive ink as Default without erasing colour or height', () => {
    expect(textLenses[0].options.map(([value]) => value)).toEqual(['default', 'glass'])
    const editor = new Editor({ extensions, content: {
      type: 'doc', content: [{ type: 'heading', attrs: { level: 2 }, content: [
        { type: 'text', text: 'Before', marks: [{ type: 'textStyle', attrs: {
          material: 'emissive', color: 'red', embossHeight: '2mm',
        } }] },
      ] }],
    } })
    expect(editor.getHTML()).not.toContain('emissive')
    expect(editor.getHTML()).toContain('color: red')
    expect(editor.getHTML()).toContain('--thickness: 2mm')
    editor.commands.setContent('<p><span style="--material: emissive; color: red; --emboss-height: 5mm">After</span></p>')
    expect(editor.getText()).toBe('After')
    expect(editor.getHTML()).not.toContain('--material')
    expect(editor.getHTML()).toContain('color: red')
    expect(editor.getHTML()).toContain('--thickness: 5mm')
    editor.destroy()
  })

  it('round trips both lenses and preserves separate ink colours through undo', () => {
    const editor = new Editor({ extensions, content: '<p><span style="color:red">AB</span><span style="color:blue">CD</span></p>' })
    editor.chain().selectAll().setMark('textStyle', { material: 'glass', embossHeight: '5mm' }).run()
    const html = editor.getHTML()
    expect(html).toContain('--material: glass')
    expect(html).toContain('--thickness: 5mm')
    const copy = new Editor({ extensions, content: html })
    expect(copy.getJSON()).toEqual(editor.getJSON())
    expect(copy.getHTML()).toContain('color: blue')
    expect(copy.getHTML()).toContain('color: red')
    editor.commands.undo()
    expect(editor.getHTML()).not.toContain('--material')
    copy.destroy()
    editor.destroy()
  })

  it('converts saved JSON and exported HTML without losing inline formatting', () => {
    const content = migrateLegacyJSON({ type: 'text3D', attrs: { align: 'left' },
      content: [{ type: 'text', text: 'First', marks: [{type: 'bold'}] }, { type: 'hardBreak' }] })
    expect(content).toMatchObject({ type: 'paragraph', attrs: { textAlign: 'left' },
      content: [{ marks: [{type:'bold'}, { type: 'textStyle', attrs: { embossHeight: '5mm' } }] }, {type:'hardBreak'}] })
    const html = migrateLegacyHTML('<div data-type="text-3d" data-text-3d-depth="0.08"><strong>First</strong></div>')
    expect(html).toContain('--thickness: 2mm')
    expect(html).toContain('<strong>First</strong>')
  })

  it('converts only retired blocks once before binding the shared document', () => {
    const doc = new Y.Doc()
    const root = doc.getXmlFragment('default')
    const title = new Y.XmlElement('text3D')
    const after = new Y.XmlElement('paragraph')
    root.push([title, after])
    const text = new Y.XmlText()
    title.push([text, new Y.XmlElement('hardBreak')])
    text.insert(0, 'Edited', { bold: {}, textStyle: { color: '#123456' } })
    doc.getMap('lifemap-meta').set('welcome3D', true)
    const schema = getSchema(extensions)
    expect(unknownSchemaNames(root, schema)).toEqual([])
    const heading = root.get(0) as Y.XmlElement
    expect(heading.nodeName).toBe('heading')
    expect((heading.get(0) as Y.XmlText).toDelta()).toMatchObject([{ insert:'Edited',
      attributes: { bold: {}, textStyle: { color: '#123456', embossHeight: '5mm' } } }])
    expect((heading.get(1) as Y.XmlElement).nodeName).toBe('hardBreak')
    expect(unknownSchemaNames(root, schema)).toEqual([])
    expect(root.get(0)).toBe(heading)
    expect(root.get(1)).toBe(after)
  })

  it('migrates a legacy block arriving after collaboration binds', () => {
    const doc = new Y.Doc()
    const root = doc.getXmlFragment('default')
    root.push([new Y.XmlElement('paragraph')])
    const editor = new Editor({
      extensions: [StarterKit.configure({ undoRedo: false }), TextStyle, Color, TextSurface,
        Collaboration.configure({ document: doc })],
      onBeforeCreate: ({ editor }) => guardEditorAgainstUnknownSchemaContent(editor, root, names => {
        throw new Error(names.join(', '))
      }),
    })
    const remote = new Y.Doc()
    Y.applyUpdate(remote, Y.encodeStateAsUpdate(doc))
    const block = new Y.XmlElement('text3D')
    remote.getXmlFragment('default').push([block])
    block.push([new Y.XmlText('remote ink')])
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(remote, Y.encodeStateVector(doc)))
    expect(editor.getText().trim()).toBe('remote ink')
    expect(editor.getHTML()).toContain('--thickness: 5mm')
    expect(root.length).toBe(2)
    editor.destroy()
  })
})
