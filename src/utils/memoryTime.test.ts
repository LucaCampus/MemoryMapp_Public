import assert from 'node:assert/strict'
import test from 'node:test'
import { compareMemoryTimes, formatMemoryTime } from './memoryTime.ts'

test('memories from the same day sort by capture hour', () => {
  const times = ['2026-10-15T08:15:00.000Z', '2026-10-15T18:45:00.000Z', '2026-10-15T12:00:00.000Z']
  assert.deepEqual(times.sort(compareMemoryTimes), [
    '2026-10-15T18:45:00.000Z', '2026-10-15T12:00:00.000Z', '2026-10-15T08:15:00.000Z',
  ])
})

test('older date-only memories still sort and display without a made-up hour', () => {
  assert.ok(compareMemoryTimes('2026-10-15', '2026-10-14T23:00:00.000Z') < 0)
  assert.equal(formatMemoryTime('2026-10-15').includes(':'), false)
  assert.equal(formatMemoryTime('2026-10-15T18:45:00.000Z').includes(':'), true)
})
