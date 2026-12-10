import { useEffect, useRef, useState } from 'react'
import { backend } from './config'
import { distanceKm } from './escalation'

export type LocationState = 'starting' | 'on' | 'denied' | 'unsupported'

/** Write a new position only after moving this far, or after this long, to save battery and traffic. */
const MIN_MOVE_M = 20
const MAX_SILENCE_MS = 30_000

/**
 * Shares this phone's live GPS position with the family while the app is open.
 * Browsers stop reporting location when the page is closed; a native app would keep going.
 */
export function useLiveLocation(memberId: string | null): LocationState {
  const [state, setState] = useState<LocationState>('starting')
  const last = useRef<{ lat: number; lng: number; t: number } | null>(null)

  useEffect(() => {
    if (!memberId) return
    if (!('geolocation' in navigator)) {
      setState('unsupported')
      return
    }
    last.current = null
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        setState('on')
        const { latitude: lat, longitude: lng, accuracy } = pos.coords
        const prev = last.current
        const moved = prev ? distanceKm(prev.lat, prev.lng, lat, lng) * 1000 : Infinity
        if (prev && moved < MIN_MOVE_M && Date.now() - prev.t < MAX_SILENCE_MS) return
        last.current = { lat, lng, t: Date.now() }
        backend
          .updateMember(memberId, {
            lat,
            lng,
            accuracy: Math.round(accuracy),
            loc_label: null,
            loc_at: new Date().toISOString(),
          })
          .catch(() => (last.current = prev))
      },
      (err) => setState(err.code === err.PERMISSION_DENIED ? 'denied' : 'starting'),
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 },
    )
    return () => navigator.geolocation.clearWatch(id)
  }, [memberId])

  return state
}
