export const DEFAULT_KISS_TITLE = '\u{1F48B}BACINOOO'
export const DEFAULT_TONGUE_TITLE = '\u{1F445}LINGUETTAAA'
export const DEFAULT_KISS_BODY = 'ti amo'
export const KISS_TITLE_MAX_LENGTH = 80
export const KISS_BODY_MAX_LENGTH = 240
export type KissMessage = { title: string; body: string }
export const COMPLAINT_TITLE = 'Change request 😡'

export function emotionEmojiFromTitle(title?: string): string | null {
  if (!title || title.startsWith('💋') || title.startsWith('BACINOO')) return '💋'
  if (title.startsWith('👅') || title.startsWith('LINGUETTA')) return '👅'
  if (title.startsWith('😡')) return '😡'
  if (title.startsWith('😭')) return '😭'
  if (title.startsWith('🥺')) return '🥺'
  return null
}

export type KissEvent = {
  message?: KissMessage
  consumedAt: string | null
  createdAt: string
  // Legacy records may contain an expiry; it no longer limits delivery.
  expiresAt?: string
  id: string
  receiverId: string
  senderId: string
  senderLabel: string
}

export type KissDelivery = {
  configured: boolean
  sent: number
}
