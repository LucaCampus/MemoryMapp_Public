import type { BackupStatus } from '../utils/photoStorage'

type PhotoSyncBadgeProps = {
  status: BackupStatus | undefined
}

export function PhotoSyncBadge({ status = 'local-only' }: PhotoSyncBadgeProps) {
  const label = statusLabel(status)

  return (
    <span className={`photo-sync-badge ${status}`} title={`Cloud status: ${label}`}>
      <span className="photo-sync-dot" aria-hidden="true" />
      {label}
    </span>
  )
}

function statusLabel(status: BackupStatus) {
  if (status === 'backup-pending' || status === 'metadata-pending') return 'In attesa di sincronizzazione'
  if (status === 'backed-up') return 'Sincronizzato'
  if (status === 'backup-failed') return 'Non riuscito'
  return 'Solo sul dispositivo'
}
