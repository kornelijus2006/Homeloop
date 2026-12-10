import { L, lang } from './i18n'
import type { Place } from './places'

/**
 * Turns a typed address or place name into coordinates with OpenStreetMap's Nominatim.
 * Free, no key; its usage policy allows light use (about one request a second), so callers debounce.
 */
export async function searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  const q = query.trim()
  if (q.length < 3) return []
  const url =
    'https://nominatim.openstreetmap.org/search?' +
    new URLSearchParams({ q, format: 'jsonv2', limit: '5', countrycodes: 'lt', 'accept-language': lang() })
  const res = await fetch(url, { signal, headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(L('Adresų paieška neveikia.', 'Address search is not working.'))
  const rows = (await res.json()) as { display_name: string; lat: string; lon: string; name?: string }[]
  return rows.map((r) => ({ name: shortName(r.display_name, r.name), lat: Number(r.lat), lng: Number(r.lon) }))
}

/** "Vilniaus licėjus, 21, Žirmūnų g., Žirmūnai, Vilnius, …" -> "Vilniaus licėjus, Žirmūnų g. 21, Vilnius" */
export function shortName(display: string, name?: string): string {
  const parts = display.split(',').map((s) => s.trim()).filter(Boolean)
  const out: string[] = []
  let i = 0
  if (name && parts[0] === name) out.push(parts[i++])
  if (/^\d+[a-zA-Z]?$/.test(parts[i] ?? '') && parts[i + 1]) {
    out.push(`${parts[i + 1]} ${parts[i]}`)
    i += 2
  } else if (parts[i] && out.length === 0) {
    out.push(parts[i++])
  }
  const city = parts.find((p) => /Vilnius|Kaunas|Klaipėda|Šiauliai|Panevėžys|Alytus|Marijampolė/.test(p))
  if (city && !out.includes(city)) out.push(city)
  return out.join(', ')
}
