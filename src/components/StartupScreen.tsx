import type { ConfiguredUser } from '../data/mapConfig'
import { APP_VERSION } from '../config/version'
import { UserAvatar } from './UserAvatar'

type StartupScreenProps = {
  appReady: boolean
  mapName: string
  onSelectUser: (user: ConfiguredUser) => void
  selectedUser: ConfiguredUser | null
  users: ConfiguredUser[]
}

export function StartupScreen({
  appReady,
  mapName,
  onSelectUser,
  selectedUser,
  users,
}: StartupScreenProps) {
  const isOpening = Boolean(selectedUser && !appReady)

  return (
    <section
      className="startup-screen"
      aria-busy={isOpening}
      aria-label="Scegli un utente"
    >
      <div className="startup-ambient startup-ambient-one" />
      <div className="startup-ambient startup-ambient-two" />

      <header className="startup-brand">
        <span className="startup-kicker">L'App della mia Polpetta</span>
        <h1>{mapName}</h1>
      </header>

      <div className="startup-selector">
        <p>{isOpening ? `Apertura per ${selectedUser?.label}…` : 'Chi sei?'}</p>
        <div className="startup-users">
          {users.map((user) => (
            <button
              key={user.id}
              type="button"
              className={`startup-user ${selectedUser?.id === user.id ? 'is-selected' : ''}`}
              disabled={isOpening}
              onClick={() => onSelectUser(user)}
              aria-label={`Continua come ${user.label}`}
            >
              <UserAvatar className="startup-user-avatar" user={user} />
              <strong>{user.label}</strong>
            </button>
          ))}
        </div>

        {users.length === 0 && (
          <p className="startup-empty">Aggiungi utenti in src/data/mapConfig.ts.</p>
        )}

        <div className={`startup-progress ${appReady ? 'is-ready' : ''}`} role="status">
          <span aria-hidden="true" />
          {appReady ? 'Mappa pronta' : 'Preparazione dei tuoi ricordi…'}
        </div>
      </div>
      <footer className="startup-version" aria-label="Versione app">
        <span>v{APP_VERSION}</span>
        {__APP_DEPLOY_ID__ && <small>Build {__APP_DEPLOY_ID__}</small>}
      </footer>
    </section>
  )
}
