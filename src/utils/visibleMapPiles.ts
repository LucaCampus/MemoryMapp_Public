import type { PhotoPile } from './groupPhotos.ts'

// Keep a margin so markers do not disappear at the edge while panning.
export function visibleMapPiles(
  piles: PhotoPile[],
  project: (coordinates: [number, number]) => { x: number; y: number },
  width: number,
  height: number,
  centerLng: number,
  activeId: string | null,
  limit = Infinity,
): PhotoPile[] {
  const margin = 160
  return piles.map((pile) => {
    const lng = pile.lng + 360 * Math.round((centerLng - pile.lng) / 360)
    const { x, y } = project([lng, pile.lat])
    return { pile, x, y, distance: (x - width / 2) ** 2 + (y - height / 2) ** 2 }
  }).filter(({ pile, x, y }) => pile.id === activeId || (
    x >= -margin && x <= width + margin && y >= -margin && y <= height + margin
  )).sort((a, b) => {
    if (a.pile.id === activeId) return -1
    if (b.pile.id === activeId) return 1
    return a.distance - b.distance
  }).slice(0, limit).map(({ pile }) => pile)
}
