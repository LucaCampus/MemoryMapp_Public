import type { FavoritePlace } from '../data/favoritePlaces.ts'

export function sameFavoritePlaces(left: FavoritePlace[], right: FavoritePlace[]): boolean {
  return left.length === right.length && left.every((place, index) => {
    const other = right[index]
    return other && place.id === other.id && place.name === other.name && place.emoji === other.emoji
      && place.lat === other.lat && place.lng === other.lng
      && place.radiusMeters === other.radiusMeters && place.color === other.color
  })
}
