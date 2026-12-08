export type DiagnosticEntry = {
  id: string
  at: string
  level: 'error' | 'warning' | 'info'
  message: string
}

const KEY = 'mapmemory.portfolio.diagnostics.v1'
const EVENT = 'mapmemory-diagnostics-change'
const MAX_ENTRIES = 100
let installed = false

export function describeDiagnosticError(value: unknown): string {
  if (value instanceof Error) return `${value.name}: ${value.message}`
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (value && typeof value === 'object') {
    // Safari can throw DOMException or cross-realm errors that are not instanceof Error.
    const details = value as Record<string, unknown>
    const name = typeof details.name === 'string' ? details.name : 'Error'
    const message = typeof details.message === 'string' ? details.message
      : typeof details.error === 'string' ? details.error : ''
    const status = typeof details.status === 'number' ? ` (HTTP ${details.status})` : ''
    const code = typeof details.code === 'number' || typeof details.code === 'string'
      ? ` [code ${details.code}]` : ''
    if (message || status || code) return `${name}${status}${code}: ${message}`
  }
  return '[details omitted]'
}

function redact(value: string): string {
  return value
    .replace(/Bearer\s+[^\s,;]+/gi, 'Bearer [redacted]')
    .replace(/(access[_ -]?key\s*[:=]\s*)[^\s,;]+/gi, '$1[redacted]')
    .slice(0, 600)
}

export function readDiagnostics(): DiagnosticEntry[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(stored) ? stored.filter((item): item is DiagnosticEntry =>
      Boolean(item && typeof item === 'object' && typeof item.message === 'string' && typeof item.at === 'string')) : []
  } catch {
    return []
  }
}

export function recordDiagnostic(level: DiagnosticEntry['level'], message: string): void {
  try {
    const entry = { id: crypto.randomUUID(), at: new Date().toISOString(), level, message: redact(message) }
    localStorage.setItem(KEY, JSON.stringify([entry, ...readDiagnostics()].slice(0, MAX_ENTRIES)))
    window.dispatchEvent(new Event(EVENT))
  } catch {
    // Diagnostics must never interrupt the app when browser storage is full or disabled.
  }
}

export function clearDiagnostics(): void {
  try { localStorage.removeItem(KEY) } catch { /* Storage may be disabled. */ }
  window.dispatchEvent(new Event(EVENT))
}

export function subscribeDiagnostics(listener: () => void): () => void {
  window.addEventListener(EVENT, listener)
  return () => window.removeEventListener(EVENT, listener)
}

export function installDiagnostics(): void {
  if (installed) return
  installed = true
  for (const level of ['error', 'warn'] as const) {
    const original = console[level].bind(console)
    console[level] = (...args: unknown[]) => {
      recordDiagnostic(level === 'warn' ? 'warning' : 'error', args.map(describeDiagnosticError).join(' '))
      original(...args)
    }
  }
  window.addEventListener('error', (event) => recordDiagnostic('error', event.message || 'Unexpected app error'))
  window.addEventListener('unhandledrejection', (event) => recordDiagnostic('error', `Unfinished operation: ${describeDiagnosticError(event.reason)}`))
}

export function interpretDiagnostic(message: string): string {
  if (/ancora da sincronizzare/i.test(message)) return message.split('\n')[0]
  if (/save every imported memory|save placed photo|indexeddb|quotaexceeded/i.test(message))
    return 'Local save may have failed. Check that this memory remains after reopening the app; free storage or export a backup.'
  if (/cloud upload|could not upload cloud photo|media upload failed/i.test(message))
    return 'Cloud backup did not finish. The local copy may still be available; check its backup badge and retry sync.'
  if (/cloud synchronization failed|photo synchronization failed|favorite places synchronization failed/i.test(message))
    return 'Cloud synchronization stopped. The technical details below identify which stage failed; retry after checking the connection.'
  if (/could not download cloud photo|cloud refresh failed/i.test(message))
    return 'Cloud refresh could not complete. The technical details may identify whether storage, the server, or the connection failed.'
  if (/unauthorized|access key|401/i.test(message))
    return 'Cloud access was rejected. Check the access key in Cloud settings.'
  if (/permission denied|geolocation|location/i.test(message))
    return 'Location was unavailable. Check the iPhone location permission for this web app.'
  if (/service worker/i.test(message))
    return 'Offline support could not start. Reopen the app while connected to the internet.'
  return 'The app reported an issue. Technical details are shown below.'
}
