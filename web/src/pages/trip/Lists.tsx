import { useState } from 'react'
import { api, V1 } from '../../lib/api'
import { useApp } from '../../lib/app-context'
import type { Checklist, ChecklistItem } from '../../lib/types'
import { cap } from '../../lib/format'
import { Card, Confirm, Empty, Field, MenuButton, type MenuItem, Modal, Segmented, useToast } from '../../components/ui'
import { Icon } from '../../components/icons'
import { Select } from '../../components/Select'
import { useChecklistDrag } from './useChecklistDrag'
import { useTrip } from './ctx'

type ListField = 'name' | 'tags'

function checklistTags(lists: Checklist[]) {
  const tags = new Map<string, string>()
  for (const list of lists) {
    for (const tag of list.tags) tags.set(tag.toLowerCase(), tag)
  }
  return tags
}

export function Checklists() {
  const { ov, trip, canEdit, patch, reload } = useTrip()
  const { toast } = useToast()
  const [filter, setFilter] = useState('')
  const [editing, edit] = useState<{ list: Checklist; field: ListField }>()
  const tags = checklistTags(ov.checklists)
  const active = tags.has(filter) ? filter : ''
  const visible = ov.checklists.filter(c => !active || c.tags.some(tag => tag.toLowerCase() === active))
  const { user } = useApp()
  const storageKey = (c: Checklist) => ['trip-list', user?.id, c.trip_id, c.id, c.created_at].join(':')
  const [folded, setFolded] = useState<Record<string, boolean>>({})
  function isCollapsed(c: Checklist) {
    const key = storageKey(c)
    if (key in folded) return folded[key]
    try { return localStorage.getItem(key) === '1' } catch { return false }
  }
  function setCollapsed(lists: Checklist[], collapsed: boolean) {
    const changes: Record<string, boolean> = {}
    for (const list of lists) {
      const key = storageKey(list)
      changes[key] = collapsed
      try {
        if (collapsed) localStorage.setItem(key, '1')
        else localStorage.removeItem(key)
      } catch { /* Keep the preference in memory when storage is disabled. */ }
    }
    setFolded(current => ({ ...current, ...changes }))
  }
  const allCollapsed = visible.every(isCollapsed)
  const [adding, setAdding] = useState(false)
  const [del, setDel] = useState<Checklist | null>(null)
  const base = `${V1}/trips/${trip.id}/checklists`
  const update = (lists: Checklist[]) => patch({ checklists: lists })
  const [savingOrder, setSavingOrder] = useState(false)
  const [announcement, announce] = useState('')
  async function move(from: number, to: number) {
    if (!canEdit || savingOrder || from === to || !visible[to]) return
    const reordered = [...visible]
    const [moved] = reordered.splice(from, 1)
    reordered.splice(to, 0, moved)
    // Only replace visible slots. Hidden checklists retain their positions.
    const slots = new Set(visible.map(c => c.id))
    let next = 0
    const lists = ov.checklists.map((c, i) => ({
      ...(slots.has(c.id) ? reordered[next++] : c), sort_order: i + 1,
    }))
    setSavingOrder(true)
    update(lists)
    try {
      await api.put(base + '/reorder', {
        previous: ov.checklists.map(c => c.id),
        ids: lists.map(c => c.id),
      })
      announce(moved.name + ' moved to position ' + (to + 1) + ' of ' + visible.length)
    } catch (e) {
      update(ov.checklists)
      toast((e as Error).message, 'err')
      await reload()
    } finally { setSavingOrder(false) }
  }
  const toggle = async (c: Checklist, it: ChecklistItem) => {
    update(ov.checklists.map(l => l.id === c.id ? { ...l, items: l.items.map(x => x.id === it.id ? { ...x, done: !x.done } : x) } : l))
    try { await api.put(`${base}/items/${it.id}`, { done: !it.done }) } catch (e) { toast((e as Error).message, 'err') }
  }
  const add = async (c: Checklist, text: string) => {
    if (!text.trim()) return
    try { const items = await api.post<ChecklistItem[]>(`${base}/${c.id}/items`, { text }); update(ov.checklists.map(l => l.id === c.id ? { ...l, items: [...l.items, ...items] } : l)) } catch (e) { toast((e as Error).message, 'err') }
  }
  const remove = async (c: Checklist, it: ChecklistItem) => {
    update(ov.checklists.map(l => l.id === c.id ? { ...l, items: l.items.filter(x => x.id !== it.id) } : l))
    try { await api.del(`${base}/items/${it.id}`) } catch (e) { toast((e as Error).message, 'err') }
  }
  const rename = async (c: Checklist, it: ChecklistItem, text: string) => {
    if (!text.trim() || text === it.text) return
    update(ov.checklists.map(l => l.id === c.id ? { ...l, items: l.items.map(x => x.id === it.id ? { ...x, text } : x) } : l))
    try { await api.put(`${base}/items/${it.id}`, { text }) } catch (e) { toast((e as Error).message, 'err') }
  }
  const clearDone = async (c: Checklist) => {
    const done = c.items.filter(i => i.done)
    update(ov.checklists.map(l => l.id === c.id ? { ...l, items: l.items.filter(i => !i.done) } : l))
    for (const it of done) await api.del(`${base}/items/${it.id}`).catch(() => {})
  }
  const resetAll = async (c: Checklist) => {
    update(ov.checklists.map(l => l.id === c.id ? { ...l, items: l.items.map(i => ({ ...i, done: false })) } : l))
    for (const it of c.items.filter(i => i.done)) await api.put(`${base}/items/${it.id}`, { done: false }).catch(() => {})
  }
  const deleteList = async () => { if (!del) return; try { await api.del(`${base}/${del.id}`); update(ov.checklists.filter(l => l.id !== del.id)); setDel(null) } catch (e) { toast((e as Error).message, 'err') } }
  const total = visible.reduce((n, c) => n + c.items.length, 0), done = visible.reduce((n, c) => n + c.items.filter(i => i.done).length, 0)
  return (
    <>
      <span className="sr-only" role="status">{announcement}</span>
      <div className="toolbar">
        <span className="muted">{total ? `${done} of ${total} done · ${Math.round(done / total * 100)}%` : 'Packing lists, to-dos before leaving, shopping — anything with a tick box.'}</span>
        <span className="spacer" />
        {visible.length > 1 && <button type="button" className="btn ghost sm" onClick={() => setCollapsed(visible, !allCollapsed)}>
          <Icon name={allCollapsed ? 'chevron-down' : 'chevron-up'} size={14} />
          {allCollapsed ? 'Expand all' : 'Collapse all'}
        </button>}
        {canEdit && <button type="button" className="btn primary sm" onClick={() => setAdding(true)}><Icon name="plus" size={14} />List</button>}
      </div>
      {tags.size > 0 && <div className="list-pills" role="group" aria-label="Filter by tag">
        <button type="button" aria-pressed={!active} onClick={() => setFilter('')}>All</button>
        {[...tags].sort((a, b) => a[0].localeCompare(b[0])).map(([key, label]) =>
          <button type="button" key={key} aria-pressed={key === active} onClick={() => setFilter(key)}>{label}</button>)}
      </div>}
      {editing && <ListEditor {...editing} close={() => edit(undefined)} saved={changes => {
        update(ov.checklists.map(c => c.id === editing.list.id ? { ...c, ...changes } : c))
        edit(undefined)
      }} />}
      {ov.checklists.length === 0 ? <Empty icon="checklist" title="No checklists">Start from a template: beach, city, hiking, winter…</Empty> : (
        <div className="overview-grid checklist-grid">
          {visible.map((c, index) => (
            <ListCard key={c.id} c={c} canEdit={canEdit}
              collapsed={isCollapsed(c)} toggleCollapsed={() => setCollapsed([c], !isCollapsed(c))}
              index={index} move={canEdit && visible.length > 1 ? to => move(index, to) : undefined}
              onEdit={field => edit({ list: c, field })}
              onToggle={it => toggle(c, it)}
              onAdd={t => add(c, t)}
              onRemove={it => remove(c, it)}
              onRename={(it, t) => rename(c, it, t)}
              onClearDone={() => clearDone(c)}
              onReset={() => resetAll(c)}
              onDelete={() => setDel(c)} />
          ))}
        </div>
      )}
      {adding && <NewListModal tripId={trip.id} onClose={() => setAdding(false)} onSaved={c => { setAdding(false); setFilter(''); update([...ov.checklists, c]) }} />}
      {del && <Confirm title={`Delete “${del.name}”?`} message="The list and all its items are removed." onCancel={() => setDel(null)} onConfirm={deleteList} />}
    </>
  )
}

function ListCard({ c, collapsed, toggleCollapsed, index, move, onEdit, canEdit, onToggle, onAdd, onRemove, onRename, onClearDone, onReset, onDelete }: { c: Checklist; collapsed: boolean; toggleCollapsed: () => void; index: number; move?: (to: number) => void; onEdit: (field: ListField) => void; canEdit: boolean; onToggle: (i: ChecklistItem) => void; onAdd: (t: string) => void; onRemove: (i: ChecklistItem) => void; onRename: (i: ChecklistItem, t: string) => void; onClearDone: () => void; onReset: () => void; onDelete: () => void }) {
  const drag = useChecklistDrag(index, move)
  const [text, setText] = useState('')
  const [hideDone, setHideDone] = useState(false)
  const done = c.items.filter(i => i.done).length
  const items = hideDone ? c.items.filter(i => !i.done) : c.items
  const actions: MenuItem[] = [
    { label: 'Edit', icon: 'edit', onSelect: () => onEdit('name') },
    { label: 'Edit tags', icon: 'tag', onSelect: () => onEdit('tags') },
    { label: hideDone ? 'Show ticked' : 'Hide ticked', icon: hideDone ? 'eye-off' : 'eye', onSelect: () => setHideDone(h => !h) },
  ]
  if (done > 0) {
    actions.push(
      { label: 'Untick all', icon: 'undo', onSelect: onReset },
      { label: 'Remove ticked', icon: 'check-circle', onSelect: onClearDone, danger: true },
    )
  }
  actions.push('sep', { label: 'Delete list', icon: 'trash', onSelect: onDelete, danger: true })
  return (
    <Card className={collapsed ? 'list-folded' : ''} title={
      <button {...drag} className="list-heading" title={move ? c.name + ' · Drag to reorder' : c.name} type="button" aria-expanded={!collapsed} onClick={toggleCollapsed}>
        <Icon name={collapsed ? 'chevron-right' : 'chevron-down'} size={16} />
        <span className="list-name">{c.name}</span>
        {collapsed && <span className="list-progress muted small">{done}/{c.items.length}</span>}
      </button>
    } sub={c.tags.join(' · ')} actions={canEdit &&
      <MenuButton label={'More options for ' + c.name} className="btn ghost icon-only sm" align="right" width={190} items={actions}>
        <Icon name="more" size={18} />
      </MenuButton>
    }>
      {c.items.length > 0 && (
        <div className={collapsed ? 'bar' : 'bar lg mb-sm'} role="progressbar" aria-label={c.name}
          aria-valuenow={done} aria-valuemax={c.items.length}>
          <span className="fill" style={{ width: `${done / c.items.length * 100}%`, background: done === c.items.length ? 'var(--success)' : undefined }} />
        </div>
      )}
      {!collapsed && <>
      {items.length === 0 && <p className="muted small">{c.items.length ? 'All done 🎉' : 'Empty — add items below, one per line.'}</p>}
      {items.map(it => (
        <div key={it.id} className={`checklist-item ${it.done ? 'done' : ''}`}>
          <input type="checkbox" checked={it.done} onChange={() => onToggle(it)} disabled={!canEdit} />
          <input className="inline-edit t" defaultValue={it.text} disabled={!canEdit} onBlur={e => onRename(it, e.target.value)} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
          {canEdit && <button type="button" className="icon-btn x" onClick={() => onRemove(it)} title="Remove" aria-label="Remove item"><Icon name="x" size={14} /></button>}
        </div>
      ))}
      {canEdit && <form className="row mt-sm" onSubmit={e => { e.preventDefault(); onAdd(text); setText('') }}><input value={text} onChange={e => setText(e.target.value)} placeholder="Add item… (paste several lines)" /><button className="btn sm">Add</button></form>}
      </>}
    </Card>
  )
}

function TagField({ value, change }: { value: string; change: (s: string) => void }) {
  const { ov } = useTrip()
  const known = checklistTags(ov.checklists)
  const chosen = value.split(',').map(t => t.trim()).filter(Boolean)
  return <>
    <Field label="Tags" help="Separate tags with commas. Clear the field to remove all tags.">
      <input autoComplete="off" placeholder="Car, Camping" value={value} onChange={e => change(e.target.value)} />
    </Field>
    {known.size > 0 && <div className="list-pills">
      {[...known].map(([key, label]) => {
        const selected = chosen.some(t => t.toLowerCase() === key)
        return <button key={key} type="button" aria-pressed={selected} onClick={() =>
          change((selected ? chosen.filter(t => t.toLowerCase() !== key) : [...chosen, label]).join(', '))
        }>{label}</button>
      })}
    </div>}
  </>
}

function ListEditor({ list, field, close, saved }: {
  list: Checklist; field: ListField; close: () => void
  saved: (changes: Pick<Checklist, 'name'> | Pick<Checklist, 'tags'>) => void
}) {
  const rename = field === 'name'
  const [value, change] = useState(rename ? list.name : list.tags.join(', '))
  const [busy, setBusy] = useState(false)
  const { toast } = useToast()
  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (busy || (rename && !value.trim())) return
    const url = V1 + '/trips/' + list.trip_id + '/checklists/' + list.id
    setBusy(true)
    try {
      if (rename) {
        const name = value.trim()
        await api.put(url, { name, kind: list.kind })
        saved({ name })
      } else {
        saved({ tags: await api.put<string[]>(url + '/tags', { tags: value.split(',') }) })
      }
    } catch (e) { toast((e as Error).message, 'err'); setBusy(false) }
  }
  return <Modal title={rename ? 'Edit checklist' : list.name} onClose={close} size="sm">
    <form className="grid" style={{ gap: 12 }} onSubmit={save}>
      {rename
        ? <Field label="List name"><input required autoFocus autoComplete="off" value={value} onChange={e => change(e.target.value)} /></Field>
        : <TagField value={value} change={change} />}
      <div className="form-actions">
        <button type="button" className="btn" onClick={close}>Cancel</button>
        <button className="btn primary" disabled={busy || (rename && !value.trim())}>{rename ? 'Save' : 'Save tags'}</button>
      </div>
    </form>
  </Modal>
}

function NewListModal({ tripId, onClose, onSaved }: { tripId: number; onClose: () => void; onSaved: (c: Checklist) => void }) {
  const { meta } = useApp()
  const { toast } = useToast()
  const { settings } = useApp()
  const [f, setF] = useState({ name: 'Packing', tags: '', kind: 'packing', template: 'essentials', items: '', ai: false, notes: '' })
  const [busy, setBusy] = useState(false)
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true)
    try {
      const base = V1 + '/trips/' + tripId
      const fields = { name: f.name, tags: f.tags.split(',') }
      const list = f.ai
        ? await api.post<Checklist>(base + '/ai/packing', { ...fields, notes: f.notes, create: true })
        : await api.post<Checklist>(base + '/checklists', {
            ...fields, kind: f.kind, template: f.template, items: f.items.split('\n').filter(Boolean),
          })
      toast('List created')
      onSaved(list)
    } catch (e) { toast((e as Error).message, 'err') } finally { setBusy(false) }
  }
  return (
    <Modal title="New checklist" onClose={onClose}>
      <form onSubmit={save} className="grid" style={{ gap: 14 }}>
        <Field label="List name"><input autoComplete="off" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} required autoFocus /></Field>
        <TagField value={f.tags} change={tags => setF({ ...f, tags })} />
        <Field group label="Kind"><Segmented value={f.kind} onChange={v => setF({ ...f, kind: v })} options={[{ value: 'packing', label: 'Packing' }, { value: 'todo', label: 'To-do' }, { value: 'shopping', label: 'Shopping' }, { value: 'custom', label: 'Other' }]} size="sm" /></Field>
        {settings?.ai_configured && <label className="row"><input type="checkbox" checked={f.ai} onChange={e => setF({ ...f, ai: e.target.checked })} style={{ width: 'auto' }} /> <Icon name="sparkles" size={14} />Generate it for this trip (destination, dates, weather, activities)</label>}
        {f.ai && <Field label="Who is going, anything special?"><input value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} placeholder="two adults and a toddler, we'll hike one day, no checked luggage" /></Field>}
        {!f.ai && <Field label="Start from a template" help="Items are added to the list; remove what you don't need."><Select value={f.template} onChange={v => setF({ ...f, template: v })} options={[{ value: '', label: 'Empty list' }, ...(meta?.packing_templates || []).map(t => ({ value: t, label: cap(t) }))]} /></Field>}
        {!f.ai && <Field label="Extra items" help="One per line."><textarea value={f.items} onChange={e => setF({ ...f, items: e.target.value })} rows={3} /></Field>}
        <div className="form-actions"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy}>{busy ? (f.ai ? 'Writing the list…' : 'Creating…') : 'Create'}</button></div>
      </form>
    </Modal>
  )
}
