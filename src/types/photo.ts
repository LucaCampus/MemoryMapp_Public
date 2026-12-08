import type { MediaType } from './media'

// Gallery entries can include memories that have not been placed on the map.
export type GalleryPhoto = Pick<Photo, 'id' | 'title' | 'description' | 'src' | 'mediaType' | 'postedBy'>
  & Partial<Pick<Photo, 'place' | 'takenAt'>>

export type Photo = {
  id: string
  title: string
  description: string
  city: string
  place: string
  lat: number
  lng: number
  mediaType?: MediaType
  postedBy?: string
  takenAt: string
  src: string
  tone: string
}
