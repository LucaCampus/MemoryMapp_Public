import type { Photo } from '../types/photo'
import type { UnplacedPhoto } from './importPhotos'

export function photoAtCoordinates(
  photo: Photo | UnplacedPhoto,
  lat: number,
  lng: number,
  placementDate = new Date(),
): Photo {
  assertCoordinates(lat, lng)

  if ('lat' in photo) {
    return {
      ...photo,
      city: 'Manual places',
      lat,
      lng,
      place: 'Placed on the map',
    }
  }

  return {
    city: 'Manual places',
    description: photo.description,
    id: photo.id,
    lat,
    lng,
    mediaType: photo.mediaType,
    place: 'Placed on the map',
    postedBy: photo.postedBy,
    src: photo.src,
    takenAt: photo.takenAt ?? placementDate.toISOString(),
    title: photo.title,
    tone: '#d9859f',
  }
}

function assertCoordinates(lat: number, lng: number) {
  if (
    !Number.isFinite(lat)
    || lat < -90
    || lat > 90
    || !Number.isFinite(lng)
    || lng < -180
    || lng > 180
  ) {
    throw new Error('Coordinate della foto non valide.')
  }
}
