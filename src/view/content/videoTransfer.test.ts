import { afterEach, expect, it, vi } from 'vitest'
import { pending, queueUpload, uploadMedia } from './videoTransfer'

vi.mock('./local-media-storage', () => {
  const entries = new Map()
  return {
    storeRecord: async (_db: string, key: string, value: boolean) => { entries.set(key, value) },
    readRecord: async (_db: string, key: string) => entries.get(key),
  }
})
afterEach(() => { vi.unstubAllGlobals() })

it.each(['voice-note:123-abc', 'cc6efa3d-9912-4f35-a167-fb705fd024e1'])('retries only pending media and shares the transfer for %s', async id => {
  const audio = id.startsWith('voice-note:')
  const blob = new Blob(['fixture'], { type: audio ? 'audio/webm;codecs=opus' : 'video/mp4' })
  const session = () => Response.json({ url: 'https://storage.test/session' })
  const request = vi.fn().mockResolvedValueOnce(session()).mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(session()).mockResolvedValueOnce(new Response(null, { status: 200 }))
  vi.stubGlobal('fetch', request)
  expect(await pending(id)).toBeFalsy()
  await queueUpload(id)
  const job = uploadMedia(id, blob)
  expect(uploadMedia(id, blob)).toBe(job)
  await expect(job).rejects.toThrow('Upload failed')
  expect(await pending(id)).toBe(true)
  await uploadMedia(id, blob)
  expect(await pending(id)).toBe(false)
  expect(request).toHaveBeenCalledTimes(4)
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ type: audio ? 'audio/webm' : 'video/mp4', size: 7 })
  expect(request.mock.calls[3][1]).toMatchObject({ credentials: 'omit', method: 'PUT', headers: { 'Content-Range': 'bytes 0-6/7' } })
})
