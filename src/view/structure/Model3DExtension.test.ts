import { describe, expect, it } from 'vitest'
import { Editor, getSchema } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import * as Y from 'yjs'
import {
  DEFAULT_MODEL_3D_ATTRS,
  MAX_MODEL_3D_FIT,
  MAX_MODEL_3D_HEIGHT,
  MAX_MODEL_3D_STANDOFF,
  MIN_MODEL_3D_FIT,
  MIN_MODEL_3D_HEIGHT,
  MIN_MODEL_3D_STANDOFF,
  Model3DExtension,
  parseModel3DAttrsFromElement,
  sanitizeModel3DAttrs,
} from './Model3DExtension'
import { findUnknownSchemaContent } from '../content/unknownSchemaContent'

describe('sanitizeModel3DAttrs', () => {
  it('returns defaults for empty input', () => {
    expect(sanitizeModel3DAttrs({})).toEqual(DEFAULT_MODEL_3D_ATTRS)
    expect(sanitizeModel3DAttrs(undefined)).toEqual(DEFAULT_MODEL_3D_ATTRS)
  })

  it('trims src and clamps height, fit, and standoff', () => {
    expect(
      sanitizeModel3DAttrs({
        src: '  /models-3d/mercury.glb  ',
        height: 20,
        fit: 9,
        standoff: -2,
        yaw: '1.25',
        pitch: '-0.5',
        roll: '0.25',
        spin: 'true',
      }),
    ).toEqual({
      src: '/models-3d/mercury.glb',
      height: MIN_MODEL_3D_HEIGHT,
      fit: MAX_MODEL_3D_FIT,
      standoff: MIN_MODEL_3D_STANDOFF,
      yaw: 1.25,
      pitch: -0.5,
      roll: 0.25,
      spin: true,
    })

    expect(
      sanitizeModel3DAttrs({
        height: 9999,
        fit: 0.01,
        standoff: 99,
        spin: 'false',
      }),
    ).toMatchObject({
      height: MAX_MODEL_3D_HEIGHT,
      fit: MIN_MODEL_3D_FIT,
      standoff: MAX_MODEL_3D_STANDOFF,
      spin: false,
    })
  })

  it('falls back to defaults for non-finite numeric values', () => {
    expect(
      sanitizeModel3DAttrs({
        height: 'not-a-number',
        fit: Number.NaN,
        yaw: Number.POSITIVE_INFINITY,
        standoff: '',
      }),
    ).toEqual(DEFAULT_MODEL_3D_ATTRS)
  })
})

describe('parseModel3DAttrsFromElement', () => {
  it('reads data-model-* attributes from a DOM element', () => {
    const el = document.createElement('div')
    el.setAttribute('data-model-src', '/models-3d/earth.glb')
    el.setAttribute('data-model-height', '240')
    el.setAttribute('data-model-fit', '0.8')
    el.setAttribute('data-model-yaw', '0.5')
    el.setAttribute('data-model-pitch', '-0.2')
    el.setAttribute('data-model-roll', '0.1')
    el.setAttribute('data-model-standoff', '1.4')
    el.setAttribute('data-model-spin', 'true')

    expect(parseModel3DAttrsFromElement(el)).toEqual({
      src: '/models-3d/earth.glb',
      height: 240,
      fit: 0.8,
      yaw: 0.5,
      pitch: -0.2,
      roll: 0.1,
      standoff: 1.4,
      spin: true,
    })
  })
})

describe('Model3DExtension schema and commands', () => {
  const createHeadlessEditor = () =>
    new Editor({
      extensions: [StarterKit.configure({ undoRedo: false }), Model3DExtension],
      content: { type: 'doc', content: [{ type: 'paragraph' }] },
    })

  it('inserts a model3D node via insertModel3D and round-trips through HTML', () => {
    const editor = createHeadlessEditor()
    const inserted = editor.commands.insertModel3D({
      src: '/models-3d/mercury.glb',
      height: 180,
      fit: 0.72,
      yaw: 0.4,
      spin: true,
    })
    expect(inserted).toBe(true)

    const html = editor.getHTML()
    expect(html).toContain('data-type="model-3d"')
    expect(html).toContain('data-model-src="/models-3d/mercury.glb"')
    expect(html).toContain('data-model-height="180"')
    expect(html).toContain('data-model-fit="0.72"')
    expect(html).toContain('data-model-spin="true"')

    const reparsed = new Editor({
      extensions: [StarterKit.configure({ undoRedo: false }), Model3DExtension],
      content: html,
    })
    const modelNode = reparsed.getJSON().content?.find((n) => n.type === 'model3D')
    expect(modelNode?.attrs).toMatchObject({
      src: '/models-3d/mercury.glb',
      height: 180,
      fit: 0.72,
      yaw: 0.4,
      pitch: 0,
      roll: 0,
      standoff: 1,
      spin: true,
    })

    editor.destroy()
    reparsed.destroy()
  })

  it('is recognized by findUnknownSchemaContent when registered, and rejected by older schemas', () => {
    const ydoc = new Y.Doc()
    const fragment = ydoc.getXmlFragment('default')
    const modelEl = new Y.XmlElement('model3D')
    modelEl.setAttribute('src', '/models-3d/mercury.glb')
    fragment.insert(0, [modelEl, new Y.XmlElement('paragraph')])

    const withModel = getSchema([StarterKit.configure({ undoRedo: false }), Model3DExtension])
    const withoutModel = getSchema([StarterKit.configure({ undoRedo: false })])

    expect(findUnknownSchemaContent(fragment, withModel)).toEqual({ nodes: [], marks: [] })
    expect(findUnknownSchemaContent(fragment, withoutModel)).toEqual({ nodes: ['model3D'], marks: [] })
  })
})
