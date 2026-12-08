import assert from 'node:assert/strict'
import test from 'node:test'
import { canManagePhoto, canReplacePhotoInfo, photoOwnerId, photoPublisherLabel } from './photoOwner.ts'

test('only the selected poster can edit a memory', () => {
  assert.equal(photoOwnerId('Andrea🐙'), 'andrea')
  assert.equal(photoOwnerId('Sofia🐙'), 'sofia')
  assert.equal(canManagePhoto('Andrea🐙', 'andrea'), true)
  assert.equal(canManagePhoto('Andrea🐙', 'sofia'), false)
  assert.equal(canManagePhoto('Unknown user', 'andrea'), false)
})

test('temporary owner choices map to the two configured users', () => {
  assert.equal(photoOwnerId(photoPublisherLabel('andrea')), 'andrea')
  assert.equal(photoOwnerId(photoPublisherLabel('sofia')), 'sofia')
})

test('cloud replacements preserve poster identity and require the poster for changed details', () => {
  const current = { postedBy: 'Andrea🐙', title: 'Prima', description: '', kind: 'placed' as const,
    lat: 45, lng: 9, city: 'Milano', place: 'Duomo', reason: null, takenAt: '2026-01-01', tone: '#fff', createdAt: '2026-01-01' }
  assert.equal(canReplacePhotoInfo(current, current, null), true)
  assert.equal(canReplacePhotoInfo(current, { ...current, title: 'Dopo' }, 'sofia'), false)
  assert.equal(canReplacePhotoInfo(current, { ...current, title: 'Dopo' }, 'andrea'), true)
  assert.equal(canReplacePhotoInfo(current, { ...current, postedBy: 'Sofia🐙' }, 'andrea'), false)
})
