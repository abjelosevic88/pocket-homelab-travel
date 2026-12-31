import { useId, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Card, Confirm, Empty, Field, Modal, useToast } from '../../components/ui'
import { Icon } from '../../components/icons'
import { api, V1 } from '../../lib/api'
import type { TripNote } from '../../lib/types'
import { useSortDrag } from './useSortDrag'
import { useReorder } from './useReorder'
import { useTrip } from './ctx'

function Article({ body }: { body: string }) {
  return <article className="trip-markdown">
    <Markdown remarkPlugins={[remarkGfm]} skipHtml disallowedElements={['img']}>{body}</Markdown>
  </article>
}

function NoteLink({ note, current, index, move, select }: {
  note: TripNote; current: boolean; index: number; move?: (to: number) => void; select: () => void
}) {
  const drag = useSortDrag(index, move)
  return <button type="button" className="note-link" {...drag} aria-current={current}
    title={move ? note.title + ' · Drag to reorder' : note.title} onClick={select}>
    <Icon name="file" size={16} />
    <span>{note.title}</span>
  </button>
}

export function Notes() {
  const { ov, trip, canEdit, patch } = useTrip()
  const { toast } = useToast()
  const notes = ov.notes ?? []
  const [selected, select] = useState<number>()
  const note = notes.find(n => n.id === selected) ?? notes[0]
  const [draft, edit] = useState<TripNote>()
  const [deleting, remove] = useState<TripNote>()
  const base = V1 + '/trips/' + trip.id + '/notes'

  const { move, announcement, saving } = useReorder(base, notes, notes, ordered => {
    select(note?.id)
    patch({ notes: ordered })
  }, n => n.title)

  async function deleteNote() {
    if (!deleting) return
    try {
      await api.del(base + '/' + deleting.id)
      patch({ notes: notes.filter(n => n.id !== deleting.id) })
      remove(undefined)
    } catch (e) { toast((e as Error).message, 'err') }
  }

  function saved(n: TripNote) {
    patch({ notes: draft?.id ? notes.map(x => x.id === n.id ? n : x) : [n, ...notes] })
    select(n.id)
    edit(undefined)
  }

  return <>
    <span className="sr-only" role="status">{announcement}</span>
    <div className="toolbar">
      <span className="muted">{notes.length === 1 ? '1 note' : notes.length + ' notes'}</span>
      <span className="spacer" />
      {canEdit && <button type="button" disabled={saving} className="btn primary sm" onClick={() => edit({ id: 0, revision: 0, title: '', body: '' })}>
        <Icon name="plus" size={14} />New note
      </button>}
    </div>
    {!note ? <Empty icon="edit" title="No notes yet">Keep route ideas, comparisons and travel tips here. Notes support Markdown.</Empty> :
      <div className="trip-notes">
        <nav data-sortable aria-label="Trip notes">
          {notes.map((n, index) => (
            <NoteLink key={n.id} note={n} current={n.id === note.id} index={index}
              move={move?.(index)} select={() => select(n.id)} />
          ))}
        </nav>
        <Card title={note.title} actions={canEdit && <>
          <button type="button" disabled={saving} className="btn sm" onClick={() => edit(note)}><Icon name="edit" size={14} />Edit</button>
          <button type="button" disabled={saving} className="icon-btn danger-text" aria-label="Delete note" title="Delete note" onClick={() => remove(note)}><Icon name="trash" size={15} /></button>
        </>}>
          <Article body={note.body} />
        </Card>
      </div>}
    {draft && <NoteEditor initial={draft} base={base} canSave={canEdit} onSaved={saved} close={() => edit(undefined)} />}
    {deleting && <Confirm title="Delete note?" message={deleting.title} confirmLabel="Delete" onCancel={() => remove(undefined)} onConfirm={deleteNote} />}
  </>
}

function NoteEditor({ initial, base, canSave, onSaved, close }: {
  initial: TripNote; base: string; canSave: boolean; onSaved: (n: TripNote) => void; close: () => void
}) {
  const formId = useId()
  const [title, setTitle] = useState(initial.title)
  const [body, setBody] = useState(initial.body)
  const [preview, show] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [discard, confirm] = useState(false)
  function cancel() {
    if (busy) return
    if (title !== initial.title || body !== initial.body) confirm(true)
    else close()
  }
  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!canSave || busy || !title.trim()) return
    setBusy(true)
    try {
      const data = { title, body, revision: initial.revision }
      onSaved(initial.id ? await api.put<TripNote>(base + '/' + initial.id, data) : await api.post<TripNote>(base, data))
    } catch (e) { fail((e as Error).message); setBusy(false) }
  }
  return <>
    <Modal title={initial.id ? 'Edit note' : 'New note'} size="lg" className="note-editor" onClose={cancel} footer={<>
      <button type="button" className="btn" onClick={cancel}>Cancel</button>
      <button type="submit" form={formId} className="btn primary" disabled={!canSave || busy || !title.trim()}>Save note</button>
    </>}>
      <form id={formId} onSubmit={save}>
        <Field label="Title"><input required autoComplete="off" autoFocus value={title} onChange={e => setTitle(e.target.value)} /></Field>
        <div className="tabs sub">
          <button type="button" aria-pressed={!preview} className={!preview ? 'active' : ''} onClick={() => show(false)}>Write</button>
          <button type="button" aria-pressed={preview} className={preview ? 'active' : ''} onClick={() => show(true)}>Preview</button>
        </div>
        {preview ? <Article body={body} /> :
          <textarea className="note-source" aria-label="Markdown" placeholder="Write in Markdown…" rows={14} value={body} onChange={e => setBody(e.target.value)} />}
        {error && <div role="alert" className="danger-text">{error}</div>}
      </form>
    </Modal>
    {discard && <Confirm title="Discard changes?" message="Your edits will be lost." confirmLabel="Discard" onConfirm={close} onCancel={() => confirm(false)} />}
  </>
}
