import { groupPhotosForZoom, type PhotoPile } from './groupPhotos.ts'

export const SPLIT_SEARCH_STEP = 0.2
export const SPLIT_REVEAL_MARGIN = 0.35
export const COLLISION_REVEAL_STEP = 1.25
export const UNSPLITTABLE_REVEAL_STEP = 0.8

export function pileExpansionZoom({
  currentZoom,
  maxZoom,
  pile,
}: {
  currentZoom: number
  maxZoom: number
  pile: PhotoPile
}): number {
  const availableRange = Math.max(0, maxZoom - currentZoom)
  const searchSteps = Math.ceil(availableRange / SPLIT_SEARCH_STEP)

  for (let index = 1; index <= searchSteps; index += 1) {
    const candidateZoom = Math.min(maxZoom, currentZoom + index * SPLIT_SEARCH_STEP)
    const childPiles = groupPhotosForZoom(
      pile.photos,
      pile.favoritePlaces ?? [],
      candidateZoom,
    )

    if (childPiles.length >= 2) {
      const firstSplitZoom = candidateZoom + SPLIT_REVEAL_MARGIN
      const collisionVisibilityZoom = pile.kind === 'collision'
        ? currentZoom + COLLISION_REVEAL_STEP
        : currentZoom

      return Math.min(maxZoom, Math.max(firstSplitZoom, collisionVisibilityZoom))
    }
  }

  return Math.min(maxZoom, currentZoom + UNSPLITTABLE_REVEAL_STEP)
}
