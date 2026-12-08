import { PORTFOLIO_MODE } from '../../shared/features'
import { useRef, useState, type KeyboardEvent } from 'react'
import type { FavoritePlace } from '../data/favoritePlaces'
import type {
  BackupExportStatus,
  BackupRestoreStatus,
  ImportStatus,
  StoragePersistence,
  CloudSyncStatus,
} from '../hooks/usePhotoStorage'
import type { PhotoStorageEstimate } from '../utils/photoStorage'
import type { CloudSyncSummary } from '../utils/cloudSync'
import { CloudConnection } from './CloudConnection'
import { PhotoImportDialog } from './PhotoImportDialog'
import type { PhotoImportInput } from '../utils/importPhotos'
import type { ConfiguredUser } from '../data/mapConfig'
import { UserSessionCard } from './UserSessionCard'
import { DiagnosticsPanel } from './DiagnosticsPanel'
import type { KissAlertStatus } from '../hooks/useKisses'
import type { LocationStatus } from '../hooks/usePresence'

type MemoryControlsProps = {
  activeSection?: 'add' | 'settings'
  activeUser: ConfiguredUser | null
  alertStatus: KissAlertStatus
  backupExportStatus: BackupExportStatus
  backupRestoreStatus: BackupRestoreStatus
  collapsed: boolean
  cloudSyncStatus: CloudSyncStatus
  favoritePlaces: FavoritePlace[]
  importStatus: ImportStatus
  lastCloudSync: CloudSyncSummary | null
  locationSharing: boolean
  locationStatus: LocationStatus
  locationUserLabel: string | null
  onConnectCloud: (accessKey: string) => Promise<CloudSyncSummary>
  onDisconnectCloud: () => void
  onUploadLocalPhotos: () => Promise<CloudSyncSummary>
  onDeleteFavoritePlace: (placeId: string) => void
  onEditFavoritePlace: (place: FavoritePlace) => void
  onExportBackup: () => void
  onFocusFavoritePlace: (place: FavoritePlace) => void
  onImportFiles: (photos: PhotoImportInput[]) => void
  onOpenFavoriteDialog: () => void
  onRestoreBackup: (file: File | null) => void
  onSwitchUser: () => void
  onEnableAlerts: () => void | Promise<void>
  onLocationSharingChange: (sharing: boolean) => void
  storageEstimate: PhotoStorageEstimate | null
  storagePersistence: StoragePersistence
}

type SettingsPanel = 'user' | 'cloud' | 'backup'

const SETTINGS_PANELS = ([
  { id: 'user', label: 'Utente' },
  { id: 'cloud', label: 'Cloud' },
  { id: 'backup', label: 'Backup' },
] satisfies { id: SettingsPanel; label: string }[]).filter((panel) => !PORTFOLIO_MODE || panel.id !== 'cloud')

export function MemoryControls({
  activeSection,
  activeUser,
  alertStatus,
  backupExportStatus,
  backupRestoreStatus,
  collapsed,
  cloudSyncStatus,
  favoritePlaces,
  importStatus,
  lastCloudSync,
  locationSharing,
  locationStatus,
  locationUserLabel,
  onConnectCloud,
  onDisconnectCloud,
  onUploadLocalPhotos,
  onDeleteFavoritePlace,
  onEditFavoritePlace,
  onExportBackup,
  onFocusFavoritePlace,
  onImportFiles,
  onOpenFavoriteDialog,
  onRestoreBackup,
  onSwitchUser,
  onEnableAlerts,
  onLocationSharingChange,
  storageEstimate,
  storagePersistence,
}: MemoryControlsProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const cameraInputRef = useRef<HTMLInputElement | null>(null)
  const restoreInputRef = useRef<HTMLInputElement | null>(null)
  const [pendingImportFiles, setPendingImportFiles] = useState<File[] | null>(null)
  const [cameraCapture, setCameraCapture] = useState(false)
  const [settingsPanel, setSettingsPanel] = useState<SettingsPanel>('user')

  const backupContent = (
    <>
      <strong>{storagePersistenceLabel(storagePersistence)}</strong>
      {storagePersistence === 'best-effort' && (
        <span className="storage-warning">Esporta spesso un backup da questo browser.</span>
      )}
      <div className="cloud-action-grid backup-action-grid">
        <button type="button" className="cloud-action" onClick={onExportBackup} disabled={backupExportStatus === 'exporting'}>
          <BackupActionIcon kind="export" /><span>{backupExportStatus === 'exporting' ? 'Esporto…' : 'Esporta'}</span>
        </button>
        <button type="button" className="cloud-action" onClick={() => restoreInputRef.current?.click()} disabled={backupRestoreStatus === 'restoring'}>
          <BackupActionIcon kind="restore" /><span>{backupRestoreStatus === 'restoring' ? 'Ripristino…' : 'Ripristina'}</span>
        </button>
        <DiagnosticsPanel tile />
      </div>
      {backupExportStatus === 'ready' && <span>File di backup creato.</span>}
      {backupExportStatus === 'error' && <span>Esportazione del backup non riuscita.</span>}
      {backupRestoreStatus === 'ready' && <span>Backup ripristinato.</span>}
      {backupRestoreStatus === 'error' && <span>Ripristino del backup non riuscito.</span>}
    </>
  )

  const handleSettingsKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    currentPanel: SettingsPanel,
  ) => {
    const currentIndex = SETTINGS_PANELS.findIndex((panel) => panel.id === currentPanel)
    let nextIndex: number | null = null

    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % SETTINGS_PANELS.length
    if (event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + SETTINGS_PANELS.length) % SETTINGS_PANELS.length
    }
    if (event.key === 'Home') nextIndex = 0
    if (event.key === 'End') nextIndex = SETTINGS_PANELS.length - 1
    if (nextIndex === null) return

    event.preventDefault()
    const nextPanel = SETTINGS_PANELS[nextIndex].id
    setSettingsPanel(nextPanel)
    window.requestAnimationFrame(() => document.getElementById(`settings-${nextPanel}-tab`)?.focus())
  }

  return (
    <>
      <section
        className={[
          'memory-tray',
          activeSection === 'add' ? 'is-add-section' : '',
          collapsed ? 'is-collapsed-mobile' : '',
        ].filter(Boolean).join(' ')}
        aria-label="Aggiungi ricordi"
      >
      {activeSection !== 'settings' && (
        <>
          <div className="add-menu-intro">
            <div>
              <span className="eyebrow">Crea</span>
              <strong>Aggiungi alla tua mappa</strong>
            </div>
            <small>Scegli cosa aggiungere.</small>
          </div>
          <div className="memory-actions-row">
            <button
              type="button"
              className="add-action-button"
              onClick={() => cameraInputRef.current?.click()}
              disabled={importStatus === 'reading'}
            >
              <span className="add-action-icon" aria-hidden="true">
                <CameraIcon />
              </span>
              <span className="add-action-copy">
                <strong>Scatta una foto</strong>
                <small>Cattura un nuovo ricordo</small>
              </span>
            </button>
            <button
              type="button"
              className="add-action-button"
              onClick={() => fileInputRef.current?.click()}
              disabled={importStatus === 'reading'}
            >
              <span className="add-action-icon" aria-hidden="true">
                <AddMemoryIcon />
              </span>
              <span className="add-action-copy">
                <strong>{importStatus === 'reading' ? 'Aggiunta…' : '+ Ricordi'}</strong>
                <small>Importa foto o video</small>
              </span>
            </button>
            <button
              type="button"
              className="secondary add-action-button"
              onClick={onOpenFavoriteDialog}
            >
              <span className="add-action-icon" aria-hidden="true">
                <FavoritePlaceIcon />
              </span>
              <span className="add-action-copy">
                <strong>+ Luogo preferito</strong>
                <small>Segna un luogo</small>
              </span>
            </button>
          </div>
        </>
      )}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        aria-label="Scatta una foto"
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) {
            setCameraCapture(true)
            setPendingImportFiles([file])
          }
          // Allow another capture even if the camera reuses the same filename.
          event.target.value = ''
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          if (files.length > 0) {
            setCameraCapture(false)
            setPendingImportFiles(files)
          }
          event.target.value = ''
        }}
      />
      <input
        ref={restoreInputRef}
        type="file"
        accept="application/json,.json"
        onChange={(event) => {
          onRestoreBackup(event.target.files?.[0] ?? null)
          event.target.value = ''
        }}
      />

      {activeSection === 'add' && (
        <section className="tray-card favorite-places-card" aria-labelledby="favorite-places-title">
          <div className="favorite-places-heading">
            <div>
              <span className="eyebrow">La tua mappa</span>
              <strong id="favorite-places-title">Luoghi preferiti</strong>
            </div>
            <span className="favorite-places-count">{favoritePlaces.length}</span>
          </div>
          <FavoritePlacesList
            favoritePlaces={favoritePlaces}
            onDelete={onDeleteFavoritePlace}
            onEdit={onEditFavoritePlace}
            onFocus={onFocusFavoritePlace}
          />
        </section>
      )}

      {activeSection === undefined && favoritePlaces.length > 0 && (
        <details className="tray-card compact-details">
          <summary>Luoghi preferiti</summary>
          <FavoritePlacesList
            favoritePlaces={favoritePlaces}
            onDelete={onDeleteFavoritePlace}
            onEdit={onEditFavoritePlace}
            onFocus={onFocusFavoritePlace}
          />
        </details>
      )}

      {activeSection === undefined && (
        <>
          <UserSessionCard alertStatus={alertStatus} onEnableAlerts={onEnableAlerts}
            locationSharing={locationSharing} locationStatus={locationStatus} locationUserLabel={locationUserLabel}
            onLocationSharingChange={onLocationSharingChange} onSwitchUser={onSwitchUser} user={activeUser} />
          {!PORTFOLIO_MODE && <CloudConnection
            lastCloudSync={lastCloudSync}
            onConnect={onConnectCloud}
            onDisconnect={onDisconnectCloud}
            onUploadLocal={onUploadLocalPhotos}
            status={cloudSyncStatus}
          />}
          <details className="tray-card storage-card compact-details">
            <summary>
              <span>Backup</span>
              <small>{storageEstimateLabel(storageEstimate)}</small>
            </summary>
            {backupContent}
          </details>
        </>
      )}

      {activeSection === 'settings' && (
        <div className="settings-switcher">
          <div className="settings-symbol-tabs" role="tablist" aria-label="Categorie delle impostazioni">
            {SETTINGS_PANELS.map((panel) => (
              <button
                key={panel.id}
                id={`settings-${panel.id}-tab`}
                type="button"
                role="tab"
                className={`settings-symbol-tab ${settingsPanel === panel.id ? 'is-active' : ''}`}
                aria-controls={`settings-${panel.id}-panel`}
                aria-label={panel.label}
                aria-selected={settingsPanel === panel.id}
                title={panel.label}
                onClick={() => setSettingsPanel(panel.id)}
                onKeyDown={(event) => handleSettingsKeyDown(event, panel.id)}
                tabIndex={settingsPanel === panel.id ? 0 : -1}
              >
                <SettingsIcon kind={panel.id} />
              </button>
            ))}
          </div>

          <div
            id={`settings-${settingsPanel}-panel`}
            className="settings-panel-slot"
            role="tabpanel"
            aria-labelledby={`settings-${settingsPanel}-tab`}
          >
            {settingsPanel === 'user' && (
              <UserSessionCard
                alertStatus={alertStatus}
                onEnableAlerts={onEnableAlerts}
                locationSharing={locationSharing}
                locationStatus={locationStatus}
                locationUserLabel={locationUserLabel}
                onLocationSharingChange={onLocationSharingChange}
                onSwitchUser={onSwitchUser}
                presentation="panel"
                user={activeUser}
              />
            )}
            {!PORTFOLIO_MODE && settingsPanel === 'cloud' && (
              <CloudConnection
                lastCloudSync={lastCloudSync}
                onConnect={onConnectCloud}
                onDisconnect={onDisconnectCloud}
                onUploadLocal={onUploadLocalPhotos}
                presentation="panel"
                status={cloudSyncStatus}
              />
            )}
            {settingsPanel === 'backup' && (
              <section className="tray-card storage-card settings-panel-card">
                <div className="settings-panel-heading">
                  <strong>Backup</strong>
                  <small>{storageEstimateLabel(storageEstimate)}</small>
                </div>
                {backupContent}
              </section>
            )}
          </div>
        </div>
      )}
      </section>

      {pendingImportFiles && (
        <PhotoImportDialog
          cameraCapture={cameraCapture}
          favoritePlaces={favoritePlaces}
          files={pendingImportFiles}
          onCancel={() => setPendingImportFiles(null)}
          onImport={(photos) => {
            setPendingImportFiles(null)
            onImportFiles(photos)
          }}
        />
      )}
    </>
  )
}

type FavoritePlacesListProps = {
  favoritePlaces: FavoritePlace[]
  onDelete: (placeId: string) => void
  onEdit: (place: FavoritePlace) => void
  onFocus: (place: FavoritePlace) => void
}

function FavoritePlacesList({
  favoritePlaces,
  onDelete,
  onEdit,
  onFocus,
}: FavoritePlacesListProps) {
  if (favoritePlaces.length === 0) {
    return (
      <div className="favorite-places-empty">
        <FavoritePlaceIcon />
        <span>I luoghi preferiti che crei appariranno qui.</span>
      </div>
    )
  }

  return (
    <div className="favorite-pin-list">
      {favoritePlaces.map((place) => (
        <div key={place.id} className="favorite-chip-row">
          <button
            type="button"
            className="favorite-chip"
            onClick={() => onFocus(place)}
          >
            <span>{place.emoji}</span>
            <span>{place.name}</span>
          </button>
          <button type="button" className="mini-button" onClick={() => onEdit(place)}>
            Edit
          </button>
          <button
            type="button"
            className="mini-button danger"
            onClick={() => onDelete(place.id)}
          >
            Delete
          </button>
        </div>
      ))}
    </div>
  )
}

function CameraIcon() {
  return (
    <svg viewBox="0 0 24 24">
      <path d="M8 6 9.5 3.5h5L16 6h3a2 2 0 0 1 2 2v11H3V8a2 2 0 0 1 2-2h3Z" />
      <circle cx="12" cy="12.5" r="3.5" />
    </svg>
  )
}

function AddMemoryIcon() {
  return (
    <svg viewBox="0 0 24 24">
      <rect x="3.5" y="5" width="17" height="14" rx="3" />
      <circle cx="9" cy="10" r="1.5" />
      <path d="m5.5 17 4.2-4.1 3.1 2.7 2.4-2 3.3 3.4M17 3v4M15 5h4" />
    </svg>
  )
}

function FavoritePlaceIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 21s6-5.4 6-11a6 6 0 1 0-12 0c0 5.6 6 11 6 11Z" />
      <circle cx="12" cy="10" r="2.2" />
    </svg>
  )
}

function SettingsIcon({ kind }: { kind: SettingsPanel }) {
  if (kind === 'user') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="8" r="3.5" />
        <path d="M5.5 20a6.5 6.5 0 0 1 13 0" />
      </svg>
    )
  }

  if (kind === 'cloud') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7 18.5h10.2a4.3 4.3 0 0 0 .7-8.5A6 6 0 0 0 6.5 8.8 4.9 4.9 0 0 0 7 18.5Z" />
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 10.5h14v9H5zM7 4.5h10v6H7z" />
      <path d="M9 15h6M12 12.5V17.5M9.5 15l2.5 2.5 2.5-2.5" />
    </svg>
  )
}

function BackupActionIcon({ kind }: { kind: 'export' | 'restore' }) {
  if (kind === 'export') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4" /></svg>
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21V9m-4 4 4-4 4 4M4 7V3h16v4" /></svg>
}

function storagePersistenceLabel(storagePersistence: StoragePersistence) {
  if (storagePersistence === 'checking') return 'Verifica della protezione'
  if (storagePersistence === 'persistent') return 'Protetto dalla pulizia automatica'
  if (storagePersistence === 'best-effort') return 'Potrebbe essere eliminato se lo spazio scarseggia'

  return 'Protezione dello spazio di archiviazione non disponibile'
}

function storageEstimateLabel(storageEstimate: PhotoStorageEstimate | null) {
  if (!storageEstimate?.usage) return 'Stima dello spazio utilizzato non disponibile'

  const usage = formatStorageSize(storageEstimate.usage)

  if (!storageEstimate.quota) {
    return `${usage} salvati sul dispositivo`
  }

  return `${usage} of ${formatStorageSize(storageEstimate.quota)} used`
}

function formatStorageSize(bytes: number) {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`
  }

  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
