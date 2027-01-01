import { overnightBands, staySpan, type tripMonth } from '../../lib/itinerary'
import { Icon } from '../../components/icons'
import { fmtClock, fmtDate, todayISO } from '../../lib/format'
import { useTrip } from './ctx'
import type { Row } from './Itinerary'
import '../../styles/month.css'

interface Props {
  month: ReturnType<typeof tripMonth>
  showGrid: boolean
  selected: string
  select: (date: string) => void
  openDay: (date: string) => void
  rowsFor: (date: string) => Row[]
  dragId: number | null
  setDragId: (id: number | null) => void
  over: string | null
  setOver: (date: string | null) => void
  drop: (date: string) => Promise<void>
}

function time(row: Row) {
  return row.when.startsWith('99:') || row.kind.startsWith('lodging') ? '' : fmtClock(row.when)
}

export function MonthGrid({ month, showGrid, selected, select, openDay, rowsFor, dragId, setDragId, over, setOver, drop }: Props) {
  const { ov, canEdit, trip } = useTrip()
  const today = todayISO()
  const { weeks, previous, next } = month
  const heading = new Date(selected + 'T12:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })

  return <section className="month-card" aria-label="Monthly itinerary">
    <div className="month-tools row wrap">
      <button type="button" className="btn ghost sm" aria-label="Previous month" disabled={!previous} onClick={() => previous && select(previous)}><Icon name="chevron-left" /></button>
      <h2 aria-live="polite">{heading}</h2>
      <button type="button" className="btn ghost sm" aria-label="Next month" disabled={!next} onClick={() => next && select(next)}><Icon name="chevron-right" /></button>
      <span className="spacer" />
      <input aria-label="Jump to date" type="date" min={trip.start_date} max={trip.end_date} value={selected} onChange={e => { if (e.target.value && e.target.validity.valid) select(e.target.value) }} />
    </div>
    {showGrid && <div className="month-week month-weekdays">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <span key={d}>{d}</span>)}</div>}
    {showGrid && weeks.map((week, w) => {
      const stays = ov.lodging.flatMap(l => {
        const span = staySpan(week, l.check_in, l.check_out)
        return span ? [{ ...span, lodging: l }] : []
      })
      const bands = overnightBands(week, ov.overnights)
      const itemRow = stays.length + (bands.length ? 3 : 2)
      return <div key={w} className="month-week">
        {week.map((d, i) => {
          const style = { gridColumn: i + 1, gridRow: '1 / span ' + itemRow }
          if (!d) return <div key={i} className="month-blank" style={style} />
          const rows = rowsFor(d)
          const nights = stays.filter(s => i + 1 >= s.column && i + 1 < s.column + s.length)
          return <div key={d} className={'month-cell' + (over === d ? ' target' : '') + (selected === d ? ' selected' : '')}
            style={style} onClick={() => openDay(d)}
            onDragOver={e => { if (dragId != null) { e.preventDefault(); setOver(d) } }}
            onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null) }}
            onDrop={e => {
              if (dragId == null) return
              e.preventDefault()
              setOver(null)
              if (rows.some(row => row.place?.id === dragId)) return
              select(d)
              drop(d)
            }}>
            <button type="button" className="month-number" aria-label={[fmtDate(d), ov.overnights[d] && 'Overnight at ' + ov.overnights[d], ...nights.filter(s => s.lodging.check_in.slice(0, 10) !== d).map(s => s.lodging.name), ...rows.map(r => r.title)].filter(Boolean).join(', ')}
              aria-pressed={selected === d} aria-current={d === today ? 'date' : undefined}>
              <span>{Number(d.slice(-2))}</span>
            </button>
            <div className="month-items" style={{ gridRow: itemRow }}>
              {rows.slice(0, 3).map(r => <div key={r.key} className={'month-entry ' + r.kind}
                title={[time(r), r.title].filter(Boolean).join(' ')}
                draggable={canEdit && !!r.place}
                onDragStart={e => { if (r.place) { e.dataTransfer.setData('text/plain', r.title); setDragId(r.place.id) } }}
                onDragEnd={() => { setDragId(null); setOver(null) }}>
                <span aria-hidden="true">{r.icon}</span>
                <span>{time(r) && <b>{time(r)} </b>}{r.kind === 'lodging-in' ? 'Check in' : r.kind === 'lodging-out' ? 'Check out' : r.title}</span>
              </div>)}
              {rows.length > 3 && <small>+{rows.length - 3}</small>}
            </div>
          </div>
        })}
        {bands.map(({ location, column, length }) => <div key={'night-' + column} className="month-stay overnight"
          style={{ gridColumn: column + ' / span ' + length, gridRow: stays.length + 2 }}>
          <Icon name="moon" size={13} /><span>{location}</span>
        </div>)}
        {stays.map(({ lodging, column, length }, i) => <div key={lodging.id} className="month-stay" title={lodging.name}
          style={{ gridColumn: column + ' / span ' + length, gridRow: i + 2 }}>
          <Icon name="bed" size={13} /><span>{lodging.name}</span>
        </div>)}
      </div>
    })}
  </section>
}
