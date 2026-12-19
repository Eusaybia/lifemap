import React from 'react'

type Lens = React.ComponentType<React.PropsWithChildren>
export const FlowMenuSkin = React.createContext<{
  bar: { className: string; 'data-note-menu-depth': number | undefined }
  Lens: Lens
} | null>(null)

// Only controls in the selection bubble inherit the skin, never the editor body.
export const FlowLens = React.createContext<Lens | null>(null)
