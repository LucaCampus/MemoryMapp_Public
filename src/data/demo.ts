import type { StoredPlacedPhoto } from '../utils/photoStorage'

const fixtures = [
  { id: 'venezia', title: 'Tra i canali', city: 'Venezia', place: 'Rialto', lat: 45.438, lng: 12.336, postedBy: 'Sofia🐙' },
  { id: 'giudecca', title: 'L’ora blu', city: 'Venezia', place: 'Giudecca', lat: 45.430, lng: 12.331, postedBy: 'Andrea🐙' },
  { id: 'verona', title: 'Sul Ponte Pietra', city: 'Verona', place: 'Ponte Pietra', lat: 45.448, lng: 10.998, postedBy: 'Sofia🐙' },
  { id: 'garda', title: 'Una mattina sul lago', city: 'Malcesine', place: 'Lungolago', lat: 45.765, lng: 10.808, postedBy: 'Andrea🐙' },
]

export async function loadDemoPhotos(): Promise<StoredPlacedPhoto[]> {
  return Promise.all(fixtures.map(async (photo) => {
    const response = await fetch(import.meta.env.BASE_URL + 'demo/' + photo.id + '.jpg')
    if (!response.ok) throw new Error('Impossibile caricare le immagini dimostrative.')
    return {
      ...photo,
      id: 'portfolio-' + photo.id,
      description: '',
      tone: '#8B5CF6',
      takenAt: '2025-06-14T12:00:00.000Z',
      kind: 'placed',
      mediaType: 'image',
      backupStatus: 'local-only',
      image: await response.blob(),
    }
  }))
}
