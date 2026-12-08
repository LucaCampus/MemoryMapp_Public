import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const worker = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8')

function harness(failClients = false, noWindows = false, enablePlanner = false) {
  const listeners = new Map<string, (event: unknown) => void>()
  const notifications: { title: string; options: { body: string; icon?: string; badge?: string } }[] = []
  let focused = false
  let opened = false
  let openedUrl = ''
  const messages: unknown[] = []
  const source = worker.replace(/const DATE_PLANNER_ENABLED = (?:true|false)/, `const DATE_PLANNER_ENABLED = ${enablePlanner}`)
  runInNewContext(source, { URL, self: {
    addEventListener: (name: string, fn: (event: unknown) => void) => listeners.set(name, fn),
    location: { origin: 'https://mapmemory.test' },
    registration: { showNotification: async (title: string, options: { body: string }) => {
      notifications.push({ title, options })
    } },
    clients: {
      matchAll: async () => {
        if (failClients) throw new Error('Client lookup failed')
        if (noWindows) return []
        return [{ url: 'https://mapmemory.test/', postMessage: (value: unknown) => messages.push(value), focus: async () => { focused = true } }]
      },
      openWindow: async (url: string) => { opened = true; openedUrl = url },
    },
  } })
  return { listeners, notifications, messages, focused: () => focused, opened: () => opened, openedUrl: () => openedUrl }
}

for (const payload of [null, [], 42, { title: { invalid: true }, body: null }, { title: 'A kiss', body: 'Hello' }]) {
  test(`push displays a notification for ${JSON.stringify(payload)}`, async () => {
    const h = harness()
    let completed: Promise<unknown> | undefined
    h.listeners.get('push')!({ data: { json: () => payload }, waitUntil: (p: Promise<unknown>) => { completed = p } })
    await completed
    assert.equal(h.notifications.length, 1)
    assert.equal(typeof h.notifications[0].title, 'string')
    assert.equal(typeof h.notifications[0].options.body, 'string')
  })
}

test('a client lookup failure cannot suppress notification display', async () => {
  const h = harness(true)
  let completed: Promise<unknown> | undefined
  h.listeners.get('push')!({ waitUntil: (p: Promise<unknown>) => { completed = p } })
  await assert.rejects(completed!, /Client lookup failed/)
  assert.equal(h.notifications.length, 1)
})

test('custom kiss text reaches the notification with the heart icon and status badge', async () => {
  const h = harness()
  let completed: Promise<unknown> | undefined
  h.listeners.get('push')!({ data: { json: () => ({ title: 'A little kiss', body: 'Thinking of you', kissId: 'kiss-1' }) }, waitUntil: (p: Promise<unknown>) => { completed = p } })
  await completed
  assert.equal(h.notifications[0].title, 'A little kiss')
  assert.equal(h.notifications[0].options.body, 'Thinking of you')
  assert.equal(h.notifications[0].options.icon, '/kiss-icon.png')
  assert.equal(h.notifications[0].options.badge, '/kiss-badge.png')
})

test('date notification click routes the existing app to its proposal', async () => {
  const h = harness(false, false, true)
  let completed: Promise<unknown> | undefined
  h.listeners.get('notificationclick')!({ notification: { close: () => {}, data: { url: '/#dates/proposal-one' } }, waitUntil: (p: Promise<unknown>) => { completed = p } })
  await completed
  assert.equal(h.focused(), true)
  assert.equal(JSON.stringify(h.messages), JSON.stringify([{ type: 'open-dates', url: 'https://mapmemory.test/#dates/proposal-one' }]))
})

test('a notification cannot send the app to an external destination', async () => {
  const h = harness()
  let completed: Promise<unknown> | undefined
  h.listeners.get('notificationclick')!({ notification: { close: () => {}, data: { url: 'https://evil.test/#dates' } }, waitUntil: (p: Promise<unknown>) => { completed = p } })
  await completed
  assert.equal(h.messages.length, 0)
  assert.equal(h.focused(), true)
})

test('date notification opens the proposal URL when no app window exists', async () => {
  const h = harness(false, true, true)
  let completed: Promise<unknown> | undefined
  h.listeners.get('notificationclick')!({ notification: { close: () => {}, data: { url: '/#dates/proposal-one' } }, waitUntil: (p: Promise<unknown>) => { completed = p } })
  await completed
  assert.equal(h.openedUrl(), 'https://mapmemory.test/#dates/proposal-one')
})

test('date pushes refresh the planner rather than announcing a kiss', async () => {
  const h = harness(false, false, true)
  let completed: Promise<unknown> | undefined
  h.listeners.get('push')!({ data: { json: () => ({ type: 'date-updated', title: 'Appuntamenti', body: 'Hai una proposta di appuntamento in attesa', url: '/#dates/test' }) }, waitUntil: (p: Promise<unknown>) => { completed = p } })
  await completed
  assert.equal(h.notifications[0].options.body, 'Hai una proposta di appuntamento in attesa')
  assert.equal(JSON.stringify(h.messages), JSON.stringify([{ type: 'date-updated' }]))
})

test('hidden planner never exposes invitation text or opens a date screen', async () => {
  const h = harness(false, true)
  let completed: Promise<unknown> | undefined
  h.listeners.get('push')!({ data: { json: () => ({ type: 'date-updated', title: 'Appuntamenti', body: 'Hai una proposta di appuntamento in attesa', url: '/#dates/test' }) }, waitUntil: (p: Promise<unknown>) => { completed = p } })
  await completed
  assert.equal(h.notifications[0].title, 'MemoryMapp')
  assert.equal(h.notifications[0].options.body.includes('appuntamento'), false)
  h.listeners.get('notificationclick')!({ notification: { close: () => {}, data: { url: '/#dates/test' } }, waitUntil: (p: Promise<unknown>) => { completed = p } })
  await completed
  assert.equal(h.openedUrl(), 'https://mapmemory.test/')
})

test('notification click focuses the app without reloading unsaved work', async () => {
  const h = harness()
  let completed: Promise<unknown> | undefined
  h.listeners.get('notificationclick')!({ notification: { close: () => {} }, waitUntil: (p: Promise<unknown>) => { completed = p } })
  await completed
  assert.equal(h.focused(), true)
  assert.equal(h.opened(), false)
})

test('photo pushes use the app icon and refresh photos without announcing a kiss', async () => {
  const h = harness()
  let completed: Promise<unknown> | undefined
  h.listeners.get('push')!({ data: { json: () => ({ type: 'photo-updated', title: 'New photo updated', url: '/#memories' }) }, waitUntil: (p: Promise<unknown>) => { completed = p } })
  await completed
  assert.equal(h.notifications[0].title, 'New photo updated')
  assert.equal(h.notifications[0].options.icon, '/icon-192.png')
  assert.equal(JSON.stringify(h.messages), JSON.stringify([{ type: 'photo-updated' }]))
})

for (const noWindows of [false, true]) {
  test(`photo notification opens All memories with existing window: ${!noWindows}`, async () => {
    const h = harness(false, noWindows)
    let completed: Promise<unknown> | undefined
    h.listeners.get('notificationclick')!({ notification: { close: () => {}, data: { url: '/#memories' } }, waitUntil: (p: Promise<unknown>) => { completed = p } })
    await completed
    if (noWindows) assert.equal(h.openedUrl(), 'https://mapmemory.test/#memories')
    else {
      assert.equal(h.focused(), true)
      assert.equal(JSON.stringify(h.messages), JSON.stringify([{ type: 'open-memories' }]))
    }
  })
}
