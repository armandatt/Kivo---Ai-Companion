'use client'

// Files kept with a note, on the note's page (Dec 2026). Under each file's
// card in the reader: what Kio read from it, and what to do with it:
//   View text        what a Word file, a deck or a PDF says, as text
//   Turn into notes  Nova writes study notes from it (Explain into my notes)
//   Read with Nova   a scan or a photo: one Nova credit, said before
// The file itself only ever downloads: nothing in it runs in Kio.

import { useCallback, useEffect, useState } from 'react'
import { FileText, Loader2, ScanText, Sparkles, X } from 'lucide-react'
import { NovaMarkdown } from '../markdown/nova-markdown'
import { listNoteFiles, noteFileText, readNoteFileWithNova, type NoteFile } from './notes-api'

export function useNoteFiles(noteId: string | null) {
  const [files, setFiles] = useState<NoteFile[]>([])
  const reload = useCallback(() => { if (noteId) void listNoteFiles(noteId).then(setFiles) }, [noteId])
  useEffect(() => { setFiles([]); reload() }, [reload])
  return { files, reload }
}

const chip = 'inline-flex items-center gap-1.5 rounded-full border border-white/12 px-2.5 py-1 text-[11px] font-medium text-foreground/75 transition-colors hover:border-white/25 hover:text-foreground disabled:opacity-50'

export function FileActionsBar({ file, onView, onTurnInto, onRead }: {
  file: NoteFile | undefined
  onView: () => void
  onTurnInto: () => void
  onRead: () => Promise<string | null>
}) {
  const [reading, setReading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  if (!file) return null
  const read = async () => { setReading(true); setMessage(null); const problem = await onRead(); setReading(false); if (problem) setMessage(problem) }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5" data-file-actions={file.textStatus}>
      {file.textStatus === 'extracted' && <>
        <button type="button" className={chip} onClick={onView} data-file-view><FileText className="size-3" /> View text</button>
        <button type="button" className={chip} onClick={onTurnInto} data-file-turn><Sparkles className="size-3" /> Turn into notes</button>
        <span className="text-[11px] text-subtle">{file.pages ? `${file.pages} ${file.mimeType.includes('presentation') ? 'slides' : 'pages'} · ` : ''}text read, so Nova can use it</span>
      </>}
      {file.textStatus === 'needs_ocr' && <>
        <button type="button" className={chip} onClick={() => void read()} disabled={reading} data-file-read>
          {reading ? <Loader2 className="size-3 animate-spin" /> : <ScanText className="size-3" />} Read with Nova
        </button>
        <span className="text-[11px] text-subtle">A scan or a photo: Nova reads it once. Uses 1 Nova credit.</span>
      </>}
      {(file.textStatus === 'failed' || file.textStatus === 'none') && <span className="text-[11px] text-subtle">Kio couldn’t read text from this file. It’s kept as it is.</span>}
      {message && <span role="alert" className="text-[11px] text-red-400">{message}</span>}
    </div>
  )
}

export function FileTextDialog({ file, onClose }: { file: NoteFile; onClose: () => void }) {
  const [text, setText] = useState<string | null>(null)
  useEffect(() => { void noteFileText(file.id).then(r => setText(r?.text ?? '')) }, [file.id])
  return (
    <div className="fixed inset-0 z-60 flex justify-end bg-black/40" role="dialog" aria-modal aria-label={`Text of ${file.fileName}`} data-file-text>
      <div className="flex h-full w-full max-w-2xl flex-col bg-background shadow-2xl">
        <header className="flex items-center gap-2 border-b border-white/8 px-5 py-3">
          <FileText aria-hidden className="size-4 text-keppel-300" />
          <p className="min-w-0 flex-1 truncate text-sm font-semibold">{file.fileName}</p>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1.5 text-foreground/60 hover:text-foreground"><X className="size-4" /></button>
        </header>
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {text === null ? <p className="flex items-center gap-2 text-sm text-foreground/60"><Loader2 className="size-4 animate-spin" /> Loading…</p>
            : text ? <NovaMarkdown text={file.mimeType === 'text/csv' ? '```csv\n' + text + '\n```' : text} />
            : <p className="text-sm text-foreground/60">No text has been read from this file.</p>}
        </div>
      </div>
    </div>
  )
}

export { readNoteFileWithNova }

// A HEIC photo (iPhone), turned into a JPEG where the browser can draw it
// (Safari), so it goes in as an ordinary note image; null where it can't.
export async function heicAsJpeg(file: File): Promise<File | null> {
  if (!(file.type === 'image/heic' || file.name.toLowerCase().endsWith('.heic')) || typeof createImageBitmap !== 'function') return null
  try {
    const bitmap = await createImageBitmap(file)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width; canvas.height = bitmap.height
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
    const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', 0.88))
    return blob ? new File([blob], file.name.replace(/\.heic$/i, '.jpg'), { type: 'image/jpeg' }) : null
  } catch { return null }
}
