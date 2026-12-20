import { readRecord, storeRecord } from './local-media-storage'
import { getLocalAudioBlob, storeLocalAudio } from './voice-note-storage'
import { fetchCloudVideo } from './cloudVideo'
import { playbackUrl } from './videoTransfer'
import { decodeStream } from './memo-transcription'

export const localMedia = (id: string, audio: boolean) =>
  audio ? getLocalAudioBlob(id) : readRecord<Blob>('kairos-videos', id, 'videos')

const loading = new Map<string, Promise<Blob>>()
export function mediaSource(id: string, audio: boolean, remote?: string, cloud?: string, key?: string) {
  const current = loading.get(id)
  if (current) return current
  async function resolve() {
    const cached = await localMedia(id, audio).catch(() => null)
    if (cached) return cached
    const url = remote || playbackUrl(id)
    let blob: Blob
    try {
      if (cloud && key && (!id.startsWith('taiji-') || !(await fetch(url, { method: 'HEAD' })).ok)) throw Error()
      const response = await fetch(url, { credentials: remote ? 'omit' : 'same-origin' })
      if (!response.ok) throw Error()
      blob = await response.blob()
      if (!blob.size || blob.type.includes('text/html')) throw Error()
    } catch {
      if (!cloud || !key) throw Error('Media unavailable')
      blob = await fetchCloudVideo(cloud, key, new AbortController().signal)
    }
    await (audio ? storeLocalAudio(id, blob) : storeRecord('kairos-videos', id, blob, 'videos')).catch(() => {})
    return blob
  }
  const task = resolve().finally(() => loading.delete(id))
  loading.set(id, task)
  return task
}

export async function waveform(id: string, blob: Blob) {
  const cache = 'kairos-media-peaks'
  const saved = await readRecord<number[]>(cache, id).catch(() => null)
  if (saved) return saved
  const buffer = await decodeStream(id, blob)
  const peaks = Array<number>(280).fill(0)
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const samples = buffer.getChannelData(c)
    for (let i = 0; i < samples.length; i++) {
      const index = Math.floor(i * peaks.length / samples.length)
      peaks[index] = Math.max(peaks[index], Math.abs(samples[i]))
    }
  }
  const max = Math.max(0.001, ...peaks)
  const normalized = peaks.map(value => value / max)
  void storeRecord(cache, id, normalized).catch(() => {})
  return normalized
}
