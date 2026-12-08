import type { DatesAction, DatesDocument } from '../../shared/dates.ts'
import { readCloudAccessKey } from './cloudCredentials'

export async function datesRequest(userId: string, action?: DatesAction): Promise<{ document: DatesDocument; notificationSent?: boolean }> {
  const key = readCloudAccessKey()
  if (!key) throw new Error('Connettiti al cloud nelle impostazioni della mappa per condividere gli appuntamenti.')
  const response = await fetch(`/api/dates?userId=${encodeURIComponent(userId)}`, {
    method: action ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${key}`, ...(action ? { 'Content-Type': 'application/json' } : {}) },
    body: action ? JSON.stringify(action) : undefined,
    cache: 'no-store', signal: AbortSignal.timeout(25_000),
  })
  if (!(response.headers.get('content-type') ?? '').includes('application/json')) {
    throw new Error('Gli appuntamenti non sono disponibili offline. Apri l’app connessa.')
  }
  const body = await response.json()
  if (!response.ok) throw new Error(body.error || 'Connessione non riuscita. Riprova.')
  return action ? body : { document: body }
}

export async function prepareDateImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Scegli una foto.')
  if (file.size > 25 * 1024 * 1024) throw new Error('Scegli una foto di meno di 25 MB.')
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    const ratio = Math.min(1, 800 / Math.max(image.naturalWidth, image.naturalHeight))
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Impossibile preparare questa foto.')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.82, 0.65, 0.45, 0.3]) {
      const data = canvas.toDataURL('image/jpeg', quality)
      if (data.length <= 220_000) return data
    }
    throw new Error('Foto troppo grande. Scegli un’immagine più piccola.')
  } finally { URL.revokeObjectURL(url) }
}

export function localSlot(iso: string): string {
  const date = new Date(iso)
  if (!Number.isFinite(date.getTime())) return ''
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

export function dateTimeLabel(iso: string, zone?: string): string {
  return new Intl.DateTimeFormat('it-IT', { dateStyle: 'full', timeStyle: 'short', timeZone: zone }).format(new Date(iso))
}

export function durationLabel(minutes: number) {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return [hours ? `${hours} h` : '', rest ? `${rest} min` : ''].filter(Boolean).join(' ')
}
