/** Accept shared place links without allowing executable or unrelated URLs. */
export function dateMapUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048) return null
  try {
    const url = new URL(value.trim())
    if (url.protocol !== 'https:' || url.username || url.password) return null
    const host = url.hostname.toLowerCase()
    const supported = host === 'maps.app.goo.gl'
      || (host === 'goo.gl' && url.pathname.startsWith('/maps/'))
      || (['google.com', 'www.google.com'].includes(host) && /^\/maps(?:\/|$)/.test(url.pathname))
      || host === 'maps.google.com'
      || host === 'maps.apple.com'
      || ['openstreetmap.org', 'www.openstreetmap.org', 'osm.org'].includes(host)
    return supported ? url.href : null
  } catch { return null }
}

/** Open a Google Maps search for the place entered in the date planner. */
export function datePlaceSearchUrl(place: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.trim())}`
}
