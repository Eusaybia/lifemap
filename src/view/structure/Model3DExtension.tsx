'use client'

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Node, mergeAttributes } from '@tiptap/core'
import { NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react'
import { NodeOverlay } from '../components/NodeOverlay'

export interface Model3DAttrs {
  src: string
  height: number
  fit: number
  yaw: number
  pitch: number
  roll: number
  standoff: number
  spin: boolean
}

export const DEFAULT_MODEL_3D_HEIGHT = 180
export const MIN_MODEL_3D_HEIGHT = 64
export const MAX_MODEL_3D_HEIGHT = 720

export const DEFAULT_MODEL_3D_FIT = 0.72
export const MIN_MODEL_3D_FIT = 0.1
export const MAX_MODEL_3D_FIT = 1.5

export const DEFAULT_MODEL_3D_STANDOFF = 1
export const MIN_MODEL_3D_STANDOFF = 0.1
export const MAX_MODEL_3D_STANDOFF = 3

export const DEFAULT_MODEL_3D_ATTRS: Model3DAttrs = {
  src: '',
  height: DEFAULT_MODEL_3D_HEIGHT,
  fit: DEFAULT_MODEL_3D_FIT,
  yaw: 0,
  pitch: 0,
  roll: 0,
  standoff: DEFAULT_MODEL_3D_STANDOFF,
  spin: false,
}

export const MODEL_3D_PRESETS: ReadonlyArray<{ label: string; src: string }> = [
  { label: 'Mercury', src: '/models-3d/mercury.glb' },
  { label: 'Sun', src: 'procedural:sun' },
  { label: 'Galaxy', src: 'procedural:galaxy' },
  { label: 'Earth', src: '/models-3d/earth.glb' },
  { label: 'Mars', src: '/models-3d/mars.glb' },
  { label: 'Brain', src: '/models-3d/brain.glb' },
  { label: 'Hourglass', src: '/models-3d/hourglass.glb' },
]

/**
 * Resolve a procedural model URI (e.g. procedural:sun, procedural:galaxy) to a
 * standalone GLB preview for the 2D editor fallback outside the 3D board.
 */
export function resolveFallbackModelUrl(src: string): { url: string; extraPitchDeg: number; isSun: boolean } {
  const trimmed = src.trim()
  if (trimmed === 'procedural:sun') {
    return { url: '/models-3d/sun-hd.glb', extraPitchDeg: 0, isSun: true }
  }
  if (trimmed === 'procedural:galaxy') {
    return { url: '/models-3d/milky_way_galaxy.glb', extraPitchDeg: 90, isSun: false }
  }
  return { url: trimmed, extraPitchDeg: 0, isSun: false }
}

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

function parseBool(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value
  if (value === 'true' || value === '1') return true
  if (value === 'false' || value === '0') return false
  return fallback
}

export function sanitizeModel3DAttrs(raw: Partial<Record<keyof Model3DAttrs, unknown>> | null | undefined): Model3DAttrs {
  const input = raw ?? {}
  const src = typeof input.src === 'string' ? input.src.trim() : ''
  const height = Math.round(clamp(parseFiniteNumber(input.height, DEFAULT_MODEL_3D_HEIGHT), MIN_MODEL_3D_HEIGHT, MAX_MODEL_3D_HEIGHT))
  const fit = clamp(parseFiniteNumber(input.fit, DEFAULT_MODEL_3D_FIT), MIN_MODEL_3D_FIT, MAX_MODEL_3D_FIT)
  const yaw = parseFiniteNumber(input.yaw, 0)
  const pitch = parseFiniteNumber(input.pitch, 0)
  const roll = parseFiniteNumber(input.roll, 0)
  const standoff = clamp(parseFiniteNumber(input.standoff, DEFAULT_MODEL_3D_STANDOFF), MIN_MODEL_3D_STANDOFF, MAX_MODEL_3D_STANDOFF)
  const spin = parseBool(input.spin, false)
  return { src, height, fit, yaw, pitch, roll, standoff, spin }
}

export function parseModel3DAttrsFromElement(element: Element): Model3DAttrs {
  return sanitizeModel3DAttrs({
    src: element.getAttribute('data-model-src') ?? '',
    height: element.getAttribute('data-model-height'),
    fit: element.getAttribute('data-model-fit'),
    yaw: element.getAttribute('data-model-yaw'),
    pitch: element.getAttribute('data-model-pitch'),
    roll: element.getAttribute('data-model-roll'),
    standoff: element.getAttribute('data-model-standoff'),
    spin: element.getAttribute('data-model-spin'),
  })
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    model3D: {
      insertModel3D: (options?: Partial<Model3DAttrs>) => ReturnType
    }
  }
}

interface Standalone3DViewportProps {
  attrs: Model3DAttrs
}

const Standalone3DViewport: React.FC<Standalone3DViewportProps> = ({ attrs }) => {
  const hostRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [errorMessage, setErrorMessage] = useState<string>('')

  useEffect(() => {
    const host = hostRef.current
    const canvas = canvasRef.current
    if (!host || !canvas || !attrs.src) return

    let disposed = false
    let rafId = 0
    let resizeObserver: ResizeObserver | null = null
    let renderer: import('three').WebGLRenderer | null = null
    let scene: import('three').Scene | null = null
    let modelRoot: import('three').Group | null = null

    let dragActive = false
    let lastX = 0
    let lastY = 0
    let orbitYaw = attrs.yaw
    let orbitPitch = attrs.pitch

    setStatus('loading')
    setErrorMessage('')

    const cleanupListeners: Array<() => void> = []

    const init = async () => {
      try {
        const [THREE, { GLTFLoader }, { MeshoptDecoder }, { RoomEnvironment }] = await Promise.all([
          import('three'),
          import('three/examples/jsm/loaders/GLTFLoader.js'),
          import('three/examples/jsm/libs/meshopt_decoder.module.js'),
          import('three/examples/jsm/environments/RoomEnvironment.js'),
        ])
        if (disposed) return

        renderer = new THREE.WebGLRenderer({
          canvas,
          alpha: true,
          antialias: true,
          powerPreference: 'default',
        })
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
        renderer.toneMapping = THREE.ACESFilmicToneMapping
        renderer.toneMappingExposure = 1.05

        scene = new THREE.Scene()
        const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100)
        camera.position.set(0, 0, 3.2)

        const hemi = new THREE.HemisphereLight(0xf6f8fc, 0x8d8983, 1.35)
        const key = new THREE.DirectionalLight(0xfff6e8, 2.2)
        key.position.set(2.4, 3.2, 4.0)
        const fill = new THREE.DirectionalLight(0xcfe0ff, 0.7)
        fill.position.set(-2.6, -1.2, 2.4)
        scene.add(hemi, key, fill)

        modelRoot = new THREE.Group()
        modelRoot.rotation.order = 'ZYX'
        modelRoot.rotation.set(orbitPitch, orbitYaw, attrs.roll)
        scene.add(modelRoot)

        const renderFrame = () => {
          if (disposed || !renderer || !scene) return
          const w = Math.max(1, Math.round(host.clientWidth))
          const h = Math.max(1, Math.round(host.clientHeight))
          camera.aspect = w / h
          camera.updateProjectionMatrix()
          renderer.setSize(w, h, false)
          renderer.render(scene, camera)
          canvas.dispatchEvent(new Event('lifemap-model-frame'))
        }

        const fallback = resolveFallbackModelUrl(attrs.src)
        if (fallback.extraPitchDeg && attrs.pitch === 0) {
          orbitPitch += (fallback.extraPitchDeg * Math.PI) / 180
          modelRoot.rotation.set(orbitPitch, orbitYaw, attrs.roll)
        }

        const loader = new GLTFLoader()
        loader.setMeshoptDecoder(MeshoptDecoder)

        const gltf = await loader.loadAsync(fallback.url)
        if (disposed) return

        const content = gltf.scene
        content.traverse((obj) => {
          const mesh = obj as import('three').Mesh
          if (!mesh.isMesh) return
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
          const upgraded = mats.map((m) => {
            if (fallback.isSun && m) {
              const old = m as import('three').MeshStandardMaterial
              const corona = Boolean(old.transparent)
              const sunMat = new THREE.MeshBasicMaterial({
                map: old.emissiveMap ?? old.map,
                alphaMap: corona ? old.map : null,
                color: new THREE.Color(corona ? 0xffa030 : 0xffd080),
                transparent: corona,
                blending: corona ? THREE.AdditiveBlending : THREE.NormalBlending,
                depthWrite: !corona,
                side: corona ? THREE.DoubleSide : THREE.FrontSide,
              })
              old.dispose()
              return sunMat
            }
            if (m && (m as import('three').MeshBasicMaterial).isMeshBasicMaterial) {
              const basic = m as import('three').MeshBasicMaterial
              const std = new THREE.MeshStandardMaterial({
                color: basic.color.clone(),
                map: basic.map,
                roughness: 0.75,
                metalness: 0.08,
                transparent: basic.transparent,
                opacity: basic.opacity,
              })
              basic.dispose()
              return std
            }
            return m
          })
          mesh.material = Array.isArray(mesh.material) ? upgraded : upgraded[0]
        })

        content.updateMatrixWorld(true)
        const box = new THREE.Box3().setFromObject(content)
        const size = box.getSize(new THREE.Vector3())
        const center = box.getCenter(new THREE.Vector3())
        const maxDim = Math.max(size.x, size.y, size.z, 1e-4)

        // Fit inside the camera's visible frustum height at z = 0
        const visibleHeight = 2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.z
        const targetSpan = visibleHeight * attrs.fit
        const scale = targetSpan / maxDim
        content.scale.setScalar(scale)
        content.position.set(-center.x * scale, -center.y * scale, -center.z * scale)
        modelRoot.add(content)

        // A same-origin paper lens can light the actual loaded meshes. Keep
        // the preview and orbit controls independent of any particular host.
        const lifetime = new AbortController()
        const announce = () => canvas.dispatchEvent(new CustomEvent('lifemap-model-ready', {
          bubbles: true,
          detail: { THREE, RoomEnvironment, renderer, scene, camera, modelRoot, key, hemi, fill, renderFrame, signal: lifetime.signal },
        }))
        canvas.ownerDocument.addEventListener('lifemap-request-models', announce, { signal: lifetime.signal })
        cleanupListeners.push(() => lifetime.abort())
        announce()
        setStatus('ready')
        renderFrame()

        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => renderFrame())
          resizeObserver.observe(host)
        }

        const onPointerDown = (e: PointerEvent) => {
          dragActive = true
          lastX = e.clientX
          lastY = e.clientY
          canvas.setPointerCapture?.(e.pointerId)
          e.stopPropagation()
        }
        const onPointerMove = (e: PointerEvent) => {
          if (!dragActive || !modelRoot) return
          const dx = e.clientX - lastX
          const dy = e.clientY - lastY
          lastX = e.clientX
          lastY = e.clientY
          orbitYaw += dx * 0.01
          orbitPitch = clamp(orbitPitch + dy * 0.01, -Math.PI * 0.48, Math.PI * 0.48)
          modelRoot.rotation.set(orbitPitch, orbitYaw, attrs.roll)
          renderFrame()
        }
        const onPointerUp = (e: PointerEvent) => {
          dragActive = false
          canvas.releasePointerCapture?.(e.pointerId)
        }

        canvas.addEventListener('pointerdown', onPointerDown)
        canvas.addEventListener('pointermove', onPointerMove)
        canvas.addEventListener('pointerup', onPointerUp)
        canvas.addEventListener('pointercancel', onPointerUp)
        cleanupListeners.push(() => {
          canvas.removeEventListener('pointerdown', onPointerDown)
          canvas.removeEventListener('pointermove', onPointerMove)
          canvas.removeEventListener('pointerup', onPointerUp)
          canvas.removeEventListener('pointercancel', onPointerUp)
        })

        if (attrs.spin) {
          let prev = performance.now()
          const tick = (now: number) => {
            if (disposed) return
            const dt = Math.min((now - prev) / 1000, 0.1)
            prev = now
            if (!dragActive && modelRoot) {
              orbitYaw += dt * 0.45
              modelRoot.rotation.set(orbitPitch, orbitYaw, attrs.roll)
              renderFrame()
            }
            rafId = requestAnimationFrame(tick)
          }
          rafId = requestAnimationFrame(tick)
        }
      } catch (err) {
        if (disposed) return
        setStatus('error')
        setErrorMessage(err instanceof Error ? err.message : 'Failed to load 3D model')
      }
    }

    init()

    return () => {
      disposed = true
      if (rafId) cancelAnimationFrame(rafId)
      resizeObserver?.disconnect()
      cleanupListeners.forEach((fn) => fn())
      if (modelRoot) {
        modelRoot.traverse((obj) => {
          const mesh = obj as import('three').Mesh
          if (mesh.isMesh) {
            mesh.geometry?.dispose()
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
            mats.forEach((m) => m?.dispose())
          }
        })
      }
      renderer?.dispose()
    }
  }, [attrs.src, attrs.fit, attrs.yaw, attrs.pitch, attrs.roll, attrs.spin])

  return (
    <div
      ref={hostRef}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        borderRadius: 8,
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          display: 'block',
          width: '100%',
          height: '100%',
          cursor: 'grab',
        }}
      />
      {status === 'loading' && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 12,
            color: 'rgba(110, 108, 104, 0.85)',
            pointerEvents: 'none',
          }}
        >
          Loading 3D model…
        </div>
      )}
      {status === 'error' && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 12,
            fontSize: 12,
            color: '#9b3a3a',
            textAlign: 'center',
          }}
        >
          {errorMessage || 'Unable to load 3D model'}
        </div>
      )}
    </div>
  )
}

function detectBoard3DHost(editor: NodeViewProps['editor'], box: HTMLElement | null): boolean {
  if (box?.isConnected && box.closest('[data-board-3d-host]') != null) return true
  try {
    const editorDom = editor?.view?.dom
    if (editorDom instanceof Element && editorDom.closest('[data-board-3d-host]') != null) return true
  } catch {
    // editor.view may throw before initial mount
  }
  return false
}

const Model3DNodeView: React.FC<NodeViewProps> = (props) => {
  const { node, selected, updateAttributes, deleteNode } = props
  const attrs = sanitizeModel3DAttrs(node.attrs)
  const boxRef = useRef<HTMLDivElement>(null)
  const [isBoardHost, setIsBoardHost] = useState<boolean | null>(() =>
    detectBoard3DHost(props.editor, null) ? true : null,
  )
  const [draftSrc, setDraftSrc] = useState<string>(attrs.src)

  useEffect(() => {
    setDraftSrc(attrs.src)
  }, [attrs.src])

  useLayoutEffect(() => {
    setIsBoardHost(detectBoard3DHost(props.editor, boxRef.current))
  }, [props.editor])

  const applySrc = (nextSrc: string) => {
    const trimmed = nextSrc.trim()
    if (!trimmed) return
    updateAttributes({ src: trimmed })
  }

  const stopEvent = (e: React.SyntheticEvent) => {
    e.stopPropagation()
  }

  const isEmpty = !attrs.src

  return (
    <NodeViewWrapper data-type="model-3d" contentEditable={false}>
      <NodeOverlay
        nodeProps={props}
        nodeType="model3D"
        boxShadow="none"
        padding={0}
        backgroundColor="transparent"
        showGrip={selected}
        enableAuraGlow={false}
      >
        <div
          ref={boxRef}
          data-model-3d=""
          data-model-src={attrs.src}
          data-model-height={String(attrs.height)}
          data-model-fit={String(attrs.fit)}
          data-model-yaw={String(attrs.yaw)}
          data-model-pitch={String(attrs.pitch)}
          data-model-roll={String(attrs.roll)}
          data-model-standoff={String(attrs.standoff)}
          data-model-spin={attrs.spin ? 'true' : 'false'}
          style={{
            position: 'relative',
            width: '100%',
            height: `${attrs.height}px`,
            borderRadius: 10,
            outline: selected ? '1.5px dashed rgba(90, 120, 180, 0.55)' : 'none',
            outlineOffset: -2,
            backgroundColor: isEmpty ? 'rgba(0, 0, 0, 0.03)' : 'transparent',
            border: isEmpty ? '1px dashed rgba(0, 0, 0, 0.16)' : 'none',
            boxSizing: 'border-box',
            userSelect: 'none',
          }}
        >
          {isEmpty ? (
            <div
              onMouseDown={stopEvent}
              onClick={stopEvent}
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                padding: 12,
                fontFamily: 'system-ui, -apple-system, sans-serif',
                fontSize: 12,
                color: '#555',
              }}
            >
              <div style={{ fontWeight: 500 }}>3D Model</div>
              <div style={{ display: 'flex', gap: 6, width: '100%', maxWidth: 320 }}>
                <input
                  type="text"
                  value={draftSrc}
                  placeholder="/models-3d/mercury.glb"
                  onChange={(e) => setDraftSrc(e.target.value)}
                  onKeyDown={(e) => {
                    e.stopPropagation()
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      applySrc(draftSrc)
                    }
                  }}
                  style={{
                    flex: 1,
                    padding: '4px 8px',
                    borderRadius: 6,
                    border: '1px solid rgba(0,0,0,0.2)',
                    background: '#fff',
                    fontSize: 12,
                    outline: 'none',
                  }}
                />
                <button
                  type="button"
                  onClick={() => applySrc(draftSrc)}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 6,
                    border: '1px solid rgba(0,0,0,0.2)',
                    background: '#fff',
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  Load
                </button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'center' }}>
                {MODEL_3D_PRESETS.map((preset) => (
                  <button
                    key={preset.src}
                    type="button"
                    onClick={() => applySrc(preset.src)}
                    style={{
                      padding: '2px 7px',
                      borderRadius: 999,
                      border: '1px solid rgba(0,0,0,0.14)',
                      background: 'rgba(255,255,255,0.85)',
                      fontSize: 11,
                      cursor: 'pointer',
                    }}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          ) : isBoardHost === false ? (
            <Standalone3DViewport attrs={attrs} />
          ) : null}

          {!isEmpty && selected && (
            <div
              onMouseDown={stopEvent}
              onClick={stopEvent}
              style={{
                position: 'absolute',
                left: 8,
                right: 8,
                bottom: 8,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 6px',
                borderRadius: 8,
                background: 'rgba(255, 255, 255, 0.92)',
                border: '1px solid rgba(0, 0, 0, 0.14)',
                fontFamily: 'system-ui, -apple-system, sans-serif',
                fontSize: 11,
                zIndex: 2,
              }}
            >
              <input
                type="text"
                value={draftSrc}
                onChange={(e) => setDraftSrc(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation()
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    applySrc(draftSrc)
                  }
                }}
                onBlur={() => {
                  if (draftSrc.trim() && draftSrc.trim() !== attrs.src) applySrc(draftSrc)
                }}
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: '2px 6px',
                  borderRadius: 4,
                  border: '1px solid rgba(0,0,0,0.16)',
                  fontSize: 11,
                  background: '#fff',
                }}
              />
              <button
                type="button"
                onClick={() => updateAttributes({ spin: !attrs.spin })}
                style={{
                  padding: '2px 6px',
                  borderRadius: 4,
                  border: '1px solid rgba(0,0,0,0.16)',
                  background: attrs.spin ? '#e8f0fe' : '#fff',
                  fontSize: 11,
                  cursor: 'pointer',
                }}
              >
                {attrs.spin ? 'Spin: On' : 'Spin: Off'}
              </button>
              <button
                type="button"
                onClick={() => deleteNode()}
                style={{
                  padding: '2px 6px',
                  borderRadius: 4,
                  border: '1px solid rgba(180,50,50,0.28)',
                  background: '#fff',
                  color: '#9b3a3a',
                  fontSize: 11,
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

export const Model3DExtension = Node.create({
  name: 'model3D',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      src: {
        default: DEFAULT_MODEL_3D_ATTRS.src,
        parseHTML: (el) => el.getAttribute('data-model-src') ?? DEFAULT_MODEL_3D_ATTRS.src,
        renderHTML: (attrs) => ({ 'data-model-src': typeof attrs.src === 'string' ? attrs.src : '' }),
      },
      height: {
        default: DEFAULT_MODEL_3D_ATTRS.height,
        parseHTML: (el) => sanitizeModel3DAttrs({ height: el.getAttribute('data-model-height') }).height,
        renderHTML: (attrs) => ({ 'data-model-height': String(sanitizeModel3DAttrs(attrs).height) }),
      },
      fit: {
        default: DEFAULT_MODEL_3D_ATTRS.fit,
        parseHTML: (el) => sanitizeModel3DAttrs({ fit: el.getAttribute('data-model-fit') }).fit,
        renderHTML: (attrs) => ({ 'data-model-fit': String(sanitizeModel3DAttrs(attrs).fit) }),
      },
      yaw: {
        default: DEFAULT_MODEL_3D_ATTRS.yaw,
        parseHTML: (el) => sanitizeModel3DAttrs({ yaw: el.getAttribute('data-model-yaw') }).yaw,
        renderHTML: (attrs) => ({ 'data-model-yaw': String(sanitizeModel3DAttrs(attrs).yaw) }),
      },
      pitch: {
        default: DEFAULT_MODEL_3D_ATTRS.pitch,
        parseHTML: (el) => sanitizeModel3DAttrs({ pitch: el.getAttribute('data-model-pitch') }).pitch,
        renderHTML: (attrs) => ({ 'data-model-pitch': String(sanitizeModel3DAttrs(attrs).pitch) }),
      },
      roll: {
        default: DEFAULT_MODEL_3D_ATTRS.roll,
        parseHTML: (el) => sanitizeModel3DAttrs({ roll: el.getAttribute('data-model-roll') }).roll,
        renderHTML: (attrs) => ({ 'data-model-roll': String(sanitizeModel3DAttrs(attrs).roll) }),
      },
      standoff: {
        default: DEFAULT_MODEL_3D_ATTRS.standoff,
        parseHTML: (el) => sanitizeModel3DAttrs({ standoff: el.getAttribute('data-model-standoff') }).standoff,
        renderHTML: (attrs) => ({ 'data-model-standoff': String(sanitizeModel3DAttrs(attrs).standoff) }),
      },
      spin: {
        default: DEFAULT_MODEL_3D_ATTRS.spin,
        parseHTML: (el) => sanitizeModel3DAttrs({ spin: el.getAttribute('data-model-spin') }).spin,
        renderHTML: (attrs) => ({ 'data-model-spin': sanitizeModel3DAttrs(attrs).spin ? 'true' : 'false' }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="model-3d"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'model-3d',
        'data-model-3d': '',
      }),
    ]
  },

  addCommands() {
    return {
      insertModel3D:
        (options?: Partial<Model3DAttrs>) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: sanitizeModel3DAttrs(options),
          })
        },
    }
  },

  addNodeView() {
    return ReactNodeViewRenderer(Model3DNodeView)
  },
})

export default Model3DExtension
