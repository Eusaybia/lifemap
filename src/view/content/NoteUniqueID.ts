import UniqueID from '@tiptap/extension-unique-id'

// The stock onCreate backfills missing ids by changing the document. Keep
// the normal id generation on edits, but never migrate a saved Y.Doc on open.
export const NoteUniqueID = UniqueID.extend({
  onCreate() {
    if (!this.editor.extensionManager.extensions.some(extension => extension.name === 'collaboration')) {
      this.parent?.()
    }
  },
})
