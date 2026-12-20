// The Blob store holds ciphertext only. Keep the per-file capability inside the note.
export async function fetchCloudVideo(url: string, key: string, signal: AbortSignal) {
  const target = new URL(url)
  if (target.protocol !== 'https:' || !target.hostname.endsWith('.public.blob.vercel-storage.com')) {
    throw new Error('Unsupported video store')
  }
  const secret = await crypto.subtle.importKey('raw', Uint8Array.from(atob(key), c => c.charCodeAt(0)),
    'AES-GCM', false, ['decrypt'])
  const response = await fetch(target, { signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' })
  if (!response.ok) throw new Error('Video unavailable')
  const bytes = new Uint8Array(await response.arrayBuffer())
  const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, secret, bytes.subarray(12))
  return new Blob([data], { type: 'video/mp4' })
}
