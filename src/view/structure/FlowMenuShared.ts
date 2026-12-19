'use client'

import React from "react"
import type { Editor } from "@tiptap/react"

export const flowMenuStyle = (allowScroll: boolean = true): React.CSSProperties => {
  return {
    boxSizing: "border-box",
    flexShrink: 0,
    width: "max-content",
    height: "fit-content",
    display: "flex",
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    padding: "5px 15px 5px 15px",
    boxShadow:
      "0px 0.6021873017743928px 3.010936508871964px -0.9166666666666666px rgba(0, 0, 0, 0.14), 0px 2.288533303243457px 11.442666516217285px -1.8333333333333333px rgba(0, 0, 0, 0.13178), 0px 10px 50px -2.75px rgba(0, 0, 0, 0.1125)",
    backgroundColor: `rgba(217, 217, 217, 0.20)`,
    backdropFilter: `blur(12px)`,
    overflow: allowScroll ? "scroll" : "visible",
    zIndex: 1000,
    alignContent: "center",
    flexWrap: "nowrap",
    gap: "10px",
    borderRadius: "10px",
    border: "1px solid var(--Light_Grey, rgba(221,221,221,0.75))",
  }
}

export const ConvertNotesContext = React.createContext<((editor: Editor) => void) | null>(null)
