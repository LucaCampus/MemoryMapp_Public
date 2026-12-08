import assert from 'node:assert/strict'
import test from 'node:test'
import { configuredUserById, USERS } from './mapConfig.ts'

test('startup exposes two valid, distinct configured users', () => {
  assert.equal(USERS.length, 2)
  assert.equal(new Set(USERS.map((user) => user.id)).size, USERS.length)

  for (const user of USERS) {
    assert.match(user.id, /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/)
    assert.ok(user.label.trim())
    assert.equal(configuredUserById(user.id), user)
  }
})

test('unknown user IDs cannot create a session', () => {
  assert.equal(configuredUserById('missing-user'), null)
  assert.equal(configuredUserById(null), null)
})
