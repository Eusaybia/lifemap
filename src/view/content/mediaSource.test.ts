import { afterEach, expect, it, vi } from 'vitest'
import { mediaSource } from './mediaSource'
import { fetchCloudVideo } from './cloudVideo'
import { storeRecord } from './local-media-storage'

vi.mock('./cloudVideo', () => ({ fetchCloudVideo: vi.fn() }))
vi.mock('./local-media-storage', () => ({ readRecord: async () => null, storeRecord: vi.fn(async () => {}) }))
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks() })

it.each([404, 503, 200])('migrated video checks private storage and retains encrypted fallback (%s)', async status => {
  const id = 'taiji-' + 'a'.repeat(64)
  const blob = new Blob(['fixture'], { type: 'video/mp4' })
  const request = vi.fn().mockResolvedValueOnce(new Response(null, { status })).mockResolvedValueOnce(new Response(blob))
  vi.stubGlobal('fetch', request)
  vi.mocked(fetchCloudVideo).mockResolvedValue(blob)
  const src = await mediaSource(id, false, undefined, 'https://example.test/encrypted', 'test')
  expect(request).toHaveBeenCalledWith('/api/lifemap/videos?id=' + id, { method: 'HEAD' })
  expect(fetchCloudVideo).toHaveBeenCalledTimes(status === 200 ? 0 : 1)
  expect(storeRecord).toHaveBeenCalledWith('kairos-videos', id, src, 'videos')
  expect(await src.text()).toBe('fixture')
})
