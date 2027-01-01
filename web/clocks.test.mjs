import test from 'node:test'
import assert from 'node:assert/strict'
import { readings } from './src/lib/clocks.ts'

import { fmtClock, setDateFormats } from './src/lib/format.ts'

const home = 'Europe/Zurich', away = 'America/Vancouver'
const prefs = { mode: 'smart', items: [{ label: 'Home', zone: home }, { label: 'Vancouver', zone: away }] }
const when = new Date('2024-07-01T03:05:00Z')
test('smart switches on arrival and keeps each city’s time', () => {
  const [van, swiss] = readings(prefs, when, home)
  assert.deepEqual([van.label, van.time, swiss.time], ['Vancouver', '20:05', '05:05'])
  assert.deepEqual(readings(prefs, when, away), [swiss, van])
})
test('clock times follow each zone’s daylight saving schedule', () => {
  assert.deepEqual(readings(prefs, new Date('2024-03-20T12:00Z'), home).map(r => r.time), ['05:00', '13:00'])
  assert.equal(readings(prefs, new Date('2024-07-01T07:00Z'), home)[0].time, '00:00')
})
test('ordered, hidden and unavailable zones', () => {
  assert.equal(readings({...prefs, mode:'all'}, when, home)[0].label, 'Home')
  assert.deepEqual(readings({...prefs, mode:'hidden'}, when, home), [])
  assert.equal(readings({...prefs, items:[{zone:'Invalid'}]}, when, home)[0].time, '')
})

test('digital clocks use the personal time format or browser locale', () => {
  setDateFormats('auto', '24h')
  assert.equal(fmtClock('17:05'), '17:05')
  setDateFormats('auto', '12h')
  assert.equal(fmtClock('17:05'), '5:05 PM')
  setDateFormats('auto', 'auto')
  assert.equal(fmtClock('17:05'), new Date(2000, 0, 1, 17, 5).toLocaleTimeString(undefined, {hour:'2-digit', minute:'2-digit'}))
})

test('smart puts local aliases last and preserves saved zone names', () => {
  for (const [saved, device] of [['Asia/Kolkata', 'Asia/Calcutta'], ['Asia/Calcutta', 'Asia/Kolkata']]) {
    const items = [{ label: 'India', zone: saved }, { label: 'Colombo', zone: 'Asia/Colombo' }]
    // Colombo shares India's UTC offset but is a distinct zone.
    assert.deepEqual(readings({ mode: 'smart', items }, when, device).map(r => r.zone), ['Asia/Colombo', saved])
  }
})
