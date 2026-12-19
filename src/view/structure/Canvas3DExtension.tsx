"use client"

import React, { Suspense } from "react"
import { Node as TipTapNode } from "@tiptap/core"
import { NodeViewWrapper, ReactNodeViewRenderer, NodeViewProps } from "@tiptap/react"

type Canvas3DLenses = "identity" | "private"

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    canvas3D: {
      insertCanvas3D: () => ReturnType
      setCanvas3DLens: (options: { lens: Canvas3DLenses }) => ReturnType
    }
  }
}

const Canvas3DNodeViewLazy = React.lazy(() => import("./Canvas3DNodeView"))

const LazyCanvas3DNodeView = (props: NodeViewProps) => (
  <Suspense fallback={<NodeViewWrapper as="div" />}>
    <Canvas3DNodeViewLazy {...props} />
  </Suspense>
)

export const Canvas3DExtension = TipTapNode.create({
  name: "canvas3D",
  group: "block",
  inline: false,
  selectable: true,
  draggable: true,
  atom: true,

  addAttributes() {
    return {
      nodeId: {
        default: null,
      },
      lens: {
        default: "identity" as Canvas3DLenses,
      },
      // ARCHITECTURE DECISION: Store React Flow nodes/edges as JSON strings
      // so they persist with the TipTap document and survive page reloads.
      flowNodes: {
        default: "[]",
      },
      flowEdges: {
        default: "[]",
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="canvas-3d"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", { ...HTMLAttributes, "data-type": "canvas-3d" }, 0]
  },

  addNodeView() {
    return ReactNodeViewRenderer(LazyCanvas3DNodeView)
  },

  addCommands() {
    return {
      insertCanvas3D:
        () =>
        ({ chain }) => {
          return chain()
            .insertContent({
              type: this.name,
            })
            .run()
        },
      setCanvas3DLens:
        (attributes: { lens: Canvas3DLenses }) =>
        ({ state, dispatch }) => {
          const { selection } = state
          const pos = selection.$from.pos
          const node = state.doc.nodeAt(pos)

          if (node && node.type.name === "canvas3D" && dispatch) {
            const tr = state.tr.setNodeMarkup(pos, null, {
              ...node.attrs,
              lens: attributes.lens,
            })
            dispatch(tr)
            return true
          }
          return false
        },
    }
  },
})

export default Canvas3DExtension
