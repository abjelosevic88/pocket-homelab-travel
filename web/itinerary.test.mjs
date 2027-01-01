import test from 'node:test'
import assert from 'node:assert/strict'
import { dateRange } from './src/lib/format.ts'
import { itineraryView, selectedDay, staySpan, tripMonth } from './src/lib/itinerary.ts'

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
  assert.equal(selectedDay(days, days[2], days[1]), days[2])
  assert.equal(selectedDay(days, '2026-12-30', days[1]), days[1])
  assert.equal(selectedDay(days, '', '2027-01-10'), days[0])
})

test('partial weeks and navigation stay within trip dates across New Year', () => {
  const days = dateRange('2026-12-31', '2027-01-02')
  const december = tripMonth(days, days[0])
  assert.deepEqual(december.weeks, [['', '', '', days[0], '', '', '']])
  assert.equal(december.previous, undefined)
  assert.equal(december.next, days[1])
  const january = tripMonth(days, december.next)
  assert.deepEqual(january.weeks, [['', '', '', '', days[1], days[2], '']])
  assert.equal(january.next, undefined)
  assert.equal(january.previous, days[0])
})

test('six-week months and leap days keep every date exactly once', () => {
  for (const [first, last, count] of [['2026-03-01', '2026-03-31', 6], ['2024-02-01', '2024-02-29', 5]]) {
    const days = dateRange(first, last)
    const { weeks } = tripMonth(days, last)
    assert.equal(weeks.length, count)
    assert.deepEqual(weeks.flat().filter(Boolean), days)
  }
})

test('stays clip to visible nights and exclude checkout', () => {
  const days = dateRange('2026-03-01', '2026-03-05')
  const { weeks } = tripMonth(days, days[0])
  const stay = ['2026-02-28T16:00', '2026-03-04T10:00']
  assert.deepEqual(staySpan(weeks[0], ...stay), { column: 7, length: 1 })
  assert.deepEqual(staySpan(weeks[1], ...stay), { column: 1, length: 2 })
  assert.equal(staySpan(weeks[0], '', stay[1]), null)
  assert.equal(staySpan(weeks[1], days[0], days[1]), null)
})
