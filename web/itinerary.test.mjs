import test from 'node:test'
import assert from 'node:assert/strict'
import { dateRange } from './src/lib/format.ts'
import { overnightBands, itineraryView, selectedDay, staySpan, tripMonth } from './src/lib/itinerary.ts'

test('List through two weeks, Month after that, explicit choices always win', () => {
  assert.equal(itineraryView(null, 1), 'list')
  assert.equal(itineraryView(null, 14), 'list')
  assert.equal(itineraryView(null, 15), 'month')
  assert.equal(itineraryView('invalid', 15), 'month')
  assert.equal(itineraryView('month', 2), 'month')
  assert.equal(itineraryView('list', 90), 'list')
})

test('use the selected day, then today, then the first trip day when dates change', () => {
  const days = dateRange('2026-12-31', '2027-01-02')
  assert.equal(selectedDay(days[0], days.at(-1), days[2], days[1]), days[2])
  assert.equal(selectedDay(days[0], days.at(-1), '2026-12-30', days[1]), days[1])
  assert.equal(selectedDay(days[0], days.at(-1), '', '2027-01-10'), days[0])
})

test('partial weeks and navigation stay within trip dates across New Year', () => {
  const days = dateRange('2026-12-31', '2027-01-02')
  const december = tripMonth(days[0], days.at(-1), days[0])
  assert.deepEqual(december.weeks, [['', '', '', days[0], '', '', '']])
  assert.equal(december.previous, undefined)
  assert.equal(december.next, days[1])
  const january = tripMonth(days[0], days.at(-1), december.next)
  assert.deepEqual(january.weeks, [['', '', '', '', days[1], days[2], '']])
  assert.equal(january.next, undefined)
  assert.equal(january.previous, days[0])
})

test('six-week months and leap days keep every date exactly once', () => {
  for (const [first, last, count] of [['2026-03-01', '2026-03-31', 6], ['2024-02-01', '2024-02-29', 5]]) {
    const days = dateRange(first, last)
    const { weeks } = tripMonth(days[0], days.at(-1), last)
    assert.equal(weeks.length, count)
    assert.deepEqual(weeks.flat().filter(Boolean), days)
  }
})

test('stays clip to visible nights and exclude checkout', () => {
  const days = dateRange('2026-03-01', '2026-03-05')
  const { weeks } = tripMonth(days[0], days.at(-1), days[0])
  const stay = ['2026-02-28T16:00', '2026-03-04T10:00']
  assert.deepEqual(staySpan(weeks[0], ...stay), { column: 7, length: 1 })
  assert.deepEqual(staySpan(weeks[1], ...stay), { column: 1, length: 2 })
  assert.equal(staySpan(weeks[0], '', stay[1]), null)
  assert.equal(staySpan(weeks[1], days[0], days[1]), null)
})

test('multi-year trips reach dates beyond day 400 without rendering the entire trip', () => {
  const month = tripMonth('2024-01-01', '2029-06-01', '2028-02-29')
  assert.equal(month.dates.length, 29)
  assert.equal(month.previous, '2028-01-31')
  assert.equal(month.next, '2028-03-01')
})

test('a one-day Sunday trip only has one selectable day', () => {
  const day = '2026-03-01'
  const month = tripMonth(day, day, day)
  assert.deepEqual(month.weeks, [['', '', '', '', '', '', day]])
  assert.equal(month.previous, undefined)
  assert.equal(month.next, undefined)
})

test('civil dates survive timezone changes and the last possible four-digit year', () => {
  const { dates } = tripMonth('2011-12-29', '2011-12-31', '2011-12-30')
  assert.deepEqual(dates, ['2011-12-29', '2011-12-30', '2011-12-31'])
  assert.deepEqual(tripMonth('9999-12-31', '9999-12-31', '9999-12-31').dates, ['9999-12-31'])
})

test('overnights group only adjacent matching nights within each week', () => {
  const { weeks, dates } = tripMonth('2027-01-02', '2027-01-07', '2027-01-02')
  const locations = Object.fromEntries(dates.map(day => [day, 'Camp']))
  delete locations[dates[3]]
  locations[dates[5]] = 'Hut'
  assert.deepEqual(overnightBands(weeks[0], locations), [{ location: 'Camp', column: 6, length: 2 }])
  assert.deepEqual(overnightBands(weeks[1], locations), [
    { location: 'Camp', column: 1, length: 1 },
    { location: 'Camp', column: 3, length: 1 },
    { location: 'Hut', column: 4, length: 1 },
  ])
  assert.deepEqual(overnightBands(weeks[0], {}), [])
})
