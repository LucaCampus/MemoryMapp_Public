import { PhotoFavoritesContext, useSharedPhotoFavorites } from './hooks/usePhotoFavorites'
import { PhotoSocialContext, useSharedPhotoSocial } from './hooks/usePhotoSocial'
import { SeenPhotosUserContext } from './hooks/useSeenPhotos'
import 'maplibre-gl/dist/maplibre-gl.css'
import './App.css'
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { MapView } from './components/MapView'
import { StartupScreen } from './components/StartupScreen'
import { configuredUserById, MAP_NAME, USERS, type ConfiguredUser } from './data/mapConfig'
import './components/DatePlanner.css'
import { DATE_PLANNER_ENABLED } from '../shared/features'

const DatePlanner = lazy(() => import('./components/DatePlanner'))

function App() {
  const [appReady, setAppReady] = useState(false)
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null)
  const photoFavorites = useSharedPhotoFavorites(selectedUserId)
  const photoSocial = useSharedPhotoSocial(selectedUserId)
  const [showDates, setShowDates] = useState(() => DATE_PLANNER_ENABLED && window.location.hash.startsWith('#dates'))
  const selectedUser = useMemo(() => configuredUserById(selectedUserId), [selectedUserId])
  const hasEnteredMap = Boolean((appReady || showDates) && selectedUser)
  const selectUser = useCallback((user: ConfiguredUser) => setSelectedUserId(user.id), [])
  const markReady = useCallback(() => setAppReady(true), [])
  useEffect(() => {
    const hash = () => setShowDates(DATE_PLANNER_ENABLED && window.location.hash.startsWith('#dates'))
    const push = (event: MessageEvent) => {
      if (!DATE_PLANNER_ENABLED || event.data?.type !== 'open-dates' || typeof event.data.url !== 'string') return
      try {
        const url = new URL(event.data.url)
        if (url.origin === window.location.origin && url.hash.startsWith('#dates')) window.location.hash = url.hash
      } catch { /* Ignore malformed worker messages. */ }
    }
    window.addEventListener('hashchange', hash)
    navigator.serviceWorker?.addEventListener('message', push)
    return () => { window.removeEventListener('hashchange', hash); navigator.serviceWorker?.removeEventListener('message', push) }
  }, [])

  return (
    <>
      <div className="app-stage" aria-hidden={!hasEnteredMap} inert={!hasEnteredMap}>
        <SeenPhotosUserContext.Provider value={selectedUserId}>
        <PhotoFavoritesContext.Provider value={photoFavorites}>
        <PhotoSocialContext.Provider value={photoSocial}>
        <MapView
          activeUser={selectedUser}
          mapName={MAP_NAME}
          onReady={markReady}
          onSwitchUser={() => setSelectedUserId(null)}
          onOpenDates={() => { window.location.hash = 'dates' }}
          datesOpen={showDates && !!selectedUser}
          onCloseDates={() => { window.location.hash = ''; setShowDates(false) }}
        >
          {showDates && selectedUser && <Suspense fallback={<div className="date-planner" role="status">Caricamento degli appuntamenti...</div>}>
            <DatePlanner key={selectedUser.id} user={selectedUser} onClose={() => { window.location.hash = ''; setShowDates(false) }} />
          </Suspense>}
        </MapView>
        </PhotoSocialContext.Provider>
        </PhotoFavoritesContext.Provider>
        </SeenPhotosUserContext.Provider>
      </div>
      {!hasEnteredMap && (
        <StartupScreen
          appReady={appReady || showDates}
          mapName={MAP_NAME}
          onSelectUser={selectUser}
          selectedUser={selectedUser}
          users={USERS}
        />
      )}
    </>
  )
}

export default App
