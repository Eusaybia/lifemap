import HighlightJs from "highlight.js/lib/core"
import type { Emitter, HLJSOptions, LanguageFn } from "highlight.js"

type HastText = { type: "text"; value: string }
type HastElement = {
  type: "element"
  tagName: "span"
  properties: { className: string[] }
  children: Array<HastText | HastElement>
}
type HastRoot = {
  type: "root"
  children: Array<HastText | HastElement>
  data: { language: string | undefined; relevance: number }
}

class HastEmitter implements Emitter {
  options: HLJSOptions
  root: HastRoot
  stack: Array<HastRoot | HastElement>

  constructor(options: HLJSOptions) {
    this.options = options
    this.root = {
      type: "root",
      children: [],
      data: { language: undefined, relevance: 0 },
    }
    this.stack = [this.root]
  }

  addText(value: string) {
    if (value === "") return
    const current = this.stack[this.stack.length - 1]
    const tail = current.children[current.children.length - 1]
    if (tail && tail.type === "text") {
      tail.value += value
    } else {
      current.children.push({ type: "text", value })
    }
  }

  startScope(rawName: unknown) {
    this.openNode(String(rawName))
  }

  endScope() {
    this.closeNode()
  }

  __addSublanguage(other: HastEmitter, name: string) {
    const current = this.stack[this.stack.length - 1]
    const results = other.root.children
    if (name) {
      current.children.push({
        type: "element",
        tagName: "span",
        properties: { className: [name] },
        children: results,
      })
    } else {
      current.children.push(...results)
    }
  }

  openNode(name: string) {
    const prefix = this.options.classPrefix ?? "hljs-"
    const className = name.split(".").map((part, i) => (i ? part + "_".repeat(i) : prefix + part))
    const current = this.stack[this.stack.length - 1]
    const child: HastElement = {
      type: "element",
      tagName: "span",
      properties: { className },
      children: [],
    }
    current.children.push(child)
    this.stack.push(child)
  }

  closeNode() {
    this.stack.pop()
  }

  finalize() {}
  toHTML() {
    return ""
  }
}

/**
 * Lightweight lowlight-compatible wrapper built directly on highlight.js/lib/core.
 * Avoids importing lowlight's root index which statically re-exports all ~190
 * highlight.js language grammars (~4.4 MB in dev bundles).
 */
export function createCoreLowlight(grammars?: Record<string, LanguageFn>) {
  const high = HighlightJs.newInstance()

  function register(nameOrMap: string | Record<string, LanguageFn>, grammar?: LanguageFn) {
    if (typeof nameOrMap === "string") {
      if (grammar) high.registerLanguage(nameOrMap, grammar)
    } else {
      for (const [name, fn] of Object.entries(nameOrMap)) {
        high.registerLanguage(name, fn)
      }
    }
  }

  function highlight(language: string, value: string, options?: { prefix?: string | null }): HastRoot {
    const prefix = options?.prefix ?? "hljs-"
    high.configure({ __emitter: HastEmitter as unknown as HLJSOptions['__emitter'], classPrefix: prefix })
    const result = high.highlight(value, { ignoreIllegals: true, language })
    const emitter = (result as unknown as { _emitter: HastEmitter })._emitter
    emitter.root.data.language = result.language
    emitter.root.data.relevance = result.relevance
    return emitter.root
  }

  function highlightAuto(value: string, options?: { prefix?: string | null; subset?: string[] }): HastRoot {
    const subset = options?.subset || high.listLanguages()
    let relevance = 0
    let best: HastRoot | undefined
    for (const lang of subset) {
      if (!high.getLanguage(lang)) continue
      const current = highlight(lang, value, options)
      if (current.data.relevance > relevance) {
        relevance = current.data.relevance
        best = current
      }
    }
    return best || { type: "root", children: [], data: { language: undefined, relevance } }
  }

  function listLanguages(): string[] {
    return high.listLanguages()
  }

  function registered(aliasOrName: string): boolean {
    return Boolean(high.getLanguage(aliasOrName))
  }

  if (grammars) register(grammars)

  return {
    highlight,
    highlightAuto,
    listLanguages,
    register,
    registerLanguage: (name: string, grammar: LanguageFn) => high.registerLanguage(name, grammar),
    registered,
  }
}
