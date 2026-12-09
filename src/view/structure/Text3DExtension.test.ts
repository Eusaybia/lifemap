import { describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import Document from '@tiptap/extension-document'
import Paragraph from '@tiptap/extension-paragraph'
import Text from '@tiptap/extension-text'
import HardBreak from '@tiptap/extension-hard-break'
import {
  Text3DExtension,
  DEFAULT_TEXT_3D_ATTRS,
  sanitizeText3DAttrs,
  parseText3DAttrsFromElement,
  extractText3DContent,
} from './Text3DExtension'
import { resolveFallbackModelUrl, MODEL_3D_PRESETS } from './Model3DExtension'

describe('Text3DExtension', () => {
  it('sanitizes attributes with defaults and clamps out-of-range values', () => {
    expect(sanitizeText3DAttrs(undefined)).toEqual(DEFAULT_TEXT_3D_ATTRS)
    expect(
      sanitizeText3DAttrs({
        size: 5,
        depth: -1,
        color: 'not-a-color',
        align: 'justify' as any,
      }),
    ).toEqual({
      size: 0.8,
      depth: 0.02,
      leading: 1.152,
      color: '#2e2a24',
      align: 'center',
    })
  })

  it('parses attributes from DOM data-text-3d-* attributes', () => {
    const attrs = parseText3DAttrsFromElement({
      getAttribute: (name: string) =>
        ({
          'data-text-3d-size': '0.34',
          'data-text-3d-depth': '0.18',
          'data-text-3d-leading': '0.48',
          'data-text-3d-color': '#1A2B3C',
          'data-text-3d-align': 'left',
        })[name] ?? null,
    } as unknown as Element)
    expect(attrs).toEqual({
      size: 0.34,
      depth: 0.18,
      leading: 0.48,
      color: '#1a2b3c',
      align: 'left',
    })
  })

  it('inserts and round-trips editable text3D nodes with inline content', () => {
    const editor = new Editor({
      extensions: [Document, Paragraph, Text, HardBreak, Text3DExtension],
      content: { type: 'doc', content: [{ type: 'paragraph' }] },
    })
    editor.commands.insertText3D({ text: 'Hello 3D world', align: 'left' })
    const json = editor.getJSON()
    const node = json.content?.find((n) => n.type === 'text3D')
    expect(node).toBeDefined()
    expect(node?.attrs?.align).toBe('left')
    expect(node?.attrs?.size).toBe(0.25)
    expect((node?.content?.[0] as { text?: string } | undefined)?.text).toBe('Hello 3D world')
    const pmNode = editor.state.doc.child(0)
    expect(extractText3DContent(pmNode)).toBe('Hello 3D world')
    editor.destroy()
  })

  it('toggles a paragraph into text3D and preserves its text', () => {
    const editor = new Editor({
      extensions: [Document, Paragraph, Text, HardBreak, Text3DExtension],
      content: '<p>Keep this line</p>',
    })
    editor.commands.focus('start')
    editor.commands.toggleText3D({ color: '#112233' })
    expect(editor.getJSON().content?.[0]?.type).toBe('text3D')
    expect(editor.getJSON().content?.[0]?.attrs?.color).toBe('#112233')
    expect(editor.state.doc.textContent).toBe('Keep this line')
    editor.destroy()
  })

  it('includes procedural sun and galaxy presets with 2D GLB fallbacks', () => {
    expect(MODEL_3D_PRESETS.map((p) => p.src)).toContain('procedural:sun')
    expect(MODEL_3D_PRESETS.map((p) => p.src)).toContain('procedural:galaxy')
    expect(resolveFallbackModelUrl('procedural:sun')).toEqual({
      url: '/models-3d/sun-hd.glb',
      extraPitchDeg: 0,
      isSun: true,
    })
    expect(resolveFallbackModelUrl('procedural:galaxy')).toEqual({
      url: '/models-3d/milky_way_galaxy.glb',
      extraPitchDeg: 90,
      isSun: false,
    })
    expect(resolveFallbackModelUrl('/models-3d/mercury.glb')).toEqual({
      url: '/models-3d/mercury.glb',
      extraPitchDeg: 0,
      isSun: false,
    })
  })
})
