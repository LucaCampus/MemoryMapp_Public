export type EventUserId = 'andrea' | 'sofia'

export type EventComment = {
  id: string
  userId: EventUserId
  body: string
  createdAt: string
}

export type MemoryEvent = {
  id: string
  title: string
  date: string
  description: string
  photoIds: string[]
  createdBy: EventUserId
  createdAt: string
  ratings: Partial<Record<EventUserId, number>>
  ratingScale?: 10
  cancelledAt?: string
  cancelledBy?: EventUserId
  comments: EventComment[]
}

export type EventAction =
  | { action: 'create'; id: string; userId: EventUserId; title: string; date: string; description: string; photoIds: string[] }
  | { action: 'update'; id: string; userId: EventUserId; title: string; date: string; description: string; photoIds: string[] }
  | { action: 'rate'; id: string; userId: EventUserId; rating: number }
  | { action: 'cancel' | 'restore'; id: string; userId: EventUserId }
  | { action: 'comment'; id: string; userId: EventUserId; body: string }
