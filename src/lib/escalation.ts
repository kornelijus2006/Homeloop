import type { Member, Pickup } from './types'

/** If nobody has claimed a pickup this many minutes before it, Homeloop starts asking. */
export const ASK_BEFORE_MIN = 60
/** A parent who doesn't answer within this many minutes is skipped. */
export const ANSWER_TIMEOUT_MIN = 10
/** Rough city driving speed used for the "~N min away" estimate. */
const CITY_KMH = 30

const MIN = 60_000

export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(bLat - aLat)
  const dLng = toRad(bLng - aLng)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export function etaMinutes(km: number): number {
  return Math.max(1, Math.round((km / CITY_KMH) * 60))
}

export interface RankedParent {
  member: Member
  km: number | null
}

/**
 * Adults ordered nearest-first to the pickup place; adults without a location go last.
 * The person being picked up (it can be an adult too) is never asked to pick up themselves.
 */
export function rankParents(
  parents: Member[],
  pickup: Pick<Pickup, 'place_lat' | 'place_lng'> & Partial<Pick<Pickup, 'child_id'>>,
): RankedParent[] {
  return parents
    .filter((m) => m.role === 'parent' && m.id !== pickup.child_id)
    .map((member) => ({
      member,
      km:
        member.lat != null && member.lng != null && pickup.place_lat != null && pickup.place_lng != null
          ? distanceKm(member.lat, member.lng, pickup.place_lat, pickup.place_lng)
          : null,
    }))
    .sort((a, b) => {
      if (a.km == null && b.km == null) return a.member.name.localeCompare(b.member.name)
      if (a.km == null) return 1
      if (b.km == null) return -1
      return a.km - b.km || a.member.name.localeCompare(b.member.name)
    })
}

/** A place typed as words ("Grandma's house") has no coordinates, so nobody is "nearest". */
export function hasPlace(p: Pick<Pickup, 'place_lat' | 'place_lng'>): boolean {
  return p.place_lat != null && p.place_lng != null
}

/** Is this person being asked right now? With no known place, every adult who hasn't said no is asked at once. */
export function isAskedNow(p: Pickup, members: Member[], memberId: string): boolean {
  if (p.status !== 'asking') return false
  if (p.asked_member) return p.asked_member === memberId
  return !p.declined.includes(memberId) && rankParents(members, p).some((r) => r.member.id === memberId)
}

export type NextStep =
  | { type: 'none' }
  | { type: 'askAll' }
  | { type: 'ask'; memberId: string; skipped: string | null }
  | { type: 'nobody'; skipped: string | null }

/**
 * Decide what the pickup needs now. Pure: the same inputs always give the same answer,
 * so every phone reaches the same decision and the version check stops double-asking.
 */
export function nextStep(pickup: Pickup, members: Member[], now: number): NextStep {
  if (pickup.status === 'claimed' || pickup.status === 'done' || pickup.status === 'nobody') {
    return { type: 'none' }
  }
  const due = Date.parse(pickup.pickup_at)
  let declined = pickup.declined
  let skipped: string | null = null

  if (!hasPlace(pickup)) {
    // Everyone is asked together; it ends when someone says yes, everyone says no, or the time comes.
    if (now >= due) return { type: 'nobody', skipped: null }
    if (pickup.status === 'asking') return { type: 'none' }
    if (now < due - ASK_BEFORE_MIN * MIN) return { type: 'none' }
    const anyone = rankParents(members, pickup).some((r) => !declined.includes(r.member.id))
    return anyone ? { type: 'askAll' } : { type: 'nobody', skipped: null }
  }

  if (pickup.status === 'asking') {
    const askedAt = pickup.asked_at ? Date.parse(pickup.asked_at) : now
    const timedOut = now - askedAt >= ANSWER_TIMEOUT_MIN * MIN
    if (!timedOut && now < due) return { type: 'none' }
    if (pickup.asked_member) {
      skipped = pickup.asked_member
      declined = [...declined, pickup.asked_member]
    }
  } else if (now < due - ASK_BEFORE_MIN * MIN) {
    return { type: 'none' }
  }

  if (now >= due) return { type: 'nobody', skipped }

  const next = rankParents(members, pickup).find((r) => !declined.includes(r.member.id))
  if (!next) return { type: 'nobody', skipped }
  return { type: 'ask', memberId: next.member.id, skipped }
}

/** Fields to write for a step; null when nothing changes. */
export function applyStep(pickup: Pickup, step: NextStep, nowIso: string): Partial<Pickup> | null {
  if (step.type === 'none') return null
  if (step.type === 'askAll') return { status: 'asking', asked_member: null, asked_at: nowIso }
  const declined = step.skipped && !pickup.declined.includes(step.skipped)
    ? [...pickup.declined, step.skipped]
    : pickup.declined
  if (step.type === 'nobody') {
    return { status: 'nobody', asked_member: null, asked_at: null, declined }
  }
  return { status: 'asking', asked_member: step.memberId, asked_at: nowIso, declined }
}

/** A parent answers "no" to the question: move on to the next parent straight away. */
export function decline(pickup: Pickup, memberId: string, members: Member[], now: number): Partial<Pickup> {
  const declined = pickup.declined.includes(memberId) ? pickup.declined : [...pickup.declined, memberId]
  const after: Pickup = { ...pickup, declined, status: 'open', asked_member: null, asked_at: null }
  const due = Date.parse(pickup.pickup_at)
  if (!hasPlace(pickup)) {
    const anyone = rankParents(members, after).some((r) => !declined.includes(r.member.id))
    if (!anyone || now >= due) return { status: 'nobody', asked_member: null, asked_at: null, declined }
    // Still waiting on the others; if it wasn't time to ask yet, it is now.
    return { status: 'asking', asked_member: null, asked_at: pickup.asked_at ?? new Date(now).toISOString(), declined }
  }
  const next = rankParents(members, after).find((r) => !declined.includes(r.member.id))
  if (!next || now >= due) return { status: 'nobody', asked_member: null, asked_at: null, declined }
  return { status: 'asking', asked_member: next.member.id, asked_at: new Date(now).toISOString(), declined }
}

export function claim(memberId: string, now: number = Date.now()): Partial<Pickup> {
  return { status: 'claimed', claimed_by: memberId, claimed_at: new Date(now).toISOString(), asked_member: null, asked_at: null }
}

/**
 * The person who agreed to pick up gets a reminder an hour before,
 * unless they agreed within that last hour anyway.
 */
export function needsReminder(p: Pickup, memberId: string, now: number): boolean {
  if (p.status !== 'claimed' || p.claimed_by !== memberId) return false
  const due = Date.parse(p.pickup_at)
  const window = due - ASK_BEFORE_MIN * MIN
  if (now < window || now >= due) return false
  return !p.claimed_at || Date.parse(p.claimed_at) < window
}
