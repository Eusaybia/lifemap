// Keep the existing % picker payload, including the emoji in the visible
// label. A typed short form can still point at the canonical full name.
export function personAttributes(name: string, written = name) {
  const canonical = name.trim().replace(/\s+/g, ' ')
  const slug = canonical.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'person'
  return { id: 'person:custom-' + slug, label: '👤 ' + written, 'data-name': canonical }
}
