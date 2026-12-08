import type { KissEvent } from '../../shared/kiss.ts'
import { DEFAULT_KISS_TITLE } from '../../shared/kiss.ts'

export function mergeKissQueue(current: KissEvent[], incoming: KissEvent[], receiverId: string, completedIds: Set<string>): KissEvent[] {
  const unique = new Map<string, KissEvent>()
  for (const kiss of [...current, ...incoming]) {
    if (kiss.receiverId === receiverId && !kiss.consumedAt && !completedIds.has(kiss.id)) {
      unique.set(kiss.id, kiss)
    }
  }
  return [...unique.values()]
}

export function nextKissBatch(queue: KissEvent[]): KissEvent[] {
  const first = queue[0]
  if (!first) return []
  if (!isAnimatedKiss(first)) return [first]
  const batch: KissEvent[] = []
  for (const kiss of queue) {
    if (kiss.senderId !== first.senderId || !isAnimatedKiss(kiss)) break
    batch.push(kiss)
  }
  return batch
}

export function isAnimatedKiss(event: KissEvent): boolean {
  return !event.message || event.message.title === DEFAULT_KISS_TITLE || event.message.title.startsWith('BACINOO')
}
