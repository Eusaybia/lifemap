// The editor owns the persisted vocabulary. A host can supply optics without
// bringing its renderer into standalone editors or the document schema.
export const textMaterials = [['default', 'Default'], ['glass', 'Glass']] as const

type Painter = (root: HTMLElement) => { update(): void; destroy(): void }
export let loadTextPainter: (() => Promise<Painter>) | undefined
export function registerTextPainter(load: () => Promise<Painter>) {
  loadTextPainter = load
}
