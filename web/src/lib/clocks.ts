export interface Clock { label: string; zone: string }
export interface ClockSettings { mode: 'smart' | 'all' | 'hidden'; items: Clock[] }

export function deviceZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

export function readings(settings: ClockSettings, at: Date, localZone = deviceZone()) {
  if (settings.mode === 'hidden') return []
  // Resolve both names with the same Intl implementation (e.g. Kolkata and Calcutta).
  const smart = settings.mode === 'smart'
  let local = localZone
  if (smart) {
    try {
      local = new Intl.DateTimeFormat('en-GB', { timeZone: localZone }).resolvedOptions().timeZone
    } catch {
      // Keep exact matching if the device zone is unavailable.
    }
  }
  const rows: (Clock & { time: string })[] = []
  const localRows: typeof rows = []
  for (const clock of settings.items) {
    let zone = clock.zone
    let time = ''
    try {
      const formatter = new Intl.DateTimeFormat('en-GB', {
        timeZone: clock.zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
      })
      time = formatter.format(at)
      if (smart) zone = formatter.resolvedOptions().timeZone
    } catch {
      // A saved zone may be unavailable on this device.
    }
    const target = smart && zone === local ? localRows : rows
    target.push({ ...clock, time })
  }
  return rows.concat(localRows)
}
