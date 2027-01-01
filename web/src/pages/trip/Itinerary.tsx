import { useRef, useState } from 'react'
import { api, V1 } from '../../lib/api'
import { useApp } from '../../lib/app-context'
import type { Place } from '../../lib/types'
import { LODGING_ICONS, PLACE_ICONS, TRANSPORT_ICONS, WX_ICON } from '../../lib/types'
import { dateRange, daysBetween, fmtClock, fmtDate, fmtDateTime, fmtDuration, fmtKm, todayISO, weekday } from '../../lib/format'
import { Card, Empty, Field, Modal, Segmented, useToast } from '../../components/ui'
import { Icon } from '../../components/icons'
import { useTrip } from './ctx'
import { lodgingSub, placeSub, transportSub } from './Overview'
import { PlanModal } from './ai'
import { MonthGrid } from './MonthGrid'
import { itineraryView, selectedDay, tripMonth, type ItineraryView } from '../../lib/itinerary'

export type Row = { key: string; when: string; kind: 'place' | 'lodging-in' | 'lodging-out' | 'transport' | 'journey' | 'visit'; icon: string; title: string; sub: string; place?: Place; onClick?: () => void; cls?: string }

export function Itinerary() {
  const { user } = useApp()
  const { trip } = useTrip()
  const storageKey = ['itinerary-view', user?.id, trip.id, trip.created_at].join(':')
  return <TripItinerary key={storageKey} storageKey={storageKey} />
}

function TripItinerary({ storageKey }: { storageKey: string }) {
  const [preference, setPreference] = useState(() => {
    try { return localStorage.getItem(storageKey) } catch { return null }
  })
  function changeView(view: ItineraryView) {
    setPreference(view)
    try { localStorage.setItem(storageKey, view) } catch { /* Keep the in-memory choice. */ }
  }
  const [choice, select] = useState('')
  const detail = useRef<HTMLDivElement>(null)
  function openDay(day: string) {
    select(day)
    requestAnimationFrame(() => detail.current?.scrollIntoView({ block: 'nearest' }))
  }
  const { ov, trip, weather, timeline, route, canEdit, edit, patch } = useTrip()
  const { settings } = useApp()
  const { toast } = useToast()
  const [dragId, setDragId] = useState<number | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const [showRecorded, setShowRecorded] = useState(true)
  const [night, setNight] = useState('')
  const [plan, setPlan] = useState(false)
  const today = todayISO()
  const unit = settings?.distance_unit || 'km'
  const { start_date: start, end_date: end } = trip
  if (!start || !end || end < start) return <Empty title="Set the trip dates first">Places, stays and transport fall into place by date.</Empty>
  const count = daysBetween(start, end) + 1
  const view = itineraryView(preference, count)
  const selected = selectedDay(start, end, choice, today)
  const month = tripMonth(start, end, selected)
  // dateRange caps lists at 400 days. Page longer lists with the same month controls.
  const paged = count > 400
  const days = view === 'month' ? [selected] : paged ? month.dates : dateRange(start, end)
  const ideas = ov.places.filter(p => !p.day_date)
  const rowsFor = (d: string): Row[] => {
    const rows: Row[] = []
    for (const p of ov.places) if (p.day_date === d) rows.push({ key: `p${p.id}`, when: p.start_time || '99:' + String(p.sort_order).padStart(3, '0'), kind: 'place', icon: PLACE_ICONS[p.category] || '📍', title: p.name, sub: [p.duration_min ? fmtDuration(p.duration_min) : '', placeSub(p)].filter(Boolean).join(' · '), place: p, onClick: () => edit('place', p) })
    for (const t of ov.transport) if (t.depart_at.slice(0, 10) === d) rows.push({ key: `t${t.id}`, when: t.depart_at.slice(11, 16) || '00:00', kind: 'transport', icon: TRANSPORT_ICONS[t.type] || '➡️', title: t.name || `${t.from_name} → ${t.to_name}`, sub: [t.arrive_at && `arrives ${fmtDateTime(t.arrive_at, false)}`, transportSub(t)].filter(Boolean).join(' · '), onClick: () => edit('transport', t), cls: 'transport' })
    for (const l of ov.lodging) {
      if (l.check_in.slice(0, 10) === d) rows.push({ key: `li${l.id}`, when: '15:00', kind: 'lodging-in', icon: LODGING_ICONS[l.type] || '🛏', title: `Check in · ${l.name}`, sub: lodgingSub(l), onClick: () => edit('lodging', l), cls: 'lodging' })
      if (l.check_out.slice(0, 10) === d) rows.push({ key: `lo${l.id}`, when: '10:00', kind: 'lodging-out', icon: '🧳', title: `Check out · ${l.name}`, sub: l.address, onClick: () => edit('lodging', l), cls: 'lodging' })
    }
    if (showRecorded) {
      const tl = timeline.find(x => x.date === d)
      for (const e of tl?.entries || []) {
        // Dawarich stamps carry the trip's own offset; show that wall time rather than the browser's.
        const at = fmtClock(e.started_at.slice(11, 16)), end = fmtClock(e.ended_at.slice(11, 16))
        if (e.type === 'journey') rows.push({ key: `j${e.track_id}`, when: e.started_at.slice(11, 16), kind: 'journey', icon: e.dominant_mode === 'walking' ? '🚶' : e.dominant_mode === 'cycling' ? '🚲' : e.dominant_mode === 'driving' ? '🚗' : '🛰', title: `${e.dominant_mode ? e.dominant_mode[0].toUpperCase() + e.dominant_mode.slice(1) : 'Moved'} ${fmtKm(e.distance, unit)}`, sub: `${at}–${end} · ${fmtDuration(Math.round(e.duration / 60))}${e.elevation_gain ? ` · ↑${Math.round(e.elevation_gain)} m` : ''}`, cls: 'journey' })
        else rows.push({ key: `v${e.visit_id}`, when: e.started_at.slice(11, 16), kind: 'visit', icon: '📌', title: e.name && e.name !== 'Unknown Location' ? e.name : 'Stopped somewhere', sub: `${at}–${end} · ${fmtDuration(Math.round(e.duration / 60))}${e.status === 'suggested' ? ' · suggested' : ''}`, cls: 'visit' })
      }
    }
    return rows.sort((a, b) => a.when.localeCompare(b.when))
  }
  const drop = async (day: string, beforeKey?: string) => {
    if (dragId == null) return
    const current = ov.places.filter(p => p.day_date === day && p.id !== dragId).sort((a, b) => a.sort_order - b.sort_order).map(p => p.id)
    const idx = beforeKey ? current.indexOf(Number(beforeKey.slice(1))) : -1
    if (idx >= 0) current.splice(idx, 0, dragId); else current.push(dragId)
    setDragId(null); setOver(null)
    try { patch({ places: await api.put<Place[]>(`${V1}/trips/${trip.id}/places/reorder`, { day, ids: current }) }) } catch (e) { toast((e as Error).message, 'err') }
  }
  const toggleVisited = async (p: Place) => {
    const status = p.status === 'visited' ? 'planned' : 'visited'
    try { const np = await api.put<Place>(`${V1}/trips/${trip.id}/places/${p.id}`, { status }); patch({ places: ov.places.map(x => x.id === p.id ? np : x) }) } catch (e) { toast((e as Error).message, 'err') }
  }
  const hasRecorded = timeline.length > 0
  return (
    <div className="itin-grid">
      {night && canEdit && <OvernightModal day={night} onClose={() => setNight('')} />}
      {plan && <PlanModal onClose={() => setPlan(false)} />}
      <Card flush>
        <div className="pad" style={{ paddingBottom: 0 }}>
          <div className="row wrap" style={{ marginBottom: 6 }}>
            <Segmented<ItineraryView> label="Itinerary view" value={view} onChange={changeView}
              options={[{ value: 'list', label: 'List' }, { value: 'month', label: 'Month' }]} />
            <span className="muted small">{count} {count === 1 ? 'day' : 'days'}{canEdit && ' · open a place to change its day or drag it to a date'}</span>
            <span className="spacer" />
            {canEdit && ov.integrations.ai.configured && <button type="button" className="btn sm" onClick={() => setPlan(true)}><Icon name="sparkles" size={14} />Plan my days</button>}
            {hasRecorded && <label className="row small muted" style={{ gap: 4 }}><input type="checkbox" checked={showRecorded} onChange={e => setShowRecorded(e.target.checked)} style={{ width: 'auto' }} /> show Dawarich</label>}
          </div>
        </div>
        {(view === 'month' || paged) && <MonthGrid showGrid={view === 'month'} openDay={openDay} {...{ month, selected, select, rowsFor, dragId, setDragId, over, setOver, drop }} />}
        <div className="pad" style={{ paddingTop: view === 'month' ? 16 : 0 }}>
          {days.map(d => {
            const rows = rowsFor(d)
            const stays = view === 'month' ? ov.lodging.filter(l => l.check_in && l.check_in.slice(0, 10) < d && d < l.check_out.slice(0, 10)) : []
            const location = ov.overnights[d]
            const wx = weather.find(w => w.date === d)
            const km = route?.days_km?.[d]
            return (
              <div key={d} ref={view === 'month' ? detail : undefined} className={`day ${d === today ? 'today' : ''}`}>
                <div className="day-head">
                  <h3>Day {daysBetween(start, d) + 1}{d === today && ' · today'}</h3>
                  <div className="muted">{weekday(d, true)}, {fmtDate(d, false)}</div>
                  {location && <div className="night-location"><Icon name="moon" size={14} />{location}</div>}
                  {canEdit && <button type="button" className="btn ghost sm" onClick={() => setNight(d)}>
                    {!location && <Icon name="moon" size={14} />}{location ? 'Edit overnight' : 'Set overnight'}
                  </button>}
                  {view === 'month' && canEdit && <button type="button" className="btn ghost sm" onClick={() => edit('place', null, { day_date: d })}><Icon name="plus" size={14} />Add place</button>}
                  {(wx || km) && <div className="wx">{wx && <span><span className="big">{WX_ICON(wx.code)}</span> {Math.round(wx.tmax)}° <span className="muted">/ {Math.round(wx.tmin)}°</span></span>}{km != null && km > 0 && <span className="muted" title="Recorded by Dawarich"><Icon name="route" size={13} />{fmtKm(km, unit)}</span>}</div>}
                </div>
                <div className={`day-items ${over === d ? 'over' : ''}`} onDragOver={e => { if (dragId != null) { e.preventDefault(); setOver(d) } }} onDragLeave={() => setOver(o => o === d ? null : o)} onDrop={e => { e.preventDefault(); drop(d) }}>
                  {stays.map(l => <button type="button" key={l.id} className="item month-night" onClick={() => edit('lodging', l)}>
                    <Icon name="bed" size={16} />{location ? 'Reserved' : 'Staying at'} {l.name}
                  </button>)}
                  {rows.length === 0 && <div className="item ghost" onClick={() => canEdit && edit('place', null, { day_date: d })}>Free day{canEdit && ' — click to add something or drop a place here'}</div>}
                  {rows.map(r => (
                    <div key={r.key} className={`item ${r.kind === 'journey' || r.kind === 'visit' ? 'recorded' : ''} ${dragId != null && r.place?.id === dragId ? 'dragging' : ''}`} draggable={canEdit && !!r.place} onDragStart={() => r.place && setDragId(r.place.id)} onDragEnd={() => { setDragId(null); setOver(null) }}
                      onDragOver={e => { if (dragId != null && r.place) { e.preventDefault(); e.stopPropagation(); setOver(d) } }} onDrop={e => { if (r.place) { e.preventDefault(); e.stopPropagation(); drop(d, r.key) } }} onClick={r.onClick}>
                      <span className="time">{r.when.startsWith('99:') ? '' : fmtClock(r.when)}</span>
                      <span className={`ico ${r.cls || ''} ${r.place?.status === 'visited' ? 'visited' : ''}`}>{r.icon}</span>
                      <span className="txt"><span className="title">{r.title}{r.place?.status === 'booked' && <span className="badge warn">booked</span>}{r.place?.status === 'skipped' && <span className="badge">skipped</span>}</span>{r.sub && <span className="sub">{r.sub}</span>}</span>
                      {r.place && canEdit && <span className={`check ${r.place.status === 'visited' ? 'on' : ''}`} title={r.place.status === 'visited' ? 'Visited' : 'Mark visited'} onClick={e => { e.stopPropagation(); toggleVisited(r.place!) }}>{r.place.status === 'visited' ? <Icon name="check" size={14} strokeWidth={2.6} /> : null}</span>}
                    </div>
                  ))}
                  {rows.length > 0 && canEdit && <div className="drop" />}
                </div>
              </div>
            )
          })}
        </div>
      </Card>
      <div>
        <Card title={`Ideas · ${ideas.length}`} actions={canEdit && <button type="button" className="btn ghost sm" onClick={() => edit('place', null, {})}><Icon name="plus" size={14} />Add</button>}>
          {ideas.length === 0 ? <p className="muted small">Every place has a day. Add more ideas from the Places tab or Discover on the map.</p> : (
            <div className="day-items" onDragOver={e => { if (dragId != null) { e.preventDefault(); setOver('') } }} onDrop={e => { e.preventDefault(); drop('') }}>
              {ideas.map(p => <div key={p.id} className={`item ${dragId === p.id ? 'dragging' : ''}`} draggable={canEdit} onDragStart={() => setDragId(p.id)} onDragEnd={() => { setDragId(null); setOver(null) }} onClick={() => edit('place', p)}><span className="ico">{PLACE_ICONS[p.category] || '📍'}</span><span className="txt"><span className="title">{p.name}</span><span className="sub">{placeSub(p) || p.category}</span></span>{canEdit && <span className="drag-handle"><Icon name="grip" size={16} strokeWidth={2.8} /></span>}</div>)}
            </div>
          )}
          {canEdit && <p className="muted small mt-sm">Open an idea to choose a day, or drag it onto the itinerary. Clear its day to unschedule it.</p>}
        </Card>
      </div>
    </div>
  )
}

function OvernightModal({ day, onClose }: { day: string; onClose: () => void }) {
  const { ov, trip, patch } = useTrip()
  const { toast } = useToast()
  const current = ov.overnights[day] || ''
  const [draft, setDraft] = useState(current)
  const [saving, setSaving] = useState(false)
  const stays = ov.lodging.filter(l => l.check_in && l.check_in.slice(0, 10) <= day && day < l.check_out.slice(0, 10))
  async function save(location: string) {
    setSaving(true)
    try {
      const overnights = await api.put<Record<string, string>>(`${V1}/trips/${trip.id}/overnights/${day}`, { location })
      patch({ overnights })
      onClose()
    } catch (err) {
      toast((err as Error).message, 'err')
    } finally {
      setSaving(false)
    }
  }
  return <Modal title={'Overnight · ' + fmtDate(day)} onClose={onClose}>
    <form className="grid" style={{ gap: 14 }} onSubmit={e => { e.preventDefault(); save(draft.trim()) }}>
      {stays.map(l => <div key={l.id} className="row small"><Icon name="bed" size={16} />Reserved · {l.name}</div>)}
      <Field label="Sleeping location" help="Changing this night leaves your lodging reservations untouched.">
        <input autoFocus placeholder="Town, hut or campsite" maxLength={160} value={draft} onChange={e => setDraft(e.target.value)} />
      </Field>
      <div className="form-actions">
        {current && <button type="button" className="btn ghost" disabled={saving} onClick={() => save('')}>Clear</button>}
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={saving || !draft.trim()}>Save</button>
      </div>
    </form>
  </Modal>
}
