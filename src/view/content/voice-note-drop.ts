import { queueUpload } from './videoTransfer'
import { transcribeNewMemo } from './memo-transcription'
import type { Editor } from '@tiptap/core'
import { Plugin, type Transaction } from '@tiptap/pm/state'
import { storeLocalAudio } from './voice-note-storage'

function droppedFiles(data: DataTransfer): File[] {
  if (data.files.length) return Array.from(data.files)
  // Native drag sources may expose the promised file only through an item.
  return Array.from(data.items).flatMap(item => {
    const file = item.kind === 'file' && item.getAsFile()
    return file ? [file] : []
  })
}

function isAudio(file: File) {
  return file.type.startsWith('audio/') || /\.m4a$/i.test(file.name)
}

async function saveMemo(file: File) {
  // Snapshot temporary OS files while readable. Keep the encoded bytes intact
  // and queue only this explicit import.
  const type = /\.m4a$/i.test(file.name) ? 'audio/mp4' : file.type
  const blob = new Blob([await file.arrayBuffer()], { type })
  const audio = new Audio()
  const url = URL.createObjectURL(blob)
  try {
    await new Promise<void>((resolve, reject) => {
      audio.preload = 'metadata'
      audio.onloadedmetadata = () => resolve()
      audio.onerror = () => reject(new Error('Unsupported recording'))
      audio.src = url
    })
    const audioId = 'voice-note:' + crypto.randomUUID()
    await storeLocalAudio(audioId, blob)
    await queueUpload(audioId)
    return {
      id: audioId, audioId, status: 'recorded',
      duration: Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0,
    }
  } finally {
    URL.revokeObjectURL(url)
  }
}

function insertAudio(editor: Editor, memos: File[], position: number, newLine = false) {
  const view = editor.view
  // Keep the original editor and map through edits while IndexedDB commits.
  let anchor = editor.utils.createMappablePosition(position)
  const track = ({ transaction }: { transaction: Transaction }) => {
    anchor = editor.utils.getUpdatedPosition(anchor, transaction).position
  }
  editor.on('transaction', track)
  void Promise.all(memos.map(saveMemo)).then(records => {
    if (editor.isDestroyed || view.isDestroyed || !view.editable || editor.view !== view) return
    const nodes = records.map(attrs => view.state.schema.nodes.voiceNote.create(attrs))
    const content = newLine ? view.state.schema.nodes.paragraph.create(null, nodes) : nodes
    view.dispatch(view.state.tr.insert(anchor.position, content))
    for (const record of records) transcribeNewMemo(record.audioId)
  }).catch(error => {
    console.warn('Could not import local audio', error)
    if (!view.isDestroyed) window.alert('Could not save this audio. Check the file format and available local storage.')
  }).finally(() => editor.off('transaction', track))
}

export function chooseAudio(editor: Editor) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'audio/*,.m4a'
  input.onchange = () => {
    const file = input.files?.[0]
    if (file && !editor.isDestroyed && editor.isEditable) {
      insertAudio(editor, [file], editor.state.selection.from)
    }
  }
  input.click()
}

export function voiceNoteDrop(editor: Editor) {
  return new Plugin({
    view(view) {
      // The blank paper below a short note sits outside ProseMirror.
      const doc = view.dom.ownerDocument
      const onPaper = (event: DragEvent) => {
        const paper = view.dom.closest<HTMLElement>('.lifemap-q-page')
        if (!paper) return
        const target = event.target
        const data = event.dataTransfer
        if (!data || event.defaultPrevented || !view.editable || !(target instanceof HTMLElement) ||
            target.closest('.lifemap-q-page') !== paper || target.closest('.ProseMirror,button,input,textarea,a,[role="button"]') ||
            !view.dom.getClientRects().length || event.clientY < view.dom.getBoundingClientRect().bottom ||
            paper.querySelector('[data-editor-note] .ProseMirror') !== view.dom) return
        if (event.type === 'dragover') {
          if (data.types.includes('Files')) event.preventDefault()
          return
        }
        const files = droppedFiles(data)
        if (!files.length || !files.every(isAudio)) return
        event.preventDefault()
        insertAudio(editor, files, view.state.doc.content.size, true)
      }
      doc.addEventListener('dragover', onPaper)
      doc.addEventListener('drop', onPaper)
      return { destroy() {
        doc.removeEventListener('dragover', onPaper)
        doc.removeEventListener('drop', onPaper)
      } }
    },
    props: {
      handleDOMEvents: {
        drop(view, event) {
          if (!view.editable || !event.dataTransfer || view.dragging) return false
          const files = droppedFiles(event.dataTransfer)
          const memos = files.filter(isAudio)
          if (!memos.length) return false
          const hit = view.posAtCoords({ left: event.clientX, top: event.clientY })
          if (!hit) return false

          insertAudio(editor, memos, hit.pos)

          // Mixed drops still need the editor's other file handlers.
          if (memos.length !== files.length) return false
          event.preventDefault()
          return true
        },
      },
    },
  })
}
