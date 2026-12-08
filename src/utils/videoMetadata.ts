export type VideoGps = {
  latitude: number
  longitude: number
}

const SCAN_BYTES = 4 * 1024 * 1024
const OVERLAP_BYTES = 256
const QUICKTIME_EPOCH_SECONDS = 2_082_844_800

export async function readVideoGps(file: File): Promise<VideoGps | undefined> {
  // QuickTime's metadata atom can be anywhere in a large video. Keep memory
  // bounded while allowing a coordinate to cross a chunk boundary.
  for (let offset = 0; offset < file.size; offset += SCAN_BYTES - OVERLAP_BYTES) {
    const chunk = file.slice(offset, Math.min(file.size, offset + SCAN_BYTES))
    const gps = parseIso6709(new TextDecoder('latin1').decode(await chunk.arrayBuffer()))
    if (gps) return gps
    if (offset + SCAN_BYTES >= file.size) break
  }

  return undefined
}

/** Reads the movie creation date from an MP4/QuickTime mvhd atom. */
export async function readVideoCapturedAt(file: File): Promise<Date | undefined> {
  for (let offset = 0; offset < file.size; offset += SCAN_BYTES - OVERLAP_BYTES) {
    const chunk = new Uint8Array(await file.slice(offset, Math.min(file.size, offset + SCAN_BYTES)).arrayBuffer())
    const capturedAt = parseMovieCreationTime(chunk)
    if (capturedAt) return capturedAt
    if (offset + SCAN_BYTES >= file.size) break
  }
  return undefined
}

export function parseMovieCreationTime(bytes: Uint8Array): Date | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (let index = 4; index + 16 <= bytes.length; index += 1) {
    if (bytes[index] !== 0x6d || bytes[index + 1] !== 0x76 || bytes[index + 2] !== 0x68 || bytes[index + 3] !== 0x64) continue
    const atomSize = view.getUint32(index - 4)
    const version = bytes[index + 4]
    if ((version === 0 && atomSize < 24) || (version === 1 && atomSize < 28) || (version !== 0 && version !== 1)) continue
    const seconds = version === 0
      ? view.getUint32(index + 8)
      : index + 20 <= bytes.length ? Number(view.getBigUint64(index + 8)) : 0
    const milliseconds = (seconds - QUICKTIME_EPOCH_SECONDS) * 1_000
    if (Number.isFinite(milliseconds) && milliseconds >= Date.UTC(1990, 0, 1) && milliseconds <= Date.now() + 366 * 86_400_000) {
      return new Date(milliseconds)
    }
  }
  return undefined
}

export function parseIso6709(value: string): VideoGps | undefined {
  // Apple QuickTime stores location as ISO 6709, commonly in a ©xyz atom or
  // under com.apple.quicktime.location.ISO6709.
  const matches = value.matchAll(/([+-]\d{2}(?:\.\d+)?)([+-]\d{3}(?:\.\d+)?)(?:[+-]\d+(?:\.\d+)?)?\//g)

  for (const match of matches) {
    const latitude = Number(match[1])
    const longitude = Number(match[2])

    if (
      Number.isFinite(latitude)
      && latitude >= -90
      && latitude <= 90
      && Number.isFinite(longitude)
      && longitude >= -180
      && longitude <= 180
    ) {
      return { latitude, longitude }
    }
  }

  return undefined
}
