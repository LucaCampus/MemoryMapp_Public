import { PORTFOLIO_MODE } from '../../shared/features'
import type { ConfiguredUser } from '../data/mapConfig'
import { UserAvatar } from './UserAvatar'
import type { KissAlertStatus } from '../hooks/useKisses'
import { NotificationSettings } from './NotificationSettings'
import type { LocationStatus } from '../hooks/usePresence'
import { PresencePrivacy } from './PresencePrivacy'

type UserSessionCardProps = {
  onSwitchUser: () => void
  alertStatus: KissAlertStatus
  onEnableAlerts: () => void | Promise<void>
  locationSharing: boolean
  locationStatus: LocationStatus
  locationUserLabel: string | null
  onLocationSharingChange: (sharing: boolean) => void
  presentation?: 'details' | 'panel'
  user: ConfiguredUser | null
}

export function UserSessionCard({
  onSwitchUser,
  alertStatus,
  onEnableAlerts,
  locationSharing,
  locationStatus,
  locationUserLabel,
  onLocationSharingChange,
  presentation = 'details',
  user,
}: UserSessionCardProps) {
  if (!user) return null

  const content = (
    <div className="user-session-row">
      <UserAvatar className="user-session-avatar" user={user} />
      <div>
        <small>Stai usando la mappa come</small>
        <strong>{user.label}</strong>
      </div>
      <button type="button" className="secondary" onClick={onSwitchUser}>
        Cambia utente
      </button>
    </div>
  )

  if (presentation === 'panel') {
    return (
      <section className="tray-card user-session-card settings-panel-card">
        <div className="settings-panel-heading">
          <strong>Utente</strong>
          <small>{user.label}</small>
        </div>
        {content}
        {!PORTFOLIO_MODE && <><PresencePrivacy sharing={locationSharing} status={locationStatus}
          onSharingChange={onLocationSharingChange} userLabel={locationUserLabel} />
        <NotificationSettings alertStatus={alertStatus} onEnableAlerts={onEnableAlerts} /></>}
      </section>
    )
  }

  return (
    <details className="tray-card user-session-card compact-details">
      <summary>
        <span>Utente</span>
        <small>{user.label}</small>
      </summary>
      {content}
      {!PORTFOLIO_MODE && <><PresencePrivacy sharing={locationSharing} status={locationStatus}
        onSharingChange={onLocationSharingChange} userLabel={locationUserLabel} />
      <NotificationSettings alertStatus={alertStatus} onEnableAlerts={onEnableAlerts} /></>}
    </details>
  )
}
