'use client'

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Node, mergeAttributes } from '@tiptap/core'
import { ReactNodeViewRenderer, NodeViewWrapper, NodeViewContent, type NodeViewProps } from '@tiptap/react'
import { NodeOverlay } from '../components/NodeOverlay'

export type Text3DAlign = 'left' | 'center' | 'right'

export interface Text3DAttrs {
  /** Letter height in board world units (matches raisedWords WORDS_SIZE = 0.25). */
  size: number
  /** Extrusion depth in board world units (matches raisedWords WORDS_DEPTH = 0.12). */
  depth: number
  /** Baseline-to-baseline line leading in board world units (matches WORDS_LEADING = 0.36). */
  leading: number
  /** Matte ink color in #rrggbb hex (matches raisedWords INK = #2e2a24). */
  color: string
  /** Horizontal alignment of extruded lines within the block. */
  align: Text3DAlign
}

export const DEFAULT_TEXT_3D_SIZE = 0.25
export const DEFAULT_TEXT_3D_DEPTH = 0.12
export const DEFAULT_TEXT_3D_LEADING = 0.36
export const DEFAULT_TEXT_3D_COLOR = '#2e2a24'
export const DEFAULT_TEXT_3D_ALIGN: Text3DAlign = 'center'

export const DEFAULT_TEXT_3D_ATTRS: Text3DAttrs = {
  size: DEFAULT_TEXT_3D_SIZE,
  depth: DEFAULT_TEXT_3D_DEPTH,
  leading: DEFAULT_TEXT_3D_LEADING,
  color: DEFAULT_TEXT_3D_COLOR,
  align: DEFAULT_TEXT_3D_ALIGN,
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/

function parseFiniteNumber(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return fallback
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function parseAlign(value: unknown): Text3DAlign {
  if (value === 'left' || value === 'center' || value === 'right') return value
  return DEFAULT_TEXT_3D_ALIGN
}

function parseColor(value: unknown): string {
  if (typeof value === 'string' && HEX_COLOR_RE.test(value.trim())) return value.trim().toLowerCase()
  return DEFAULT_TEXT_3D_COLOR
}

export function sanitizeText3DAttrs(
  raw: Partial<Record<keyof Text3DAttrs, unknown>> | null | undefined,
): Text3DAttrs {
  const input = raw ?? {}
  const size = clamp(parseFiniteNumber(input.size, DEFAULT_TEXT_3D_SIZE), 0.12, 0.8)
  const depth = clamp(parseFiniteNumber(input.depth, DEFAULT_TEXT_3D_DEPTH), 0.02, 0.5)
  const defaultLeading = Number(((size / DEFAULT_TEXT_3D_SIZE) * DEFAULT_TEXT_3D_LEADING).toFixed(3))
  const leading = clamp(
    parseFiniteNumber(input.leading, input.size !== undefined ? defaultLeading : DEFAULT_TEXT_3D_LEADING),
    size * 1.05,
    size * 3.0,
  )
  return {
    size,
    depth,
    leading,
    color: parseColor(input.color),
    align: parseAlign(input.align),
  }
}

export function parseText3DAttrsFromElement(element: Element): Text3DAttrs {
  return sanitizeText3DAttrs({
    size: element.getAttribute('data-text-3d-size'),
    depth: element.getAttribute('data-text-3d-depth'),
    leading: element.getAttribute('data-text-3d-leading'),
    color: element.getAttribute('data-text-3d-color'),
    align: element.getAttribute('data-text-3d-align'),
  })
}

/**
 * Extract plain text from a ProseMirror node, preserving hardBreak nodes as newlines.
 */
export function extractText3DContent(node: {
  textBetween?: (from: number, to: number, blockSeparator?: string, leafText?: string) => string
  content?: { size: number }
  textContent?: string
}): string {
  if (typeof node.textBetween === 'function' && node.content) {
    return node.textBetween(0, node.content.size, '\n', '\n')
  }
  return node.textContent ?? ''
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    text3D: {
      insertText3D: (options?: Partial<Text3DAttrs> & { text?: string }) => ReturnType
      toggleText3D: (options?: Partial<Text3DAttrs>) => ReturnType
    }
  }
}

/** CSS pixels per board world unit (matches htmlSurface PX_PER_UNIT = 128). */
const BOARD_PX_PER_UNIT = 128

const SIZE_PRESETS: ReadonlyArray<{ label: string; size: number; leading: number }> = [
  { label: 'S', size: 0.18, leading: 0.26 },
  { label: 'M', size: 0.25, leading: 0.36 },
  { label: 'L', size: 0.34, leading: 0.48 },
]

function detectBoard3DHost(editor: NodeViewProps['editor'], el: HTMLElement | null): boolean {
  if (el?.closest('[data-board-3d-host]')) return true
  try {
    const viewDom = editor?.view?.dom
    if (viewDom?.closest('[data-board-3d-host]')) return true
  } catch {
    // editor.view throws before mount in some headless/SSR tests
  }
  return false
}

const Text3DNodeView: React.FC<NodeViewProps> = (props) => {
  const { node, updateAttributes, selected, deleteNode, editor, getPos } = props
  const attrs = sanitizeText3DAttrs(node.attrs)
  const textContent = extractText3DContent(node)
  const isEmpty = textContent.trim().length === 0
  const boxRef = useRef<HTMLDivElement | null>(null)
  const [isBoardHost, setIsBoardHost] = useState<boolean>(() => detectBoard3DHost(editor, null))
  const [isFocusedInside, setIsFocusedInside] = useState(false)
  const [isHovered, setIsHovered] = useState(false)

  useLayoutEffect(() => {
    setIsBoardHost(detectBoard3DHost(editor, boxRef.current))
  }, [editor])

  useEffect(() => {
    if (!editor) return
    const checkSelection = () => {
      try {
        const pos = typeof getPos === 'function' ? getPos() : null
        if (typeof pos !== 'number') {
          setIsFocusedInside(false)
          return
        }
        const { from, to } = editor.state.selection
        const inside = from >= pos && to <= pos + node.nodeSize && editor.isFocused
        setIsFocusedInside(inside)
      } catch {
        setIsFocusedInside(false)
      }
    }
    checkSelection()
    editor.on('selectionUpdate', checkSelection)
    editor.on('focus', checkSelection)
    editor.on('blur', checkSelection)
    return () => {
      editor.off('selectionUpdate', checkSelection)
      editor.off('focus', checkSelection)
      editor.off('blur', checkSelection)
    }
  }, [editor, getPos, node.nodeSize])

  // Matches units.ts WORDS_EM = size * 100 / 72 at PX_PER_UNIT = 128
  const fontSizePx = Math.round(attrs.size * (100 / 72) * BOARD_PX_PER_UNIT)
  const lineHeightPx = Math.round(attrs.leading * BOARD_PX_PER_UNIT)
  const showControls = selected || isFocusedInside

  return (
    <NodeViewWrapper
      as="div"
      className="text-3d-node-wrapper"
      style={{ margin: '10px 0' }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <NodeOverlay
        nodeProps={props}
        nodeType="text3D"
        boxShadow="none"
        padding={0}
        backgroundColor="transparent"
        showGrip={showControls || isHovered}
        enableAuraGlow={false}
      >
        <div
          ref={boxRef}
          data-text-3d="true"
          data-text-3d-size={String(attrs.size)}
          data-text-3d-depth={String(attrs.depth)}
          data-text-3d-leading={String(attrs.leading)}
          data-text-3d-color={attrs.color}
          data-text-3d-align={attrs.align}
          data-text-3d-content={textContent}
          data-text-3d-empty={isEmpty ? 'true' : 'false'}
          style={{
            position: 'relative',
            width: '100%',
            minHeight: `${Math.max(lineHeightPx, 48)}px`,
            padding: '6px 8px',
            boxSizing: 'border-box',
            borderRadius: '8px',
            border: showControls || isEmpty ? '1px dashed rgba(46, 42, 36, 0.22)' : '1px solid transparent',
            transition: 'border-color 120ms ease',
          }}
        >
          {isEmpty && (
            <div
              contentEditable={false}
              style={{
                position: 'absolute',
                inset: '6px 8px',
                pointerEvents: 'none',
                textAlign: attrs.align,
                fontFamily: '"Cormorant Garamond", "EB Garamond", Georgia, serif',
                fontWeight: 500,
                fontSize: `${fontSizePx}px`,
                lineHeight: `${lineHeightPx}px`,
                color: 'rgba(46, 42, 36, 0.34)',
                userSelect: 'none',
              }}
            >
              Type 3D text…
            </div>
          )}

          <NodeViewContent
            as="div"
            data-text-3d-editable="true"
            style={{
              width: '100%',
              minHeight: `${lineHeightPx}px`,
              outline: 'none',
              textAlign: attrs.align,
              fontFamily: '"Cormorant Garamond", "EB Garamond", Georgia, serif',
              fontWeight: 500,
              fontSize: `${fontSizePx}px`,
              lineHeight: `${lineHeightPx}px`,
              color: attrs.color,
              caretColor: attrs.color,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              textShadow: isBoardHost
                ? 'none'
                : '1px 1px 0 rgba(46,42,36,0.22), 2px 2px 0 rgba(46,42,36,0.16), 3px 3px 4px rgba(46,42,36,0.14)',
            }}
          />

          {showControls && (
            <div
              contentEditable={false}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                marginTop: '6px',
                padding: '4px 8px',
                borderRadius: '8px',
                background: 'rgba(255, 255, 255, 0.9)',
                border: '1px solid rgba(0, 0, 0, 0.1)',
                fontSize: '11px',
                fontFamily: 'system-ui, -apple-system, sans-serif',
                color: '#374151',
                userSelect: 'none',
                width: 'fit-content',
                marginLeft: 'auto',
                marginRight: 'auto',
              }}
            >
              <span style={{ fontWeight: 600, opacity: 0.65, marginRight: '2px' }}>3D Text</span>
              {(['left', 'center', 'right'] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => updateAttributes({ align: a })}
                  style={{
                    padding: '2px 6px',
                    borderRadius: '4px',
                    border: '1px solid rgba(0,0,0,0.14)',
                    background: attrs.align === a ? '#2e2a24' : '#ffffff',
                    color: attrs.align === a ? '#ffffff' : '#374151',
                    fontSize: '11px',
                    cursor: 'pointer',
                  }}
                >
                  {a[0].toUpperCase()}
                </button>
              ))}
              {SIZE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => updateAttributes({ size: preset.size, leading: preset.leading })}
                  style={{
                    padding: '2px 6px',
                    borderRadius: '4px',
                    border: '1px solid rgba(0,0,0,0.14)',
                    background: Math.abs(attrs.size - preset.size) < 0.02 ? '#2e2a24' : '#ffffff',
                    color: Math.abs(attrs.size - preset.size) < 0.02 ? '#ffffff' : '#374151',
                    fontSize: '11px',
                    cursor: 'pointer',
                  }}
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => deleteNode()}
                style={{
                  padding: '2px 6px',
                  borderRadius: '4px',
                  border: '1px solid rgba(220,38,38,0.28)',
                  background: '#ffffff',
                  color: '#b91c1c',
                  fontSize: '11px',
                  cursor: 'pointer',
                }}
              >
                Remove
              </button>
            </div>
          )}
        </div>
      </NodeOverlay>
    </NodeViewWrapper>
  )
}

export const Text3DExtension = Node.create({
  name: 'text3D',
  group: 'block',
  content: 'inline*',
  defining: true,
  draggable: true,

  addAttributes() {
    return {
      size: {
        default: DEFAULT_TEXT_3D_SIZE,
        parseHTML: (el) => sanitizeText3DAttrs({ size: el.getAttribute('data-text-3d-size') }).size,
        renderHTML: (attrs) => ({ 'data-text-3d-size': String(sanitizeText3DAttrs(attrs).size) }),
      },
      depth: {
        default: DEFAULT_TEXT_3D_DEPTH,
        parseHTML: (el) => sanitizeText3DAttrs({ depth: el.getAttribute('data-text-3d-depth') }).depth,
        renderHTML: (attrs) => ({ 'data-text-3d-depth': String(sanitizeText3DAttrs(attrs).depth) }),
      },
      leading: {
        default: DEFAULT_TEXT_3D_LEADING,
        parseHTML: (el) => sanitizeText3DAttrs({ leading: el.getAttribute('data-text-3d-leading') }).leading,
        renderHTML: (attrs) => ({ 'data-text-3d-leading': String(sanitizeText3DAttrs(attrs).leading) }),
      },
      color: {
        default: DEFAULT_TEXT_3D_COLOR,
        parseHTML: (el) => sanitizeText3DAttrs({ color: el.getAttribute('data-text-3d-color') }).color,
        renderHTML: (attrs) => ({ 'data-text-3d-color': sanitizeText3DAttrs(attrs).color }),
      },
      align: {
        default: DEFAULT_TEXT_3D_ALIGN,
        parseHTML: (el) => sanitizeText3DAttrs({ align: el.getAttribute('data-text-3d-align') }).align,
        renderHTML: (attrs) => ({ 'data-text-3d-align': sanitizeText3DAttrs(attrs).align }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="text-3d"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'text-3d', 'data-text-3d': 'true' }),
      0,
    ]
  },

  addCommands() {
    return {
      insertText3D:
        (options?: Partial<Text3DAttrs> & { text?: string }) =>
        ({ commands }) => {
          const { text, ...rest } = options ?? {}
          const attrs = sanitizeText3DAttrs(rest)
          const nodeSpec: Record<string, unknown> = { type: this.name, attrs }
          if (text) {
            nodeSpec.content = [{ type: 'text', text }]
          }
          return commands.insertContent(nodeSpec)
        },
      toggleText3D:
        (options?: Partial<Text3DAttrs>) =>
        ({ commands }) => {
          return commands.toggleNode(this.name, 'paragraph', sanitizeText3DAttrs(options))
        },
    }
  },

  addNodeView() {
    return ReactNodeViewRenderer(Text3DNodeView)
  },
})

export default Text3DExtension
