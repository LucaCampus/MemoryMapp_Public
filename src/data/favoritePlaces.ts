import type { FavoritePlace } from '../../shared/favoritePlace.ts'

export type { FavoritePlace } from '../../shared/favoritePlace.ts'

export const favoritePlaces: FavoritePlace[] = [
  { id: 'venezia', name: 'Venezia', emoji: '\u{1F30A}', lat: 45.437, lng: 12.333, radiusMeters: 950, color: '#501ee3' },
  { id: 'verona', name: 'Verona', emoji: '\u{1F4CD}', lat: 45.448, lng: 10.998, radiusMeters: 500, color: '#e31ec5' },
]
