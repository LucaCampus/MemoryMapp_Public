import assert from 'node:assert/strict'
import test from 'node:test'
import { needsHomeScreenInstall, subscriptionMatchesKey } from './pushSupport.ts'

test('iPhone and desktop-identifying iPad receive guidance only outside standalone mode', () => {
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const oldNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  try {
    for (const [userAgent, platform, touches, standalone, expected] of [
      ['iPhone', 'iPhone', 5, false, true],
      ['iPhone', 'iPhone', 5, true, false],
      ['Macintosh', 'MacIntel', 5, false, true],
      ['Macintosh', 'MacIntel', 0, false, false],
      ['Android Chrome', 'Linux', 5, false, false],
    ] as const) {
      Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
        userAgent, platform, maxTouchPoints: touches,
      } })
      Object.defineProperty(globalThis, 'window', { configurable: true, value: {
        matchMedia: () => ({ matches: standalone }),
      } })
      assert.equal(needsHomeScreenInstall(), expected)
    }
  } finally {
    if (oldWindow) Object.defineProperty(globalThis, 'window', oldWindow)
    else Reflect.deleteProperty(globalThis, 'window')
    if (oldNavigator) Object.defineProperty(globalThis, 'navigator', oldNavigator)
    else Reflect.deleteProperty(globalThis, 'navigator')
  }
})

test('subscription keys detect rotation and missing key information', () => {
  const subscription = (key: ArrayBuffer | null) => ({
    options: { applicationServerKey: key },
  }) as PushSubscription
  const key = new Uint8Array([1, 2, 3])
  assert.equal(subscriptionMatchesKey(subscription(key.buffer), key), true)
  assert.equal(subscriptionMatchesKey(subscription(new Uint8Array([1, 2, 4]).buffer), key), false)
  assert.equal(subscriptionMatchesKey(subscription(new Uint8Array([1, 2]).buffer), key), false)
  assert.equal(subscriptionMatchesKey(subscription(null), key), false)
})
