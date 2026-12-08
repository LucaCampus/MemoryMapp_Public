import { dateMapUrl } from './dateLocation.ts'

export type DateActivity = {
  id: string
  ownerId: string
  title: string
  image: string
  imageCredit?: { author: string; sourceUrl: string; license: string; licenseUrl?: string }
  location: string
  mapUrl?: string
  itinerary: string
  durationMinutes: number
  version: number
}

export type DateProposal = {
  id: string
  senderId: string
  receiverId: string
  activities: DateActivity[]
  selectedId: string | null
  status: 'choosing' | 'scheduling' | 'confirmed' | 'completed'
  completedAt?: string
  slot: string
  timeZone: string
  offeredBy: string
  version: number
  createdAt: string
  updatedAt: string
}

export type DatesDocument = { activities: DateActivity[]; proposals: DateProposal[] }
export const emptyDates = (): DatesDocument => ({ activities: [], proposals: [] })

export type DatesAction =
  | { type: 'save-activity'; activity: DateActivity }
  | { type: 'delete-activity'; id: string; version: number }
  | { type: 'delete-proposal'; id: string; version: number }
  | { type: 'propose'; id: string; activityIds: string[]; slot: string; timeZone: string }
  | { type: 'choose'; id: string; activityId: string; version: number }
  | { type: 'counter'; id: string; slot: string; timeZone: string; version: number }
  | { type: 'accept'; id: string; version: number }
  | { type: 'complete'; id: string; version: number }

export class DatesValidationError extends Error {}
export class DatesConflictError extends Error {}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new DatesValidationError(message)
}
function id(value: unknown): asserts value is string {
  check(typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value), 'Invalid ID.')
}
function text(value: unknown, max: number): asserts value is string {
  check(typeof value === 'string' && value.trim().length > 0 && value.length <= max, 'Complete the required fields within their limits.')
}
function secureUrl(value: unknown): boolean {
  if (typeof value !== 'string' || value.length > 2000 || /\s/.test(value)) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password
  } catch { return false }
}
function validateSlot(slot: unknown, zone: unknown, now: number) {
  check(typeof slot === 'string' && Number.isFinite(Date.parse(slot)) && Date.parse(slot) > now,
    'Choose a future date and time.')
  check(typeof zone === 'string' && zone.length < 100, 'Invalid time zone.')
  try { new Intl.DateTimeFormat('it', { timeZone: zone }).format() } catch {
    throw new DatesValidationError('Invalid time zone.')
  }
}

export function applyDatesAction(document: DatesDocument, actor: string, partner: string, action: DatesAction, now = Date.now()): DatesDocument {
  check(action && typeof action === 'object', 'Invalid request.')
  check(actor !== partner, 'Choose a different recipient.')
  const next = structuredClone(document)
  if (action.type === 'save-activity') {
    const a = action.activity
    check(a && typeof a === 'object', 'Invalid activity.')
    id(a.id)
    text(a.title, 80); text(a.location, 160); text(a.itinerary, 2000)
    const mapUrl = a.mapUrl ? dateMapUrl(a.mapUrl) : undefined
    check(a.mapUrl === undefined || a.mapUrl === '' || mapUrl, 'Use a Google Maps, Apple Maps or OpenStreetMap link.')
    check(Number.isInteger(a.durationMinutes) && a.durationMinutes >= 15 && a.durationMinutes <= 2880,
      'Duration must be between 15 minutes and 48 hours.')
    check(typeof a.image === 'string' && a.image.length <= 220_000
      && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(a.image), 'Add a valid photo (up to 160 KB compressed).')
    if (a.imageCredit) {
      check(typeof a.imageCredit.author === 'string' && a.imageCredit.author.length <= 200
        && typeof a.imageCredit.license === 'string' && a.imageCredit.license.length <= 80
        && secureUrl(a.imageCredit.sourceUrl)
        && (a.imageCredit.licenseUrl === undefined || secureUrl(a.imageCredit.licenseUrl)), 'Invalid image credit.')
    }
    const existing = next.activities.find((item) => item.id === a.id)
    check(!existing || existing.ownerId === actor, 'This activity belongs to the other person.')
    if ((existing?.version ?? 0) !== a.version) throw new DatesConflictError('Activity changed. Refresh and try again.')
    check(existing || next.activities.filter((item) => item.ownerId === actor).length < 40, 'Your library can hold up to 40 ideas.')
    const saved = { id: a.id, ownerId: actor, title: a.title.trim(), location: a.location.trim(),
      ...(mapUrl ? { mapUrl } : {}), itinerary: a.itinerary.trim(), image: a.image,
      ...(a.imageCredit ? { imageCredit: a.imageCredit } : {}), durationMinutes: a.durationMinutes, version: a.version + 1 }
    next.activities = [...next.activities.filter((item) => item.id !== a.id), saved]
    return next
  }
  if (action.type === 'delete-activity') {
    id(action.id)
    const existing = next.activities.find((a) => a.id === action.id)
    check(existing && existing.ownerId === actor, 'Invalid activity.')
    if (existing.version !== action.version) throw new DatesConflictError('Activity changed. Refresh and try again.')
    next.activities = next.activities.filter((a) => a.id !== action.id)
    return next
  }
  if (action.type === 'propose') {
    id(action.id)
    // Repeating a request after a network timeout cannot create a second proposal.
    if (next.proposals.some((p) => p.id === action.id)) throw new DatesConflictError('Invitation already sent. Refresh to view it.')
    check(Array.isArray(action.activityIds) && action.activityIds.length >= 1 && action.activityIds.length <= 6
      && new Set(action.activityIds).size === action.activityIds.length, 'Select 1 to 6 different ideas.')
    const activities = action.activityIds.map((activityId) => {
      const activity = next.activities.find((a) => a.id === activityId && a.ownerId === actor)
      check(activity, 'An idea is no longer in your library.')
      return activity
    })
    validateSlot(action.slot, action.timeZone, now)
    check(next.proposals.length < 100, 'You have reached the limit of 100 invitations.')
    next.proposals.unshift({ id: action.id, senderId: actor, receiverId: partner, activities,
      selectedId: null, status: 'choosing', slot: action.slot, timeZone: action.timeZone,
      offeredBy: actor, version: 1, createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString() })
    return next
  }
  id(action.id)
  const proposal = next.proposals.find((p) => p.id === action.id)
  check(proposal && [proposal.senderId, proposal.receiverId].includes(actor), 'Invitation not found.')
  if (proposal.version !== action.version) throw new DatesConflictError('New response received. Refresh and try again.')
  if (action.type === 'delete-proposal') {
    check(proposal.senderId === actor, 'Only the sender can delete an invitation.')
    next.proposals = next.proposals.filter((p) => p.id !== action.id)
    return next
  }
  if (action.type === 'choose') {
    check(proposal.status === 'choosing' && proposal.receiverId === actor, 'Only the recipient can choose an activity.')
    check(proposal.activities.some((a) => a.id === action.activityId), 'Invalid activity.')
    proposal.selectedId = action.activityId
    proposal.status = 'scheduling'
  } else if (action.type === 'complete') {
    check(proposal.status === 'confirmed', 'Only a confirmed date can be completed.')
    proposal.status = 'completed'
    proposal.completedAt = new Date(now).toISOString()
  } else if (action.type === 'accept' || action.type === 'counter') {
    check(proposal.status === 'scheduling' && proposal.offeredBy !== actor, 'Wait for the other person to respond.')
    if (action.type === 'accept') {
      validateSlot(proposal.slot, proposal.timeZone, now)
      proposal.status = 'confirmed'
    } else {
      validateSlot(action.slot, action.timeZone, now)
      proposal.slot = action.slot
      proposal.timeZone = action.timeZone
      proposal.offeredBy = actor
    }
  } else throw new DatesValidationError('Invalid action.')
  proposal.version += 1
  proposal.updatedAt = new Date(now).toISOString()
  return next
}
