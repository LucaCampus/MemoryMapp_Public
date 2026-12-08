export function compareMemoryTimes(a?: string, b?: string): number {
  const first = a ? Date.parse(a) : Number.NaN
  const second = b ? Date.parse(b) : Number.NaN
  return (Number.isFinite(second) ? second : 0) - (Number.isFinite(first) ? first : 0)
}

export function formatMemoryTime(value?: string): string {
  if (!value) return ''
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value)
  const date = new Date(dateOnly ? `${value}T12:00:00` : value)
  if (!Number.isFinite(date.getTime())) return value
  return new Intl.DateTimeFormat('it-IT', dateOnly
    ? { dateStyle: 'medium' }
    : { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}
