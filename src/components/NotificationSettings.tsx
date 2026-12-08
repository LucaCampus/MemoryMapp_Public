import type { KissAlertStatus } from '../hooks/useKisses'
import { DismissibleMessage } from './DismissibleMessage'

type NotificationSettingsProps = {
  alertStatus: KissAlertStatus
  onEnableAlerts: () => void | Promise<void>
}

export function NotificationSettings({ alertStatus, onEnableAlerts }: NotificationSettingsProps) {
  const alert = alertDescription(alertStatus)

  return (
    <div className="user-notification-settings">
      <div className="user-notification-row">
        <div>
          <strong>Notifiche</strong>
          <small>{alertStatus === 'enabled' ? 'Attive su questo dispositivo' : 'Avvisi dei baci su questo dispositivo'}</small>
        </div>
        <button type="button" className={`kiss-alert-button is-${alertStatus}`}
          disabled={!alert.actionable} onClick={() => void onEnableAlerts()}
          aria-label={alert.label} title={alert.label}>
          <BellIcon enabled={alertStatus === 'enabled'} />
        </button>
      </div>
      {alertStatus !== 'enabled' && (
        <DismissibleMessage key={alertStatus} className="user-notification-help">{alert.label}</DismissibleMessage>
      )}
    </div>
  )
}

function BellIcon({ enabled }: { enabled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6.8 9.8a5.2 5.2 0 0 1 10.4 0c0 5 2.1 5.7 2.1 5.7H4.7s2.1-.7 2.1-5.7Z" />
      <path d="M10 18.1a2.2 2.2 0 0 0 4 0" />
      {enabled && <path className="kiss-alert-check" d="m15.2 5.1 1.5 1.5 3-3" />}
    </svg>
  )
}

function alertDescription(status: KissAlertStatus): { actionable: boolean; label: string } {
  switch (status) {
    case 'enabled':
      return { actionable: false, label: 'Gli avvisi dei baci sono attivi su questo dispositivo' }
    case 'disabled':
      return { actionable: true, label: 'Attiva gli avvisi dei baci su questo dispositivo' }
    case 'denied':
      return { actionable: true, label: 'Gli avvisi sono bloccati. Consenti le notifiche nel browser o nelle impostazioni del dispositivo, poi tocca la campanella per riprovare.' }
    case 'install-required':
      return { actionable: false, label: 'Su iPhone o iPad (iOS 16.4+), apri in Safari, scegli Condividi → Aggiungi alla schermata Home, poi apri MapMemory dalla sua icona per attivare gli avvisi.' }
    case 'unavailable':
      return { actionable: true, label: 'Configura gli avvisi dei baci su questo dispositivo' }
    case 'unsupported':
      return { actionable: false, label: 'Questo browser non supporta gli avvisi dei baci' }
    default:
      return { actionable: false, label: 'Verifica della disponibilità degli avvisi dei baci' }
  }
}
