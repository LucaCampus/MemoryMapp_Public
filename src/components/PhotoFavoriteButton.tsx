import { usePhotoFavorites } from '../hooks/usePhotoFavorites'

export function PhotoFavoriteButton({ photoId, photoTitle, compact = false, onSelected }: { photoId: string; photoTitle?: string; compact?: boolean; onSelected?: () => void }) {
  const { favoriteId, proposal, pending, change, userId } = usePhotoFavorites()
  const favorite = favoriteId === photoId
  return <button
    type="button"
    className={`photo-favorite-button${favorite ? ' is-favorite' : ''}${compact ? ' is-compact' : ''}`}
    aria-label={favorite ? 'Ricordo preferito della coppia' : 'Proponi come ricordo preferito della coppia'}
    aria-pressed={favorite}
    title={favorite ? 'Ricordo preferito della coppia' : 'Scegli come ricordo preferito della coppia'}
    disabled={pending || favorite || Boolean(proposal)}
    onClick={(event) => {
      event.stopPropagation()
      if (!userId) return
      if (favoriteId && !window.confirm(`Vuoi proporre ${photoTitle ? `“${photoTitle}”` : 'questo ricordo'} come nuovo preferito della coppia? L’altra persona riceverà una richiesta e dovrà approvarla.`)) return
      void change({ action: 'select', photoId, userId }).then((selected) => {
        if (selected) onSelected?.()
      })
    }}
  >{compact
    ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.6 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9L12 2.6Z" /></svg>
    : <span aria-hidden="true">{favorite ? '\u2605' : '\u2606'}</span>}</button>
}
