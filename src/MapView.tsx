import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import 'maplibre-gl/dist/maplibre-gl.css'
import { maplibreGL } from '@maplibre/maplibre-gl-leaflet'
import { setWorkerUrl } from 'maplibre-gl'
// MapLibre draws in a web worker; Vite bundles it separately and gives us its address.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'

setWorkerUrl(workerUrl)
import { useEffect, useRef } from 'react'
import type { Snapshot } from './lib/backend'
import { distanceKm } from './lib/escalation'
import { km, relative } from './lib/format'
import { L as tr } from './lib/i18n'
import { ArtMap, Hero } from './art'
import type { LocationState } from './lib/useLiveLocation'
import type { Member } from './lib/types'
import { Avatar } from './ui'

interface Props {
  snap: Snapshot
  me: Member
  locState: LocationState
}

const VILNIUS: L.LatLngTuple = [54.6872, 25.2797]
/** Minutes after which a position is marked as old. */
const STALE_MIN = 30

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

function pinIcon(m: Member, isMe: boolean, stale: boolean) {
  return L.divIcon({
    className: 'pin-wrap',
    html:
      `<span class="pin${isMe ? ' me' : ''}${stale ? ' stale' : ''}" style="--c:${m.color}">` +
      `<span class="pin-face">${esc(m.name.slice(0, 1))}</span>` +
      `<span class="pin-name">${esc(isMe ? tr('Tu', 'You') : m.name)}${stale ? ' <i>⏱</i>' : ''}</span></span>`,
    iconSize: [56, 64],
    iconAnchor: [28, 30],
  })
}

function hasWebGL() {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

const isStale = (m: Member) => !m.loc_at || Date.now() - Date.parse(m.loc_at) > STALE_MIN * 60_000

export function MapView({ snap, me, locState }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const markers = useRef(new Map<string, { pin: L.Marker; ring: L.Circle; key: string }>())
  const fitted = useRef(false)
  const located = snap.members.filter((m) => m.lat != null && m.lng != null)
  const meNow = snap.members.find((m) => m.id === me.id) ?? me

  useEffect(() => {
    if (!box.current || map.current) return
    map.current = L.map(box.current, { zoomControl: false, attributionControl: false }).setView(VILNIUS, 12)
    // OpenFreeMap "Liberty": sharp vector map from OpenStreetMap data. Free, no key, no usage limits.
    // Vector maps need WebGL; on the rare device without it, fall back to plain OpenStreetMap images.
    if (hasWebGL()) {
      maplibreGL({ style: 'https://tiles.openfreemap.org/styles/liberty' }).addTo(map.current)
    } else {
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map.current)
    }
    L.control
      .attribution({ prefix: false, position: 'bottomleft' })
      .addAttribution(
        '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      )
      .addTo(map.current)
    return () => {
      map.current?.remove()
      map.current = null
      markers.current.clear()
      fitted.current = false
    }
  }, [])

  // Move pins as positions change on any phone
  useEffect(() => {
    const m = map.current
    if (!m) return
    const seen = new Set<string>()
    for (const member of located) {
      seen.add(member.id)
      const ll: L.LatLngTuple = [member.lat!, member.lng!]
      const mine = member.id === me.id
      const stale = isStale(member)
      const key = `${member.name}|${member.color}|${mine}|${stale}`
      const existing = markers.current.get(member.id)
      if (existing) {
        existing.pin.setLatLng(ll)
        existing.ring.setLatLng(ll).setRadius(member.accuracy ?? 0)
        if (existing.key !== key) {
          existing.pin.setIcon(pinIcon(member, mine, stale))
          existing.key = key
        }
      } else {
        const ring = L.circle(ll, {
          radius: member.accuracy ?? 0,
          stroke: false,
          fillColor: member.color,
          fillOpacity: 0.14,
          interactive: false,
        }).addTo(m)
        const pin = L.marker(ll, {
          icon: pinIcon(member, mine, stale),
          title: member.name,
          zIndexOffset: mine ? 1000 : 0,
        }).addTo(m)
        markers.current.set(member.id, { pin, ring, key })
      }
    }
    for (const [id, mk] of markers.current) {
      if (!seen.has(id)) {
        mk.pin.remove()
        mk.ring.remove()
        markers.current.delete(id)
      }
    }
    if (!fitted.current && located.length) {
      showAll()
      fitted.current = true
    }
  })

  function showAll() {
    if (!map.current || !located.length) return
    map.current.flyToBounds(L.latLngBounds(located.map((x) => [x.lat!, x.lng!] as L.LatLngTuple)).pad(0.2), {
      maxZoom: 15,
      duration: 0.6,
    })
  }

  function focus(member: Member) {
    if (member.lat == null || !map.current) return
    map.current.flyTo([member.lat, member.lng!], 16, { duration: 0.6 })
    box.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  const status: Record<LocationState, string> = {
    starting: tr('Ieškoma tavo vietos…', 'Finding your location…'),
    on: tr('Tavo vieta gyvai rodoma šeimai', 'Your family sees your location live'),
    denied: tr(
      'Naršyklė neleidžia naudoti vietos. Leisk ją naršyklės nustatymuose, kad šeima tave matytų.',
      "The browser doesn't allow location. Allow it in the browser settings so your family can see you.",
    ),
    unsupported: tr('Šis įrenginys vietos nepalaiko.', "This device doesn't support location."),
  }

  const others = snap.members
    .filter((m) => m.id !== me.id)
    .map((m) => ({
      m,
      dist:
        m.lat != null && meNow.lat != null ? distanceKm(meNow.lat, meNow.lng!, m.lat, m.lng!) : null,
    }))
    .sort((a, b) => (a.dist ?? 1e9) - (b.dist ?? 1e9))

  return (
    <>
      <Hero title={tr('Kur visi', 'Where is everyone')} art={<ArtMap />} sub={tr('Vieta matoma tik šeimai ir tik kai pats įjungi', 'Only your family sees it, and only when you turn it on')} />
      <div className="map-card">
        <div className="map" ref={box} role="application" aria-label={tr('Šeimos žemėlapis', 'Family map')} />
        <p className={'loc-status ' + locState} role="status">
          <span className="dot" />
          {status[locState]}
        </p>
        <div className="map-buttons">
          <button type="button" onClick={showAll} aria-label={tr('Rodyti visus', 'Show everyone')}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
            </svg>
          </button>
          <button type="button" onClick={() => focus(meNow)} disabled={meNow.lat == null} aria-label={tr('Rodyti mane', 'Show me')}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="3.5" />
              <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
            </svg>
          </button>
        </div>
      </div>

      <ul className="who-where">
        {others.map(({ m, dist }) => (
          <li key={m.id}>
            <button onClick={() => focus(m)} disabled={m.lat == null} className={isStale(m) ? 'stale' : ''}>
              <Avatar m={m} />
              <span className="name">
                <b>{m.name}</b>
                <small>
                  {m.loc_at
                    ? tr(`atnaujinta ${relative(Date.parse(m.loc_at), Date.now())}`, `updated ${relative(Date.parse(m.loc_at), Date.now())}`)
                    : tr('vieta dar nežinoma', 'location not known yet')}
                </small>
              </span>
              {dist != null && <span className="dist">{km(dist)}</span>}
            </button>
          </li>
        ))}
      </ul>
      <p className="muted small">
        {tr(
          `Vietą mato tik jūsų šeima. Saugoma tik paskutinė vieta, be istorijos. Vieta atsinaujina, kol Homeloop atidarytas telefone; senesnės nei ${STALE_MIN} min. vietos pažymėtos laikrodžiu.`,
          `Only your family sees locations. Only the latest one is kept, no history. Locations update while Homeloop is open on the phone; ones older than ${STALE_MIN} min are marked with a clock.`,
        )}
      </p>
    </>
  )
}

export default MapView
