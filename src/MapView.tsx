import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useRef } from 'react'
import type { Snapshot } from './lib/backend'
import { relative } from './lib/format'
import type { LocationState } from './lib/useLiveLocation'
import type { Member } from './lib/types'
import { Avatar } from './ui'

interface Props {
  snap: Snapshot
  me: Member
  locState: LocationState
}

function pinIcon(m: Member, isMe: boolean) {
  return L.divIcon({
    className: '',
    html: `<span class="pin${isMe ? ' me' : ''}" style="--c:${m.color}"><b>${m.name.slice(0, 1)}</b></span>`,
    iconSize: [44, 52],
    iconAnchor: [22, 50],
  })
}

const VILNIUS: L.LatLngTuple = [54.6872, 25.2797]

export function MapView({ snap, me, locState }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const markers = useRef(new Map<string, { pin: L.Marker; ring: L.Circle }>())
  const fitted = useRef(false)
  const located = snap.members.filter((m) => m.lat != null && m.lng != null)

  useEffect(() => {
    if (!box.current || map.current) return
    map.current = L.map(box.current, { zoomControl: false, attributionControl: true }).setView(VILNIUS, 12)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map.current)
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
      const existing = markers.current.get(member.id)
      if (existing) {
        existing.pin.setLatLng(ll)
        existing.ring.setLatLng(ll).setRadius(member.accuracy ?? 0)
      } else {
        const ring = L.circle(ll, {
          radius: member.accuracy ?? 0,
          color: member.color,
          weight: 1,
          fillOpacity: 0.12,
        }).addTo(m)
        const pin = L.marker(ll, { icon: pinIcon(member, member.id === me.id), title: member.name }).addTo(m)
        markers.current.set(member.id, { pin, ring })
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
      m.fitBounds(L.latLngBounds(located.map((x) => [x.lat!, x.lng!] as L.LatLngTuple)).pad(0.25), { maxZoom: 15 })
      fitted.current = true
    }
  }, [located, me.id])

  function focus(member: Member) {
    if (member.lat == null || !map.current) return
    map.current.flyTo([member.lat, member.lng!], 16, { duration: 0.6 })
  }

  const status: Record<LocationState, string> = {
    starting: 'Ieškoma tavo vietos…',
    on: 'Tavo vieta gyvai rodoma šeimai.',
    denied: 'Naršyklė neleidžia naudoti vietos. Leisk ją naršyklės nustatymuose, kad šeima tave matytų.',
    unsupported: 'Šis įrenginys vietos nepalaiko.',
  }

  return (
    <>
      <h2 className="screen">Kur visi</h2>
      <p className={'loc-status ' + locState} role="status">
        <span className="dot" />
        {status[locState]}
      </p>
      <div className="map" ref={box} role="application" aria-label="Šeimos žemėlapis" />
      <ul className="who-where">
        {snap.members.map((m) => (
          <li key={m.id}>
            <button onClick={() => focus(m)} disabled={m.lat == null}>
              <Avatar m={m} />
              <span className="name">
                <b>
                  {m.name}
                  {m.id === me.id && ' (tu)'}
                </b>
                <small>
                  {m.loc_at
                    ? `atnaujinta ${relative(Date.parse(m.loc_at), Date.now())}${m.accuracy ? ` · ±${Math.round(m.accuracy)} m` : ''}`
                    : 'vieta dar nežinoma'}
                </small>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="muted small">
        Vietą mato tik jūsų šeima. Saugoma tik paskutinė vieta, be istorijos. Vieta atsinaujina, kol Homeloop atidarytas
        telefone.
      </p>
    </>
  )
}
