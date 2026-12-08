import {
  useCallback,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import type { CloudSyncStatus } from '../hooks/usePhotoStorage'
import type { CloudSyncSummary } from '../utils/cloudSync'
import { CloudPhotoStorageError, verifyCloudAccess } from '../utils/cloudPhotoStorage'
import { loadStoredPhotoRecords } from '../utils/photoStorage'
import { describeDiagnosticError } from '../utils/diagnostics'
import { DismissibleMessage } from './DismissibleMessage'
import {
  REMEMBERED_CLOUD_KEY as REMEMBERED_KEY,
  SESSION_CLOUD_KEY as SESSION_KEY,
} from '../utils/cloudCredentials'

type CloudConnectionProps = {
  lastCloudSync: CloudSyncSummary | null
  onConnect: (accessKey: string) => Promise<CloudSyncSummary>
  onDisconnect: () => void
  onUploadLocal: () => Promise<CloudSyncSummary>
  presentation?: 'details' | 'panel'
  status: CloudSyncStatus
}

export function CloudConnection({
  lastCloudSync,
  onConnect,
  onDisconnect,
  onUploadLocal,
  presentation = 'details',
  status,
}: CloudConnectionProps) {
  const attemptRef = useRef(0)
  const [checkingAccess, setCheckingAccess] = useState(false)
  const [initialConnection] = useState(readSavedConnection)
  const [accessKey, setAccessKey] = useState('')
  const [rememberDevice, setRememberDevice] = useState(
    initialConnection?.remember ?? true,
  )
  // A saved key means this device is already connected. Keep the access-key
  // form hidden while the automatic connection is being verified.
  const [connected, setConnected] = useState(() => initialConnection !== null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [resetMessage, setResetMessage] = useState<string | null>(null)

  const resetApp = async () => {
    try {
      const photos = await loadStoredPhotoRecords()
      const pending = photos.filter((photo) => photo.backupStatus !== 'backed-up').length
      setResetMessage(`${photos.length} ricordi su questo dispositivo; ${pending} ancora da salvare nel cloud. Ricaricamento...`)
      window.setTimeout(() => window.location.reload(), 800)
    } catch (error) {
      setResetMessage(`Impossibile verificare i ricordi sul dispositivo: ${cloudErrorMessage(error)}. Esporta un backup prima di ricaricare.`)
    }
  }

  const connect = useCallback(async (key: string, remember: boolean) => {
    const attempt = ++attemptRef.current
    setErrorMessage(null)
    setCheckingAccess(true)
    try {
      // Accept the credentials independently of IndexedDB, images and favourites.
      await verifyCloudAccess(key)
      if (attemptRef.current !== attempt) return
      setAccessKey('')
      setConnected(true)
      try {
        if (remember) {
          localStorage.setItem(REMEMBERED_KEY, key)
          sessionStorage.removeItem(SESSION_KEY)
        } else {
          sessionStorage.setItem(SESSION_KEY, key)
          localStorage.removeItem(REMEMBERED_KEY)
        }
      } catch {
        setErrorMessage('Password accettata, ma il browser non è riuscito a salvarla. Potresti doverti riconnettere dopo aver chiuso l’app.')
      }
      void onConnect(key).catch((error) => {
        if (attemptRef.current === attempt) {
          setErrorMessage(`Password accettata, ma la sincronizzazione non è riuscita: ${cloudErrorMessage(error)}`)
        }
      })
    } catch (error) {
      if (attemptRef.current !== attempt) return
      if (error instanceof CloudPhotoStorageError && error.isUnauthorized) {
        clearSavedConnection()
        setConnected(false)
        onDisconnect()
      }
      setErrorMessage(cloudErrorMessage(error))
    } finally {
      if (attemptRef.current === attempt) setCheckingAccess(false)
    }
  }, [onConnect, onDisconnect])

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const key = accessKey.trim()
    if (!key) {
      setErrorMessage('Inserisci la chiave di accesso al cloud.')
      return
    }
    void connect(key, rememberDevice)
  }

  const disconnect = () => {
    attemptRef.current += 1
    setCheckingAccess(false)
    clearSavedConnection()
    setConnected(false)
    setAccessKey('')
    setErrorMessage(null)
    onDisconnect()
  }

  if (connected) {
    return (
      <CloudConnectionFrame
        presentation={presentation}
        statusLabel={checkingAccess ? 'Verifica della password...' : status === 'error' ? 'Richiede attenzione' : status === 'syncing' ? 'Sincronizzazione...' : connected ? 'Connesso' : 'Non connesso'}
      >
        <div className="cloud-connected-row">
          {status === 'syncing' ? <span className="cloud-loading-spinner" aria-hidden="true" /> : <span className={`cloud-status-dot ${status}`} aria-hidden="true" />}
          <strong role={status === 'syncing' ? 'status' : undefined}>{status === 'syncing' ? 'Sincronizzazione dei ricordi...' : status === 'error' ? 'Sincronizzazione non riuscita' : 'Cloud connesso'}</strong>
        </div>
        {errorMessage && <DismissibleMessage key={errorMessage} className="cloud-error" role="alert" onDismiss={() => setErrorMessage(null)}>{errorMessage}</DismissibleMessage>}
        <div className="cloud-action-grid">
          <button type="button" className="cloud-action" disabled={checkingAccess || status === 'syncing'} onClick={() => {
            if (lastCloudSync && lastCloudSync.localOnly > 0) {
              void onUploadLocal().catch((error) => setErrorMessage(cloudErrorMessage(error)))
              return
            }
            const saved = readSavedConnection()
            if (saved) void connect(saved.key, saved.remember)
            else disconnect()
          }}><CloudActionIcon kind="sync" /><span>{lastCloudSync && lastCloudSync.localOnly > 0 ? 'Carica locali' : 'Sincronizza'}</span></button>
          <button type="button" className="cloud-action" onClick={disconnect}><CloudActionIcon kind="disconnect" /><span>Disconnetti</span></button>
          <button type="button" className="cloud-action" onClick={() => void resetApp()}><CloudActionIcon kind="restart" /><span>Riavvia</span></button>
        </div>
        {resetMessage && <DismissibleMessage key={resetMessage} onDismiss={() => setResetMessage(null)}>{resetMessage}</DismissibleMessage>}
      </CloudConnectionFrame>
    )
  }

  return (
    <CloudConnectionFrame
      presentation={presentation}
        statusLabel={checkingAccess ? 'Verifica della password...' : status === 'error' ? 'Richiede attenzione' : status === 'syncing' ? 'Sincronizzazione...' : connected ? 'Connesso' : 'Non connesso'}
    >
      <form className="cloud-connect-form" onSubmit={handleSubmit}>
        <label htmlFor="cloud-access-key">Chiave di accesso</label>
        <input
          id="cloud-access-key"
          className="cloud-key-input"
          type="password"
          autoComplete="current-password"
          value={accessKey}
          onChange={(event) => setAccessKey(event.target.value)}
          disabled={checkingAccess}
        />
        <label className="cloud-remember-option">
          <input
            type="checkbox"
            checked={rememberDevice}
            onChange={(event) => setRememberDevice(event.target.checked)}
            disabled={checkingAccess}
          />
          <span>Ricorda questo dispositivo</span>
        </label>
        {errorMessage && <DismissibleMessage key={errorMessage} className="cloud-error" role="alert" onDismiss={() => setErrorMessage(null)}>{errorMessage}</DismissibleMessage>}
        <div className="cloud-action-grid">
          <button type="submit" className="cloud-action" disabled={checkingAccess}><CloudActionIcon kind="connect" /><span>{checkingAccess ? 'Verifica…' : 'Connetti'}</span></button>
          <button type="button" className="cloud-action" onClick={disconnect}><CloudActionIcon kind="disconnect" /><span>Azzera chiave</span></button>
          <button type="button" className="cloud-action" onClick={() => void resetApp()}><CloudActionIcon kind="restart" /><span>Riavvia</span></button>
        </div>
        {resetMessage && <DismissibleMessage key={resetMessage} onDismiss={() => setResetMessage(null)}>{resetMessage}</DismissibleMessage>}
      </form>
    </CloudConnectionFrame>
  )
}

type CloudConnectionFrameProps = {
  children: ReactNode
  presentation: 'details' | 'panel'
  statusLabel: string
}

function CloudConnectionFrame({
  children,
  presentation,
  statusLabel,
}: CloudConnectionFrameProps) {
  const statusContent = statusLabel === 'Sincronizzazione...'
    ? <><span className="cloud-loading-spinner" aria-hidden="true" /> {statusLabel}</>
    : statusLabel
  if (presentation === 'panel') {
    return (
      <section className="tray-card cloud-card settings-panel-card">
        <div className="settings-panel-heading">
          <strong>Cloud</strong>
          <small role={statusLabel === 'Sincronizzazione...' ? 'status' : undefined}>{statusContent}</small>
        </div>
        {children}
      </section>
    )
  }

  return (
    <details className="tray-card cloud-card compact-details">
      <summary>
        <span>Cloud</span>
        <small role={statusLabel === 'Sincronizzazione...' ? 'status' : undefined}>{statusContent}</small>
      </summary>
      {children}
    </details>
  )
}

function CloudActionIcon({ kind }: { kind: 'connect' | 'sync' | 'disconnect' | 'restart' }) {
  if (kind === 'connect') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 12h12m-4-4 4 4-4 4M3 5h10v4M3 19h10v-4" /></svg>
  if (kind === 'sync') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 8a8 8 0 0 0-14-2L4 8m0-5v5h5M4 16a8 8 0 0 0 14 2l2-2m0 5v-5h-5" /></svg>
  if (kind === 'disconnect') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M9 12H3m4-4-4 4 4 4m6-12h8v16h-8M11 9v-5h10" /></svg>
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 1-2.4-5.7M20 3v6h-6" /></svg>
}

function readSavedConnection() {
  try {
    const remembered = localStorage.getItem(REMEMBERED_KEY)
    if (remembered) return { key: remembered, remember: true }
  } catch { /* Session storage may still be available. */ }
  try {
    const session = sessionStorage.getItem(SESSION_KEY)
    return session ? { key: session, remember: false } : null
  } catch {
    return null
  }
}

function clearSavedConnection() {
  try { localStorage.removeItem(REMEMBERED_KEY) } catch { /* Storage may be blocked. */ }
  try { sessionStorage.removeItem(SESSION_KEY) } catch { /* Storage may be blocked. */ }
}

function cloudErrorMessage(error: unknown) {
  if (error instanceof CloudPhotoStorageError) {
    if (error.status === 401) return 'La chiave di accesso non è valida.'
    if (error.status === 503) return 'L’accesso al cloud non è ancora configurato su Netlify.'
    return error.message
  }
  if (!navigator.onLine) return 'Sembra che tu sia offline.'
  return describeDiagnosticError(error)
}
