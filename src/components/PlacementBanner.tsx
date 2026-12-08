import type { FavoritePlaceDraft } from '../hooks/useFavoritePlaces'

export type PlacementMode =
  | { kind: 'photo'; photoId: string }
  | ({ kind: 'favorite' } & FavoritePlaceDraft)
  | null

type PlacementBannerProps = {
  placementMode: PlacementMode
  onCancel: () => void
}

export function PlacementBanner({ onCancel, placementMode }: PlacementBannerProps) {
  if (!placementMode) return null

  return (
    <div className="placement-banner">
      <span>
        {placementMode.kind === 'photo'
          ? 'Cerca un luogo, poi tocca la mappa o una foto esistente per posizionare il ricordo.'
          : `Tocca la mappa per posizionare ${placementMode.emoji} ${placementMode.name}.`}
      </span>
      <button type="button" onClick={onCancel} aria-label="Chiudi messaggio e annulla il posizionamento">×</button>
    </div>
  )
}
