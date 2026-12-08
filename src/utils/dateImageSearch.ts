import type { DateActivity } from '../../shared/dates'

export type OnlineDateImage = {
  title: string
  thumbnail: string
  credit: NonNullable<DateActivity['imageCredit']>
}

type CommonsPage = {
  title?: string
  imageinfo?: Array<{
    thumburl?: string
    mime?: string
    extmetadata?: Record<string, { value?: string }>
  }>
}

function plainText(html: string) {
  const document = new DOMParser().parseFromString(html, 'text/html')
  return (document.body.textContent ?? '').replace(/\s+/g, ' ').trim()
}

export async function searchDateImages(query: string): Promise<OnlineDateImage[]> {
  const params = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', origin: '*', generator: 'search',
    gsrsearch: query.trim(), gsrnamespace: '6', gsrlimit: '12', prop: 'imageinfo',
    iiprop: 'url|mime|extmetadata', iiurlwidth: '800',
    iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl' })
  const response = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, { signal: AbortSignal.timeout(12000) })
  if (!response.ok) throw new Error('Impossibile cercare foto online. Riprova.')
  const data = await response.json() as { query?: { pages?: CommonsPage[] }; error?: { info?: string } }
  if (data.error) throw new Error('Impossibile cercare foto online. Riprova.')
  return (data.query?.pages ?? []).flatMap((page) => {
    const info = page.imageinfo?.[0]
    if (!page.title?.startsWith('File:') || !info?.thumburl || !['image/jpeg', 'image/png', 'image/webp'].includes(info.mime ?? '')) return []
    const thumbnail = new URL(info.thumburl)
    if (thumbnail.protocol !== 'https:' || thumbnail.hostname !== 'upload.wikimedia.org') return []
    const metadata = info.extmetadata
    const author = plainText(metadata?.Artist?.value ?? '') || 'Wikimedia Commons contributor'
    const license = plainText(metadata?.LicenseShortName?.value ?? '') || 'See file page'
    const licenseUrl = metadata?.LicenseUrl?.value
    return [{ title: page.title.slice(5).replace(/_/g, ' '), thumbnail: thumbnail.href,
      credit: { author: author.slice(0, 200), license: license.slice(0, 80),
        sourceUrl: `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title).replace(/%3A/i, ':')}`,
        ...(licenseUrl?.startsWith('https://') ? { licenseUrl } : {}) } }]
  })
}
