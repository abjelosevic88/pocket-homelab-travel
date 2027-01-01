export type ItineraryView = 'list' | 'month'

export function itineraryView(saved: string | null, dayCount: number): ItineraryView {
  if (saved === 'list' || saved === 'month') return saved
  return dayCount > 14 ? 'month' : 'list'
}

export function selectedDay(start: string, end: string, choice: string, today: string) {
  if (choice >= start && choice <= end) return choice
  return today >= start && today <= end ? today : start
}

// Bound the work to one month even on multi-year trips.
export function tripMonth(start: string, end: string, selected: string) {
  const month = selected.slice(0, 7)
  // Use UTC for civil dates so device clock changes cannot skip a calendar day.
  const first = start.startsWith(month) ? start : month + '-01'
  const cursor = new Date(first + 'T00:00:00Z')
  const offset = (cursor.getUTCDay() + 6) % 7
  const dates: string[] = []
  while (cursor.toISOString().startsWith(month)) {
    const day = cursor.toISOString().slice(0, 10)
    if (day > end) break
    dates.push(day)
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  const weeks = Array.from({ length: Math.ceil((offset + dates.length) / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, col) => dates[week * 7 + col - offset] ?? '')
  )
  const before = new Date(first + 'T00:00:00Z')
  before.setUTCDate(before.getUTCDate() - 1)
  return {
    dates, weeks,
    previous: first > start ? before.toISOString().slice(0, 10) : undefined,
    next: dates.at(-1)! < end ? cursor.toISOString().slice(0, 10) : undefined,
  }
}

// Consecutive nights in the same location share one row below bookings.
export function overnightBands(week: string[], locations: Record<string, string>) {
  const bands: { location: string; column: number; length: number }[] = []
  week.forEach((day, index) => {
    const location = day && locations[day]
    if (!location) return
    const previous = bands.at(-1)
    const column = index + 1
    if (previous && previous.location === location && previous.column + previous.length === column) {
      previous.length++
    } else {
      bands.push({ location, column, length: 1 })
    }
  })
  return bands
}

export function staySpan(week: string[], checkIn: string, checkOut: string) {
  const nights = week.filter(day => day && checkIn && checkIn.slice(0, 10) <= day && day < checkOut.slice(0, 10))
  if (!nights.length) return null
  return { column: week.indexOf(nights[0]) + 1, length: nights.length }
}
