export type ItineraryView = 'list' | 'month'

export function itineraryView(saved: string | null, dayCount: number): ItineraryView {
  if (saved === 'list' || saved === 'month') return saved
  return dayCount > 14 ? 'month' : 'list'
}

export function selectedDay(days: string[], choice: string, today: string) {
  if (days.includes(choice)) return choice
  return days.includes(today) ? today : days[0]
}

// Only render weeks that intersect the trip. Empty cells keep Monday in column one.
export function tripMonth(days: string[], selected: string) {
  const dates = days.filter(day => day.startsWith(selected.slice(0, 7)))
  const start = days.indexOf(dates[0])
  const offset = (new Date(dates[0] + 'T12:00').getDay() + 6) % 7
  const weeks = Array.from({ length: Math.ceil((offset + dates.length) / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, col) => dates[week * 7 + col - offset] ?? '')
  )
  return { weeks, previous: days[start - 1], next: days[start + dates.length] }
}

export function staySpan(week: string[], checkIn: string, checkOut: string) {
  const nights = week.filter(day => day && checkIn && checkIn.slice(0, 10) <= day && day < checkOut.slice(0, 10))
  if (!nights.length) return null
  return { column: week.indexOf(nights[0]) + 1, length: nights.length }
}
