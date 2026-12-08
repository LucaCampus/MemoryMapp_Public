import { useState } from 'react'
import type { FavoritePlace } from '../data/favoritePlaces'
import type { FavoritePlaceDraft } from '../hooks/useFavoritePlaces'

const FAVORITE_EMOJIS = ['🏠','🐙', '❤️', '🍝', '✈️']

export type FavoritePlaceDialogState =
  | { kind: 'add' }
  | { kind: 'edit'; place: FavoritePlace }

type FavoritePlaceDialogProps = {
  dialog: FavoritePlaceDialogState | null
  onClose: () => void
  onSubmit: (draft: FavoritePlaceDraft) => void
}

export function FavoritePlaceDialog({ dialog, onClose, onSubmit }: FavoritePlaceDialogProps) {
  if (!dialog) return null

  return (
    <FavoritePlaceDialogForm
      key={dialog.kind === 'edit' ? dialog.place.id : 'add'}
      dialog={dialog}
      onClose={onClose}
      onSubmit={onSubmit}
    />
  )
}

function FavoritePlaceDialogForm({ dialog, onClose, onSubmit }: FavoritePlaceDialogProps & {
  dialog: FavoritePlaceDialogState
}) {
  const [name, setName] = useState(dialog.kind === 'edit' ? dialog.place.name : '')
  const [emoji, setEmoji] = useState(dialog.kind === 'edit' ? dialog.place.emoji : '📍')
  const title = dialog.kind === 'edit' ? 'Modifica luogo preferito' : 'Aggiungi luogo preferito'

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={onClose}>
      <form
        className="favorite-dialog"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault()
          const trimmedName = name.trim()

          if (!trimmedName) return

          onSubmit({
            emoji: emoji.trim() || '📍',
            name: trimmedName,
          })
        }}
      >
        <button type="button" className="dialog-close" aria-label="Chiudi messaggio" onClick={onClose}>×</button>
        <div>
          <p className="eyebrow">Luogo preferito</p>
          <h2>{title}</h2>
        </div>

        <label>
          <span>Nome</span>
          <input
            autoFocus
            maxLength={48}
            onChange={(event) => setName(event.target.value)}
            required
            type="text"
            value={name}
          />
        </label>

        <label>
          <span>Simbolo emoji</span>
          <input
            aria-describedby="emoji-help"
            className="emoji-input"
            inputMode="text"
            maxLength={16}
            onChange={(event) => setEmoji(event.target.value)}
            onFocus={(event) => event.currentTarget.select()}
            placeholder="📍"
            type="text"
            value={emoji}
          />
        </label>
        <span id="emoji-help" className="field-help">
          Type an emoji or choose one below.
        </span>
        <div className="emoji-options" aria-label="Simboli suggeriti">
          {FAVORITE_EMOJIS.map((option) => (
            <button
              key={option}
              type="button"
              className={emoji === option ? 'is-selected' : ''}
              aria-label={`Use ${option}`}
              aria-pressed={emoji === option}
              onClick={() => setEmoji(option)}
            >
              {option}
            </button>
          ))}
        </div>

        <div className="dialog-actions">
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit">{dialog.kind === 'edit' ? 'Salva' : 'Posiziona sulla mappa'}</button>
        </div>
      </form>
    </div>
  )
}
