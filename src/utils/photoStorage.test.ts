import assert from 'node:assert/strict'
import test from 'node:test'
import { backupStatusForDetailsEdit, backupStatusForPlacement, canRestoreCloudPhoto, isPhotoBackupPayload, shouldApplyRemotePhoto, shouldMarkUploadedPhotoBackedUp, type StoredPhoto } from './photoStorage.ts'

test('placing an existing cloud memory queues metadata while a new memory still queues its file', () => {
  const video: StoredPhoto = {
    id: 'video', kind: 'unplaced', title: 'Trip', description: '', reason: 'No GPS',
    image: new Blob(['video'], { type: 'video/mp4' }), backupStatus: 'backed-up',
  }
  assert.equal(backupStatusForPlacement(video, 'backup-pending'), 'metadata-pending')
  assert.equal(backupStatusForPlacement({ ...video, backupStatus: 'metadata-pending' }, 'backup-pending'), 'metadata-pending')
  assert.equal(backupStatusForPlacement({ ...video, backupStatus: 'backup-failed' }, 'backup-pending'), 'backup-pending')
  assert.equal(backupStatusForPlacement({ ...video, backupStatus: 'local-only' }, 'backup-pending'), 'backup-pending')
})

test('editing an already backed up video sends only its details', () => {
  const video: StoredPhoto = {
    id: 'video', kind: 'unplaced', title: 'Trip', description: '', reason: 'No GPS',
    image: new Blob(['video'], { type: 'video/mp4' }), backupStatus: 'backed-up',
  }
  assert.equal(backupStatusForDetailsEdit(video), 'metadata-pending')
  assert.equal(backupStatusForDetailsEdit({ ...video, backupStatus: 'backup-pending' }), 'backup-pending')
  assert.equal(shouldMarkUploadedPhotoBackedUp({ ...video, backupStatus: 'metadata-pending' }, { ...video, backupStatus: 'metadata-pending' }), true)
})

test('upload completion preserves edits and deletions made during the request', () => {
  const uploaded: StoredPhoto = {
    id: 'uploading-photo', kind: 'unplaced', title: 'Sunset', description: 'Original',
    reason: 'No GPS', image: new Blob(['original'], { type: 'image/jpeg' }),
    backupStatus: 'backup-pending', updatedAt: '2026-09-28T12:00:00.000Z',
  }
  assert.equal(shouldMarkUploadedPhotoBackedUp(structuredClone(uploaded), uploaded), true)
  assert.equal(shouldMarkUploadedPhotoBackedUp({ ...uploaded, title: 'Edited' }, uploaded), false)
  assert.equal(shouldMarkUploadedPhotoBackedUp({ ...uploaded, backupStatus: 'backup-failed' }, uploaded), false)
  assert.equal(shouldMarkUploadedPhotoBackedUp(undefined, uploaded), false)
})

test('explicit cloud recovery can replace an unchanged failed copy but never a concurrent edit or deletion', () => {
  const snapshot: StoredPhoto = {
    id: 'failed-photo', kind: 'unplaced', title: 'Sunset', description: 'Old description',
    reason: 'No GPS', image: new Blob(['unreadable'], { type: 'image/jpeg' }),
    backupStatus: 'backup-failed', updatedAt: '2026-09-28T12:00:00.000Z',
  }
  assert.equal(canRestoreCloudPhoto(structuredClone(snapshot), snapshot), true)
  assert.equal(canRestoreCloudPhoto(undefined, snapshot), false)
  assert.equal(canRestoreCloudPhoto({ ...snapshot, description: 'A new unsaved edit' }, snapshot), false)
  assert.equal(canRestoreCloudPhoto({ ...snapshot, backupStatus: 'backed-up' }, snapshot), false)
  assert.equal(canRestoreCloudPhoto({ ...snapshot, updatedAt: '2026-09-28T12:01:00.000Z' }, snapshot), false)
  assert.equal(canRestoreCloudPhoto({ ...snapshot, image: new Blob(['replacement']) }, snapshot), false)
  assert.equal(canRestoreCloudPhoto({ ...snapshot, thumbnail: new Blob(['cached thumbnail']) }, snapshot), true)
})

test('shouldApplyRemotePhoto protects a newer local placement from a stale cloud download', () => {
  assert.equal(
    shouldApplyRemotePhoto('2026-08-04T12:00:01.000Z', '2026-08-04T12:00:00.000Z'),
    false,
  )
  assert.equal(
    shouldApplyRemotePhoto('2026-08-04T12:00:00.000Z', '2026-08-04T12:00:00.000Z'),
    false,
  )
  assert.equal(
    shouldApplyRemotePhoto('2026-08-04T11:59:59.000Z', '2026-08-04T12:00:00.000Z'),
    true,
  )
  assert.equal(
    shouldApplyRemotePhoto(
      '2026-08-04T11:00:00.000Z',
      '2026-08-04T12:00:00.000Z',
      'backup-pending',
    ),
    false,
  )
})

test('isPhotoBackupPayload accepts placed and unplaced backup records', () => {
  assert.equal(
    isPhotoBackupPayload({
      photos: [
        {
          city: 'Milan',
          description: 'A brief note',
          id: 'placed',
          image: { dataUrl: 'data:image/jpeg;base64,AA==', type: 'image/jpeg' },
          kind: 'placed',
          lat: 45.46,
          lng: 9.18,
          place: 'Home',
          takenAt: '2026-05-27',
          title: 'Placed memory',
          tone: '#ef9aaa',
        },
        {
          id: 'unplaced',
          image: { dataUrl: 'data:image/jpeg;base64,AA==', type: 'image/jpeg' },
          kind: 'unplaced',
          reason: 'No GPS coordinates found',
          title: 'Unplaced memory',
        },
      ],
    }),
    true,
  )
})

test('isPhotoBackupPayload accepts older records without a description', () => {
  assert.equal(
    isPhotoBackupPayload({
      photos: [
        {
          city: 'Milan',
          id: 'legacy',
          image: { dataUrl: 'data:image/jpeg;base64,AA==', type: 'image/jpeg' },
          kind: 'placed',
          lat: 45.46,
          lng: 9.18,
          place: 'Home',
          takenAt: '2026-05-27',
          title: '',
          tone: '#ef9aaa',
        },
      ],
    }),
    true,
  )
})

test('isPhotoBackupPayload accepts video memories', () => {
  assert.equal(
    isPhotoBackupPayload({
      photos: [{
        id: 'video',
        image: { dataUrl: 'data:video/mp4;base64,AA==', type: 'video/mp4' },
        kind: 'unplaced',
        mediaType: 'video',
        reason: 'No GPS coordinates found',
        title: 'Video memory',
      }],
    }),
    true,
  )
})

test('isPhotoBackupPayload rejects incomplete backup records', () => {
  assert.equal(
    isPhotoBackupPayload({
      photos: [
        {
          id: 'broken',
          image: { dataUrl: 'data:image/jpeg;base64,AA==' },
          kind: 'placed',
          title: 'Broken memory',
        },
      ],
    }),
    false,
  )
})
