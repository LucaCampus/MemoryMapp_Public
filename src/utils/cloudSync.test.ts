import assert from 'node:assert/strict'
import test from 'node:test'
import {
  canConfirmExistingVideoUpload,
  canUpdateExistingVideoMetadata,
  choosePhotoSyncDirection,
  chooseSyncDirection,
  retryCloudOperation,
} from './cloudSync.ts'
import type { CloudPhoto } from '../../shared/cloudPhoto.ts'
import type { StoredPhoto } from './photoStorage.ts'
import { CloudPhotoStorageError } from './cloudPhotoStorage.ts'

test('an already uploaded video with matching cloud metadata is confirmed without sending its bytes again', () => {
  const local: StoredPhoto = {
    id: 'trip', kind: 'unplaced', title: 'Trip', description: '', reason: 'No GPS',
    image: new Blob(['video'], { type: 'video/mp4' }), mediaType: 'video',
    originalName: 'trip.mp4', backupStatus: 'backup-pending', updatedAt: '2026-10-19T17:16:35.000Z',
  }
  const remote: CloudPhoto = {
    id: 'trip', kind: 'unplaced', title: 'Trip', description: '', reason: 'No GPS',
    imageSize: 5, mediaType: 'video', mimeType: 'video/mp4', originalName: 'trip.mp4',
    city: null, place: null, lat: null, lng: null, takenAt: null, tone: '#d9859f',
    createdAt: '2026-10-19T17:15:00.000Z', updatedAt: '2026-10-19T17:15:29.000Z', schemaVersion: 2,
  }
  assert.equal(canConfirmExistingVideoUpload(local, remote), true)
  assert.equal(canConfirmExistingVideoUpload({ ...local, title: 'Edited' }, remote), false)
  assert.equal(canConfirmExistingVideoUpload({ ...local, backupStatus: 'backed-up' }, remote), false)
  assert.equal(canUpdateExistingVideoMetadata({ ...local, title: 'Edited' }, remote), true)
  assert.equal(canUpdateExistingVideoMetadata({ ...local, image: new Blob(['different'], { type: 'video/mp4' }) }, remote), false)
})

test('a backed-up video is not resent for an older cloud catalog timestamp', () => {
  assert.equal(choosePhotoSyncDirection(
    { backupStatus: 'backed-up', kind: 'placed', updatedAt: '2026-10-19T17:17:00.000Z' },
    { kind: 'placed', updatedAt: '2026-10-19T17:16:00.000Z' },
  ), 'none')
})

test('chooseSyncDirection downloads records missing a local timestamp', () => {
  assert.equal(chooseSyncDirection(undefined, '2026-07-22T12:00:00.000Z'), 'download')
})

test('chooseSyncDirection selects the newer record', () => {
  assert.equal(
    chooseSyncDirection('2026-07-22T13:00:00.000Z', '2026-07-22T12:00:00.000Z'),
    'upload',
  )
  assert.equal(
    chooseSyncDirection('2026-07-22T11:00:00.000Z', '2026-07-22T12:00:00.000Z'),
    'download',
  )
})

test('chooseSyncDirection does nothing when timestamps match', () => {
  assert.equal(
    chooseSyncDirection('2026-07-22T12:00:00.000Z', '2026-07-22T12:00:00.000Z'),
    'none',
  )
})

test('choosePhotoSyncDirection uploads pending placement despite client clock skew', () => {
  assert.equal(
    choosePhotoSyncDirection(
      { backupStatus: 'backup-pending', kind: 'placed', updatedAt: '2026-08-04T11:00:00.000Z' },
      { kind: 'unplaced', updatedAt: '2026-08-04T12:00:00.000Z' },
    ),
    'upload',
  )
})

test('choosePhotoSyncDirection sends pending video details despite client clock skew', () => {
  assert.equal(
    choosePhotoSyncDirection(
      { backupStatus: 'metadata-pending', kind: 'placed', updatedAt: '2026-08-04T11:00:00.000Z' },
      { kind: 'placed', updatedAt: '2026-08-04T12:00:00.000Z' },
    ),
    'upload',
  )
})

test('choosePhotoSyncDirection repairs equal timestamps with different placement states', () => {
  assert.equal(
    choosePhotoSyncDirection(
      { backupStatus: 'backed-up', kind: 'unplaced', updatedAt: '2026-08-04T12:00:00.000Z' },
      { kind: 'placed', updatedAt: '2026-08-04T12:00:00.000Z' },
    ),
    'download',
  )
})

test('retryCloudOperation backs off for transient failures', async () => {
  let attempts = 0
  const delays: number[] = []

  const result = await retryCloudOperation(async () => {
    attempts += 1
    if (attempts < 3) throw new CloudPhotoStorageError('Temporary outage', 503)
    return 'ready'
  }, {
    delaysMs: [10, 20],
    sleep: async (delay) => { delays.push(delay) },
  })

  assert.equal(result, 'ready')
  assert.equal(attempts, 3)
  assert.deepEqual(delays, [10, 20])
})

test('retryCloudOperation does not retry permanent client errors', async () => {
  let attempts = 0

  await assert.rejects(
    retryCloudOperation(async () => {
      attempts += 1
      throw new CloudPhotoStorageError('Invalid photo', 400)
    }, { delaysMs: [0], sleep: async () => undefined }),
    { message: 'Invalid photo' },
  )
  assert.equal(attempts, 1)
})
