import { lazy, Suspense, useId, useState } from 'react'
import { Confirm, Modal, useToast } from '../../components/ui'

// Keep an unsaved editor mounted if a chunk fetch fails after a deployment.
const MarkdownArticle = lazy(() => import('./MarkdownArticle').catch(() => ({
  default: ({ body }: { body: string }) => <div className="trip-markdown">
    <p className="muted">Markdown unavailable. Showing source.</p>
    <p>{body}</p>
  </div>,
})))

export function Article({ body, preview }: { body: string; preview?: boolean }) {
  return <Suspense fallback={<span className="muted" role="status">Loading Markdown…</span>}>
    <MarkdownArticle body={body} preview={preview} />
  </Suspense>
}

interface WritingEditorProps {
  title: string
  children: React.ReactNode
  body: string
  onChange: (body: string) => void
  dirty: boolean
  disabled: boolean
  saveLabel: string
  save: () => Promise<void>
  close: () => void
  onDelete?: () => void
  autoFocus?: boolean
}

export function WritingEditor({ title, children, body, onChange,
  dirty, disabled, saveLabel, save, close, onDelete, autoFocus }: WritingEditorProps) {
  const { toast } = useToast()
  const formId = useId()
  const [preview, show] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [discard, confirm] = useState(false)
  function cancel() {
    if (busy) return
    if (dirty) confirm(true)
    else close()
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (disabled || busy) return
    setBusy(true)
    try {
      await save()
      toast('Saved')
    } catch (e) {
      fail((e as Error).message)
      setBusy(false)
    }
  }
  return <>
    <Modal title={title} size="lg" className="note-editor" onClose={cancel} footer={<>
      {onDelete && <>
        <button type="button" className="btn ghost danger-text" disabled={busy} onClick={onDelete}>Delete</button>
        <span className="spacer" />
      </>}
      <button type="button" className="btn" disabled={busy} onClick={cancel}>Cancel</button>
      <button type="submit" form={formId} className="btn primary" disabled={disabled || busy}>{saveLabel}</button>
    </>}>
      <form id={formId} onSubmit={submit}>
        <div className="grid" style={{ gap: 14 }}>{children}</div>
        <div className="tabs sub">
          <button type="button" aria-pressed={!preview} className={!preview ? 'active' : ''} onClick={() => show(false)}>Write</button>
          <button type="button" aria-pressed={preview} className={preview ? 'active' : ''} onClick={() => show(true)}>Preview</button>
        </div>
        {preview ? <Article body={body} preview /> :
          <textarea className="note-source" aria-label="Markdown" placeholder="Write in Markdown…"
            autoFocus={autoFocus} value={body} onChange={e => onChange(e.target.value)} />}
        {error && <div role="alert" className="danger-text">{error}</div>}
      </form>
    </Modal>
    {discard && <Confirm title="Discard changes?" message="Your edits will be lost." confirmLabel="Discard" onConfirm={close} onCancel={() => confirm(false)} />}
  </>
}
