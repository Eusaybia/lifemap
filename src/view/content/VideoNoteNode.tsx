'use client'

import { Node, type Editor } from '@tiptap/core'
import { ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { MediaView, mediaAttributes } from './MediaView'
import { storeRecord } from './local-media-storage'
import { queueUpload } from './videoTransfer'
import { insertActiveTimestamp } from './videoPlayback'
import { transcribeNewMemo } from './memo-transcription'

export function chooseVideo(editor: Editor) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'video/mp4,video/webm,video/quicktime,video/x-m4v'
  input.onchange = async () => {
    const file = input.files?.[0]
    if (!file || editor.isDestroyed) return
    if (!['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v'].includes(file.type) || !file.size || file.size > 2 ** 30) {
      window.alert('Choose an MP4, WebM, M4V or MOV video up to 1 GiB.')
      return
    }
    const videoId = crypto.randomUUID()
    try {
      await storeRecord('kairos-videos', videoId, file.slice(0, file.size, file.type), 'videos')
      await queueUpload(videoId)
    } catch {
      window.alert('Unable to save the video locally. Check available storage.')
      return
    }
    if (!editor.isDestroyed && editor.isEditable) {
      transcribeNewMemo(videoId, file)
      editor.chain().focus().insertContent({ type: 'videoNote', attrs: { videoId, label: file.name } }).run()
    }
  }
  input.click()
}

export const VideoNoteNode = Node.create({
  name: 'videoNote', inline: true, group: 'inline', atom: true, selectable: true,
  addAttributes() {
    return {
      ...mediaAttributes,
      videoId: { default: null, parseHTML: el => el.getAttribute('data-video-id'),
        renderHTML: attrs => ({ 'data-video-id': attrs.videoId }) },
      cloudUrl: { default: null, rendered: false },
      cloudKey: { default: null, rendered: false },
      label: { default: 'Video' }, lens: { default: 'tag' },
    }
  },
  parseHTML: () => [{ tag: 'span[data-type="video-note"][data-video-id]' }],
  renderHTML: ({ HTMLAttributes, node }) => ['span', { ...HTMLAttributes, 'data-type': 'video-note' }, node.attrs.label],
  addKeyboardShortcuts() {
    return { 'Mod-Shift-y': () => insertActiveTimestamp(this.editor) }
  },
  addNodeView() {
    return ReactNodeViewRenderer(MediaView, {
      stopEvent: ({ event }) => event.target instanceof Element &&
        !!event.target.closest('video,input,button,[role="button"],select') && !event.type.startsWith('drag') && event.type !== 'drop',
    })
  },
})
