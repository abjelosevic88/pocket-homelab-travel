import { useEffect, useState } from 'react'
import { Card, useToast } from '../../components/ui'
import { Select } from '../../components/Select'
import { api, V1 } from '../../lib/api'
import { deviceZone, readings, type ClockSettings, type Clock } from '../../lib/clocks'
import { fmtClock } from '../../lib/format'
import { useTrip } from './ctx'
import './clocks.css'

export function WorldClocks() {
  const { ov } = useTrip()
  const config = ov.world_clocks
  if (!config?.items.length || config.mode === 'hidden') return null
  return <ClockStrip config={config} />
}

function ClockStrip({ config }: { config: ClockSettings }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let timer: number
    function refresh() {
      clearTimeout(timer)
      setNow(new Date())
      timer = window.setTimeout(refresh, 60000 - Date.now() % 60000)
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  return <div className="clock-strip" role="group" aria-label="World clocks">
    {readings(config, now).map((r, i) =>
      <div className="world-clock" key={i} title={r.label + ' · ' + r.zone}>
        {r.time ? <time dateTime={r.time}>{fmtClock(r.time)}</time> : <span aria-label="Time unavailable">—</span>}
        <span>{r.label}</span>
      </div>)}
  </div>
}

const modes = [
  { value: 'smart', label: 'Smart · non-local first' },
  { value: 'all', label: 'Always show all in order' },
  { value: 'hidden', label: 'Hidden' },
]
const city = (zone: string) => zone.split('/').pop()!.replaceAll('_', ' ')

export function ClockPreferences() {
  const { trip, ov, patch } = useTrip()
  const { toast } = useToast()
  const [draft, setDraft] = useState<ClockSettings>()
  const [saving, setSaving] = useState(false)
  const config: ClockSettings = draft ?? ov.world_clocks
  const { items } = config
  const zones = Array.from(new Set([trip.timezone, deviceZone(), 'UTC', ...items.map(c => c.zone),
    ...(Intl.supportedValuesOf?.('timeZone') ?? [])].filter(Boolean)))
  const update = (next: Clock[]) => setDraft({ ...config, items: next })
  function change(i: number, fields: Partial<Clock>) {
    update(items.map((c, n) => i === n ? { ...c, ...fields } : c))
  }
  function move(i: number, to: number) {
    const next = [...items]
    next.splice(to, 0, ...next.splice(i, 1))
    update(next)
  }
  async function save() {
    setSaving(true)
    try {
      const saved = await api.put<ClockSettings>(V1 + '/trips/' + trip.id + '/world-clocks', config)
      patch({ world_clocks: saved })
      setDraft(undefined)
      toast('World clocks saved')
    } catch (error) { toast((error as Error).message, 'err') }
    finally { setSaving(false) }
  }

  return <Card title="World clocks" sub="Personal to you on this trip">
    <fieldset className="clock-form" disabled={saving}>
      <Select value={config.mode} options={modes} ariaLabel="Clock display" disabled={saving}
        onChange={mode => setDraft({ ...config, mode: mode as ClockSettings['mode'] })} />
      {!items.length && <button className="btn sm" onClick={() => update([
        { label: city(trip.timezone || 'UTC'), zone: trip.timezone || 'UTC' },
        { label: 'Home', zone: deviceZone() },
      ])}>Use trip and device time zones</button>}
      {items.map((c, i) => <div className="clock-edit" key={i}>
        <div className="row">
          <input aria-label={'Clock ' + (i + 1) + ' label'} value={c.label} placeholder="Label" maxLength={40}
            onChange={e => change(i, { label: e.target.value })} />
          <button className="btn sm" aria-label={'Move ' + c.label + ' up'} disabled={!i} onClick={() => move(i, i - 1)}>↑</button>
          <button className="btn sm" aria-label={'Move ' + c.label + ' down'} disabled={i === items.length - 1} onClick={() => move(i, i + 1)}>↓</button>
          <button className="btn sm ghost danger-text" onClick={() => update(items.filter((_, n) => n !== i))}>Remove</button>
        </div>
        <Select ariaLabel={'Clock ' + (i + 1) + ' time zone'} value={c.zone} disabled={saving}
          options={zones.map(value => ({ value, label: value.replaceAll('_', ' ') }))}
          onChange={zone => change(i, { zone, label: c.label === city(c.zone) || !c.label ? city(zone) : c.label })} />
      </div>)}
      <div className="row wrap">
        <button className="btn sm" disabled={items.length >= 12} onClick={() => update([...items,
          { label: city(deviceZone()), zone: deviceZone() }])}>+ Add clock</button>
        {draft && <>
          <button className="btn sm ghost" onClick={() => setDraft(undefined)}>Cancel</button>
          <button className="btn sm primary" disabled={items.some(c => !c.label.trim())} onClick={save}>Save clocks</button>
        </>}
      </div>
    </fieldset>
    <p className="small muted mt-sm">Smart follows your device time zone. Saved clocks stay fixed when you travel.</p>
  </Card>
}
