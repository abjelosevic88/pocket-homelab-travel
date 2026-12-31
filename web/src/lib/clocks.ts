export interface Clock { label: string; zone: string }
export interface ClockSettings { mode: 'smart' | 'all' | 'hidden'; items: Clock[] }

export function deviceZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

export function readings(settings: ClockSettings, at: Date, localZone = deviceZone()) {
  if (settings.mode === 'hidden') return []
  const rows = settings.items.map(clock => {
    let time = ''
    try {
      time = new Intl.DateTimeFormat('en-GB', {
        timeZone: clock.zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
      }).format(at)
    } catch {
      // A saved zone may be unavailable on this device.
    }
    return { ...clock, time }
  })
  if (settings.mode === 'smart') {
    rows.sort((a, b) => Number(a.zone === localZone) - Number(b.zone === localZone))
  }
  return rows
}
