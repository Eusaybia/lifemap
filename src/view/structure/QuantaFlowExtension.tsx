'use client'

import React, { Suspense } from "react";
import { Node as TiptapNode, NodeViewProps, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";

const QuantaFlowNodeViewLazy = React.lazy(() => import("./QuantaFlowNodeView"));

const LazyQuantaFlowNodeView = (props: NodeViewProps) => (
  <Suspense fallback={<NodeViewWrapper as="div" style={{ minHeight: props.node.attrs.height || 400 }} />}>
    <QuantaFlowNodeViewLazy {...props} />
  </Suspense>
);

const generateGraphId = () => `graph-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

export const QuantaFlowExtension = TiptapNode.create({
  name: "quantaFlow",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      graphId: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-graph-id'),
        renderHTML: (attributes) => ({
          'data-graph-id': attributes.graphId,
        }),
      },
      height: {
        default: 700,
        parseHTML: (element) => parseInt(element.getAttribute('data-height') || '700'),
        renderHTML: (attributes) => ({
          'data-height': attributes.height,
        }),
      },
      nodes: {
        default: '[]',
        parseHTML: (element) => element.getAttribute('data-nodes'),
        renderHTML: (attributes) => ({
          'data-nodes': attributes.nodes,
        }),
      },
      edges: {
        default: '[]',
        parseHTML: (element) => element.getAttribute('data-edges'),
        renderHTML: (attributes) => ({
          'data-edges': attributes.edges,
        }),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-type="quanta-flow"]',
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'quanta-flow' }), '📊 2D Temporal Graph'];
  },

  addNodeView() {
    return ReactNodeViewRenderer(LazyQuantaFlowNodeView);
  },

  addCommands() {
    return {
      insertQuantaFlow:
        (attrs?: { height?: number }) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: {
              graphId: generateGraphId(),
              height: attrs?.height || 400,
              nodes: '[]',
              edges: '[]',
            },
          });
        },
    };
  },
});
