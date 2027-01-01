import { useState } from 'react'
import { Article, WritingEditor } from './WritingEditor'
import { Card, Confirm, Empty, Field, useToast } from '../../components/ui'
import { Icon } from '../../components/icons'
import { api, V1 } from '../../lib/api'
import type { TripNote } from '../../lib/types'
import { useSortDrag } from './useSortDrag'
import { useReorder } from './useReorder'
import { useTrip } from './ctx'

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
  const [deleting, setDeleting] = useState(false)
  const base = V1 + '/trips/' + trip.id + '/notes'

  const { move, announcement, saving } = useReorder(base, notes, notes, ordered => {
    select(note?.id)
    patch({ notes: ordered })
  }, n => n.title)

  async function deleteNote() {
    if (!canEdit || !draft?.id) return
    try {
      await api.del(base + '/' + draft.id + '?revision=' + draft.revision)
      patch({ notes: notes.filter(n => n.id !== draft.id) })
      setDeleting(false)
      edit(undefined)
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
        <Card title={note.title} actions={canEdit &&
          <button type="button" disabled={saving} className="btn sm" onClick={() => edit(note)}><Icon name="edit" size={14} />Edit</button>
        }>
          <Article body={note.body} />
        </Card>
      </div>}
    {draft && <NoteEditor initial={draft} base={base} canSave={canEdit} onSaved={saved}
      onDelete={() => setDeleting(true)} close={() => edit(undefined)} />}
    {deleting && draft && <Confirm title="Delete note?" message={draft.title} confirmLabel="Delete" onCancel={() => setDeleting(false)} onConfirm={deleteNote} />}
  </>
}

export function NoteEditor({ initial, base, canSave, onSaved, onDelete, close }: {
  initial: TripNote; base: string; canSave: boolean; onSaved: (n: TripNote) => void; onDelete: () => void; close: () => void
}) {
  const [title, setTitle] = useState(initial.title)
  const [body, setBody] = useState(initial.body)
  async function save() {
    const data = { title, body, revision: initial.revision }
    onSaved(initial.id ? await api.put<TripNote>(base + '/' + initial.id, data) : await api.post<TripNote>(base, data))
  }
  return <WritingEditor title={initial.id ? 'Edit note' : 'New note'} body={body} onChange={setBody}
    dirty={title !== initial.title || body !== initial.body} disabled={!canSave || !title.trim()}
    saveLabel="Save note" save={save} close={close} onDelete={canSave && initial.id ? onDelete : undefined}>
    <Field label="Title"><input required autoComplete="off" autoFocus value={title} onChange={e => setTitle(e.target.value)} /></Field>
  </WritingEditor>
}
