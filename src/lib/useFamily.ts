import { useCallback, useEffect, useRef, useState } from 'react'
import type { Snapshot } from './backend'
import { backend } from './config'

/** Loads a family and keeps it live: any change on any phone triggers a reload. */
export function useFamily(familyId: string | null) {
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const pending = useRef<number | null>(null)

  const reload = useCallback(async () => {
    if (!familyId) return
    try {
      setSnap(await backend.load(familyId))
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [familyId])

  useEffect(() => {
    if (!familyId) {
      setSnap(null)
      return
    }
    reload()
    const unsub = backend.subscribe(familyId, () => {
      // Several rows often change together; reload once.
      if (pending.current) window.clearTimeout(pending.current)
      pending.current = window.setTimeout(reload, 120)
    })
    // Safety net in case a live update is missed (phone asleep, network blip).
    const poll = window.setInterval(reload, 20_000)
    const onFocus = () => reload()
    window.addEventListener('focus', onFocus)
    return () => {
      unsub()
      window.clearInterval(poll)
      window.removeEventListener('focus', onFocus)
    }
  }, [familyId, reload])

  return { snap, error, reload }
}

/** Shared demo clock: real time plus the family's offset, so every phone agrees on "now". */
export function useNow(offsetMin: number) {
  const [real, setReal] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setReal(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [])
  return real + offsetMin * 60_000
}
