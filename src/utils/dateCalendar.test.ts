import assert from 'node:assert/strict'
import test from 'node:test'
import { calendarFile, googleCalendarUrl } from './dateCalendar.ts'
import type { DateActivity, DateProposal } from '../../shared/dates.ts'

const activity: DateActivity = { id: 'picnic', ownerId: 'andrea', title: 'Picnic, insieme', image: '', location: 'Lago; Como', itinerary: 'Passeggiata\nPicnic', durationMinutes: 90, version: 1 }
const proposal: DateProposal = { id: 'date-1', senderId: 'andrea', receiverId: 'sofia', activities: [activity], selectedId: 'picnic', status: 'confirmed', slot: '2026-10-18T15:00:00.000Z', timeZone: 'Europe/Rome', offeredBy: 'andrea', version: 3, createdAt: '', updatedAt: '' }

test('confirmed date calendar links include time, duration and place', () => {
  const url = new URL(googleCalendarUrl(activity, proposal, 'https://example.com/'))
  assert.equal(url.searchParams.get('dates'), '20261018T150000Z/20261018T163000Z')
  assert.equal(url.searchParams.get('location'), 'Lago; Como')
  assert.match(url.searchParams.get('details') || '', /#dates\/date-1/)
  const ics = calendarFile(activity, proposal, 'https://example.com/')
  assert.match(ics, /DTSTART:20261018T150000Z\r\nDTEND:20261018T163000Z/)
  assert.match(ics, /SUMMARY:Picnic\\, insieme/)
  assert.match(ics, /LOCATION:Lago\\; Como/)
  assert.match(ics, /DESCRIPTION:Passeggiata\\nPicnic/)
})
