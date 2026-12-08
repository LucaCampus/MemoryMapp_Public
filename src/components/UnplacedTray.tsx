import { useState } from 'react'
import type { CloudSyncStatus } from '../hooks/useCloudSync'
import type { CloudSyncSummary } from '../utils/cloudSync'
import type { MemoryTrayItem } from '../utils/memoryTray'
import type { FavoritePlace } from '../data/favoritePlaces'
import type { StorageStatus } from '../hooks/usePhotoStorage'
import type { BackupStatus } from '../utils/photoStorage'
import { PhotoSyncBadge } from './PhotoSyncBadge'
import { MemoryMedia } from './MemoryMedia'
import { DeleteMemoryDialog } from './DeleteMemoryDialog.tsx'
import { DismissibleMessage } from './DismissibleMessage'

type UnplacedTrayProps = {
  collapsed: boolean
  favoritePlaces: FavoritePlace[]
  onDeletePhoto: (photoId: string) => void
  onPlaceAtFavorite: (photoId: string, favoritePlaceId: string) => void
  onStartMapPlacement: (photoId: string) => void
  storageStatus: StorageStatus
  items: MemoryTrayItem[]
  totalMemories: number
  cloudSyncStatus: CloudSyncStatus
  lastCloudSync: CloudSyncSummary | null
  onSynchronize: () => Promise<CloudSyncSummary>
  onRecoverCloudPhoto: (photoId: string) => Promise<void>
  onOpenSettings: () => void
  photoBackupStatuses: Record<string, BackupStatus>
}

export function UnplacedTray({
  collapsed,
  favoritePlaces,
  onDeletePhoto,
  onPlaceAtFavorite,
  onStartMapPlacement,
  storageStatus,
  items,
  totalMemories,
  cloudSyncStatus,
  lastCloudSync,
  onSynchronize,
  onRecoverCloudPhoto,
  onOpenSettings,
  photoBackupStatuses,
}: UnplacedTrayProps) {
  const [syncError, setSyncError] = useState<string | null>(null)
  const [syncRequested, setSyncRequested] = useState(false)
  const [pendingRecoveryId, setPendingRecoveryId] = useState<string | null>(null)
  const [recoveryNotice, setRecoveryNotice] = useState('')
  const busy = syncRequested || cloudSyncStatus === 'syncing'
  const issues = lastCloudSync?.issues ?? []
  const otherIssues = issues.filter((issue) => !items.some(({ photo }) => photo.id === issue.id))
  const waitingCount = items.length + new Set(otherIssues.map((issue) => issue.id)).size
  const synchronize = async () => {
    setSyncError(null)
    setSyncRequested(true)
    try {
      await onSynchronize()
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : 'Impossibile sincronizzare i ricordi.')
    } finally {
      setSyncRequested(false)
    }
  }
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
  const recover = async (photoId: string) => {
    setSyncError(null)
    setRecoveryNotice('')
    setSyncRequested(true)
    try {
      await onRecoverCloudPhoto(photoId)
      setPendingRecoveryId(null)
      setRecoveryNotice('Foto e descrizione ripristinate dal cloud su questo dispositivo.')
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : 'Impossibile ripristinare la copia nel cloud.')
    } finally { setSyncRequested(false) }
  }
  const pendingDelete = pendingDeleteId
    ? items.find(({ photo }) => photo.id === pendingDeleteId)?.photo ?? null
    : null

  return (
    <>
      <aside
        className={`unplaced-tray ${collapsed ? 'is-collapsed-mobile' : ''}`}
        aria-label="Vassoio dei ricordi"
      >
      <div>
        <p className="eyebrow">Vassoio dei ricordi</p>
        <strong>
          {storageStatus === 'loading'
            ? 'Caricamento dei ricordi salvati'
            : waitingCount > 0
              ? `${waitingCount} in attesa`
              : 'Nessun ricordo in attesa'}
        </strong>
      </div>
      <div className="memory-tray-sync">
        <p>{totalMemories} su questo dispositivo{lastCloudSync ? ` / ${lastCloudSync.cloudTotal} nel cloud condiviso all’ultima sincronizzazione` : ''}</p>
        <p>Qui compaiono i ricordi senza posizione o in attesa di sincronizzazione. I ricordi presenti solo sul dispositivo non sono ancora condivisi.</p>
        {cloudSyncStatus === 'disconnected' ? (
          <button type="button" onClick={onOpenSettings}>Collega il cloud nelle Impostazioni</button>
        ) : (
          <button type="button" disabled={busy || storageStatus === 'loading'} onClick={() => void synchronize()}>
            {busy ? <><span className="cloud-loading-spinner" aria-hidden="true" /> Sincronizzazione dei ricordi...</> : 'Sincronizza tutti i ricordi'}
          </button>
        )}
        {syncError && <DismissibleMessage key={syncError} role="alert" onDismiss={() => setSyncError(null)}>{syncError}</DismissibleMessage>}
        {recoveryNotice && <DismissibleMessage key={recoveryNotice} onDismiss={() => setRecoveryNotice('')}>{recoveryNotice}</DismissibleMessage>}
        {cloudSyncStatus === 'error' && !syncError && <DismissibleMessage role="alert">Sincronizzazione incompleta. Riprova o controlla la connessione nelle Impostazioni.</DismissibleMessage>}
      </div>
      {waitingCount > 0 ? (
        <div className="unplaced-list">
          {items.map(({ photo, needsPlacement }) => (
            <article key={photo.id} className="unplaced-item">
              <MemoryMedia
                src={photo.src}
                mediaType={photo.mediaType}
                alt={photo.title || 'Ricordo in attesa di sincronizzazione'}
              />
              <div>
                {photo.title && <strong>{photo.title}</strong>}
                <span>{needsPlacement && 'reason' in photo ? photo.reason : 'Posizionato sulla mappa; non sincronizzato'}</span>
                {issues.filter((issue) => issue.id === photo.id).map((issue) => (
                  <DismissibleMessage className="memory-sync-error" key={`${issue.operation}:${issue.message}`} role="alert">{issue.operation === 'download' ? 'Download' : issue.operation === 'upload' ? 'Caricamento' : 'Eliminazione'} non riuscito: {issue.message}</DismissibleMessage>
                ))}
                <PhotoSyncBadge status={photoBackupStatuses[photo.id]} />
                {photoBackupStatuses[photo.id] === 'backup-failed' && cloudSyncStatus !== 'disconnected' && (
                  pendingRecoveryId === photo.id ? <div className="memory-cloud-recovery">
                    <p>Sostituire la foto e le modifiche su questo dispositivo con la copia salvata nel cloud? Il ricordo condiviso resterà invariato.</p>
                    <button type="button" disabled={busy} onClick={() => void recover(photo.id)}>{busy ? 'Ripristino...' : 'Usa la copia nel cloud'}</button>
                    <button type="button" disabled={busy} onClick={() => setPendingRecoveryId(null)}>Annulla</button>
                  </div> : <button type="button" disabled={busy} onClick={() => setPendingRecoveryId(photo.id)}>Ripristina dal cloud</button>
                )}
              </div>
              {needsPlacement && <div className="unplaced-location-actions">
                <button
                  type="button"
                  className="manual-location-button"
                  onClick={() => onStartMapPlacement(photo.id)}
                >
                  Scegli sulla mappa
                </button>
                {favoritePlaces.length > 0 && (
                  <select
                    defaultValue=""
                    aria-label={`Posiziona ${photo.title || 'un ricordo senza titolo'} in un luogo preferito`}
                    onChange={(event) => {
                      if (event.target.value) {
                        onPlaceAtFavorite(photo.id, event.target.value)
                        event.target.value = ''
                      }
                    }}
                  >
                    <option value="" disabled>Luogo preferito</option>
                    {favoritePlaces.map((place) => (
                      <option key={place.id} value={place.id}>
                        {place.emoji} {place.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>}
              <button
                type="button"
                className="delete-memory-button"
                onClick={() => setPendingDeleteId(photo.id)}
              >
                Elimina ricordo
              </button>
            </article>
          ))}
          {otherIssues.map((issue) => (
            <article className="unplaced-item memory-sync-issue" key={`${issue.operation}-${issue.id}`}>
              <div>
                {issue.title && <strong>{issue.title}</strong>}
                <span>{issue.operation === 'download' ? 'Non scaricato su questo dispositivo' : issue.operation === 'upload' ? 'Caricamento non sincronizzato' : 'Eliminazione non sincronizzata'}</span>
                <DismissibleMessage key={issue.message} role="alert">{issue.message}</DismissibleMessage>
              </div>
              {issue.operation === 'download' && <button type="button" className="delete-memory-button" onClick={() => setPendingDeleteId(issue.id)}>Elimina ricordo</button>}
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-tray">
          <span>*</span>
          <p>{cloudSyncStatus === 'disconnected' ? 'Tutti i ricordi hanno una posizione. Connettiti per verificare la sincronizzazione con il cloud.' : 'Nessun ricordo in attesa su questo dispositivo.'}</p>
        </div>
      )}
      </aside>
      {(pendingDelete || otherIssues.some((issue) => issue.id === pendingDeleteId && issue.operation === 'download')) && (
        <DeleteMemoryDialog
          memoryTitle={pendingDelete?.title || otherIssues.find((issue) => issue.id === pendingDeleteId)?.title || 'Ricordo senza titolo'}
          onCancel={() => setPendingDeleteId(null)}
          onConfirm={() => {
            setPendingDeleteId(null)
            if (pendingDeleteId) onDeletePhoto(pendingDeleteId)
          }}
        />
      )}
    </>
  )
}
