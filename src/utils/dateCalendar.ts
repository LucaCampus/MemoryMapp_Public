import type { DateActivity, DateProposal } from '../../shared/dates'

function details(activity: DateActivity, proposal: DateProposal, appUrl: string): string {
  return [activity.itinerary, activity.mapUrl, appUrl ? `${appUrl}#dates/${encodeURIComponent(proposal.id)}` : ''].filter(Boolean).join('\n\n')
}

function times(activity: DateActivity, proposal: DateProposal) {
  const start = new Date(proposal.slot)
  const end = new Date(start.getTime() + activity.durationMinutes * 60_000)
  const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  return { start: stamp(start), end: stamp(end) }
}

export function googleCalendarUrl(activity: DateActivity, proposal: DateProposal, appUrl: string): string {
  const { start, end } = times(activity, proposal)
  const query = new URLSearchParams({ action: 'TEMPLATE', text: activity.title, dates: `${start}/${end}`,
    stz: proposal.timeZone, etz: proposal.timeZone, details: details(activity, proposal, appUrl), location: activity.location })
  return `https://calendar.google.com/calendar/r/eventedit?${query}`
}

function escapeIcs(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,')
}

export function calendarFile(activity: DateActivity, proposal: DateProposal, appUrl: string): string {
  const { start, end } = times(activity, proposal)
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MemoryMapp//Dates//IT', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:${proposal.id}@memorymapp`, `DTSTAMP:${start}`, `DTSTART:${start}`, `DTEND:${end}`,
    `SUMMARY:${escapeIcs(activity.title)}`, `LOCATION:${escapeIcs(activity.location)}`,
    `DESCRIPTION:${escapeIcs(details(activity, proposal, appUrl))}`, 'END:VEVENT', 'END:VCALENDAR']
  return `${lines.join('\r\n')}\r\n`
}
