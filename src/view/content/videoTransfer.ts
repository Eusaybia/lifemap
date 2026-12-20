import { readRecord, storeRecord } from './local-media-storage'

export const playbackUrl = (id: string) => '/api/lifemap/videos?id=' + encodeURIComponent(id)
const transfers = new Map<string, Promise<void>>()
const queue = 'kairos-video-uploads'
export const pending = (id: string) => readRecord<boolean>(queue, id, 'pending')
export const queueUpload = (id: string) => storeRecord(queue, id, true, 'pending')

async function send(id: string, blob: Blob) {
  const type = blob.type.split(';')[0].trim().toLowerCase()
  const response = await fetch(playbackUrl(id), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, size: blob.size }),
  })
  if (!response.ok) throw new Error(response.status === 401 ? 'Sign in to upload' : 'Upload unavailable')
  const { url } = await response.json()
  // Session URLs are bearer credentials. Keep them in memory only.
  const chunkSize = 8 * 1024 * 1024
  let offset = 0
  while (offset < blob.size) {
    const end = Math.min(offset + chunkSize, blob.size)
    const part = await fetch(url, {
      method: 'PUT', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': type, 'Content-Range': `bytes ${offset}-${end - 1}/${blob.size}` },
      body: blob.slice(offset, end),
    })
    if (part.status === 412) {
      // An earlier attempt may have completed before its response reached us.
      const existing = await fetch(playbackUrl(id), { headers: { Range: 'bytes=0-0' } })
      if (existing.status === 206 && existing.headers.get('Content-Range')?.endsWith('/' + blob.size)) break
    }
    if (part.ok && end === blob.size) break
    if (part.status !== 308 || end === blob.size) throw new Error('Upload failed')
    offset = end
  }
  await storeRecord(queue, id, false, 'pending')
}

export function uploadMedia(id: string, blob: Blob) {
  const active = transfers.get(id)
  if (active) return active
  const task = send(id, blob).finally(() => transfers.delete(id))
  transfers.set(id, task)
  return task
}
