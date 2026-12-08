import assert from 'node:assert/strict'
import test from 'node:test'
import type { KissEvent } from '../../shared/kiss.ts'
import { isAnimatedKiss, mergeKissQueue, nextKissBatch } from './kissQueue.ts'

const kiss = (id: string, overrides: Partial<KissEvent> = {}): KissEvent => ({
  id, senderId: 'sender', senderLabel: 'Sender', receiverId: 'receiver',
  createdAt: '2026-09-28T12:00:00Z', consumedAt: null, ...overrides,
})

test('consecutive kisses from one sender share a visit and each keeps its description', () => {
  const pending = [kiss('1'), kiss('2'), kiss('3')]
  assert.deepEqual(nextKissBatch(mergeKissQueue([], pending, 'receiver', new Set())), pending)
})

test('polling appends new arrivals without duplicating or reordering the visit', () => {
  const queue = mergeKissQueue([kiss('1'), kiss('2')], [kiss('3'), kiss('2'), kiss('1')], 'receiver', new Set())
  assert.deepEqual(queue.map((event) => event.id), ['1', '2', '3'])
})

test('completed and consumed kisses and other receivers cannot enter a visit', () => {
  const pending = [kiss('done'), kiss('consumed', { consumedAt: '2026-09-28T13:00:00Z' }), kiss('other', { receiverId: 'other' }), kiss('new')]
  assert.deepEqual(mergeKissQueue([], pending, 'receiver', new Set(['done'])), [kiss('new')])
})

test('senders get separate visits and arrivals during departure remain pending', () => {
  const queue = [kiss('1'), kiss('other', { senderId: 'other' }), kiss('2')]
  const displayed = nextKissBatch(queue)
  assert.deepEqual(displayed.map((event) => event.id), ['1'])
  const completed = new Set(displayed.map((event) => event.id))
  const remaining = mergeKissQueue(queue, [kiss('3')], 'receiver', completed)
  assert.deepEqual(remaining.map((event) => event.id), ['other', '2', '3'])
  assert.deepEqual(nextKissBatch([]), [])
})

test('another notification interrupts a run of kisses', () => {
  const message = { title: 'Other message', body: 'hello' }
  assert.deepEqual(nextKissBatch([kiss('1'), kiss('2'), kiss('other', { message }), kiss('3')]).map(({ id }) => id), ['1', '2'])
  assert.deepEqual(nextKissBatch([kiss('other', { message }), kiss('3')]).map(({ id }) => id), ['other'])
})

test('only kisses use the full-screen animation', () => {
  assert.equal(isAnimatedKiss(kiss('default')), true)
  assert.equal(isAnimatedKiss(kiss('kiss', { message: { title: '💋BACINOOO', body: 'ti amo' } })), true)
  assert.equal(isAnimatedKiss(kiss('tongue', { message: { title: '👅LINGUETTAAA', body: 'ti amo' } })), false)
  assert.equal(isAnimatedKiss(kiss('sad', { message: { title: '😭😭😭', body: '' } })), false)
})
