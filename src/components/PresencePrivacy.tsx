import type { LocationStatus } from '../hooks/usePresence'

type PresencePrivacyProps = {
  sharing: boolean
  status: LocationStatus
  onSharingChange: (sharing: boolean) => void
  userLabel: string | null
}

export function PresencePrivacy({ onSharingChange, sharing, status, userLabel }: PresencePrivacyProps) {
  return (
    <div className="presence-privacy">
      <span className={`presence-privacy-dot is-${status}`} aria-hidden="true" />
      <span>
        {!userLabel
          ? 'Questo dispositivo non è assegnato nella configurazione dell’app'
          : status === 'insecure'
          ? 'Per la posizione è richiesto HTTPS'
          : status === 'denied'
          ? 'Permesso per la posizione negato'
          : status === 'unavailable'
            ? 'Posizione non disponibile'
            : status === 'locating'
              ? 'Ricerca della tua posizione…'
              : sharing
                ? `Posizione in tempo reale di ${userLabel} condivisa`
                : 'Posizione visibile solo a te'}
      </span>
      {status === 'available' && userLabel && (
        <label className="presence-switch">
          <span>Condividi</span>
          <input
            aria-label="Condividi la posizione in tempo reale"
            type="checkbox"
            checked={sharing}
            onChange={(event) => onSharingChange(event.target.checked)}
          />
          <span className="presence-switch-control" aria-hidden="true" />
        </label>
      )}
    </div>
  )
}
