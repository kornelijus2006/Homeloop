import { describe, expect, it } from 'vitest'
import { applyStep, claim, decline, distanceKm, isAskedNow, needsReminder, nextStep, rankParents } from './escalation'
import type { Member, Pickup } from './types'

const school = { place_lat: 54.6872, place_lng: 25.2797 } // Vilnius old town

function parent(id: string, lat: number | null, lng: number | null): Member {
  return { id, family_id: 'f', name: id, role: 'parent', color: '#000', lat, lng, loc_label: null, loc_at: null, accuracy: null, user_id: null, points: 0 }
}
const kid: Member = { ...parent('kid', 54.6872, 25.2797), role: 'child' }

const near = parent('near', 54.69, 25.28) // ~0.4 km
const far = parent('far', 54.73, 25.3) // ~5 km
const unknown = parent('unknown', null, null)
const family = [far, unknown, near, kid]

const DUE = Date.parse('2026-12-10T15:00:00Z')
const MIN = 60_000

function pickup(p: Partial<Pickup> = {}): Pickup {
  return {
    id: 'p', family_id: 'f', child_id: 'kid', place_name: 'Mokykla', ...school,
    pickup_at: new Date(DUE).toISOString(), status: 'open', claimed_by: null, claimed_at: null,
    asked_member: null, asked_at: null, declined: [], version: 0, created_at: '', ...p,
  }
}

describe('distance', () => {
  it('is about 5 km for the far parent', () => {
    expect(distanceKm(far.lat!, far.lng!, school.place_lat, school.place_lng)).toBeGreaterThan(4)
    expect(distanceKm(far.lat!, far.lng!, school.place_lat, school.place_lng)).toBeLessThan(6)
  })
})

describe('rankParents', () => {
  it('orders nearest first, children excluded, unknown location last', () => {
    expect(rankParents(family, school).map((r) => r.member.id)).toEqual(['near', 'far', 'unknown'])
  })
})

describe('picking up an adult', () => {
  it('never asks the person who is being picked up', () => {
    expect(rankParents(family, { ...school, child_id: 'near' }).map((r) => r.member.id)).toEqual(['far', 'unknown'])
    expect(nextStep(pickup({ child_id: 'near' }), family, DUE - 60 * MIN)).toEqual({ type: 'ask', memberId: 'far', skipped: null })
  })
})

describe('nextStep', () => {
  it('waits while there is more than an hour left', () => {
    expect(nextStep(pickup(), family, DUE - 61 * MIN)).toEqual({ type: 'none' })
  })
  it('asks the nearest parent one hour before', () => {
    expect(nextStep(pickup(), family, DUE - 60 * MIN)).toEqual({ type: 'ask', memberId: 'near', skipped: null })
  })
  it('does nothing once someone claimed it', () => {
    expect(nextStep(pickup({ status: 'claimed', claimed_by: 'far' }), family, DUE - 5 * MIN)).toEqual({ type: 'none' })
  })
  it('waits 10 minutes for an answer', () => {
    const p = pickup({ status: 'asking', asked_member: 'near', asked_at: new Date(DUE - 60 * MIN).toISOString() })
    expect(nextStep(p, family, DUE - 51 * MIN)).toEqual({ type: 'none' })
  })
  it('moves to the next parent after 10 minutes of silence', () => {
    const p = pickup({ status: 'asking', asked_member: 'near', asked_at: new Date(DUE - 60 * MIN).toISOString() })
    expect(nextStep(p, family, DUE - 50 * MIN)).toEqual({ type: 'ask', memberId: 'far', skipped: 'near' })
  })
  it('raises the alarm when every parent said no', () => {
    const p = pickup({ declined: ['near', 'far', 'unknown'] })
    expect(nextStep(p, family, DUE - 30 * MIN)).toEqual({ type: 'nobody', skipped: null })
  })
  it('raises the alarm when the time has come and nobody claimed it', () => {
    expect(nextStep(pickup(), family, DUE)).toEqual({ type: 'nobody', skipped: null })
  })
})

describe('applyStep / decline / claim', () => {
  it('records who was skipped', () => {
    const p = pickup({ status: 'asking', asked_member: 'near' })
    const patch = applyStep(p, { type: 'ask', memberId: 'far', skipped: 'near' }, 'now')
    expect(patch).toEqual({ status: 'asking', asked_member: 'far', asked_at: 'now', declined: ['near'] })
  })
  it('a "no" goes straight to the next parent', () => {
    const p = pickup({ status: 'asking', asked_member: 'near' })
    const patch = decline(p, 'near', family, DUE - 40 * MIN)
    expect(patch.asked_member).toBe('far')
    expect(patch.declined).toEqual(['near'])
  })
  it('the last "no" raises the alarm', () => {
    const p = pickup({ status: 'asking', asked_member: 'unknown', declined: ['near', 'far'] })
    expect(decline(p, 'unknown', family, DUE - 40 * MIN).status).toBe('nobody')
  })
  it('claim clears the question and records when', () => {
    expect(claim('far', DUE - 120 * MIN)).toEqual({
      status: 'claimed', claimed_by: 'far', claimed_at: new Date(DUE - 120 * MIN).toISOString(), asked_member: null, asked_at: null,
    })
  })
})

describe('needsReminder', () => {
  const claimedEarly = () => pickup({ status: 'claimed', claimed_by: 'far', claimed_at: new Date(DUE - 3 * 60 * MIN).toISOString() })
  it('reminds the one who agreed, an hour before', () => {
    expect(needsReminder(claimedEarly(), 'far', DUE - 61 * MIN)).toBe(false)
    expect(needsReminder(claimedEarly(), 'far', DUE - 60 * MIN)).toBe(true)
    expect(needsReminder(claimedEarly(), 'near', DUE - 60 * MIN)).toBe(false)
  })
  it('no reminder if they agreed within the last hour', () => {
    const p = pickup({ status: 'claimed', claimed_by: 'far', claimed_at: new Date(DUE - 30 * MIN).toISOString() })
    expect(needsReminder(p, 'far', DUE - 20 * MIN)).toBe(false)
  })
  it('no reminder after the time has passed', () => {
    expect(needsReminder(claimedEarly(), 'far', DUE)).toBe(false)
  })
})

describe('a place in words only ("Močiutės namai")', () => {
  const noPlace = (p: Partial<Pickup> = {}) => pickup({ place_lat: null, place_lng: null, ...p })

  it('asks every adult at once an hour before', () => {
    expect(nextStep(noPlace(), family, DUE - 61 * MIN)).toEqual({ type: 'none' })
    const step = nextStep(noPlace(), family, DUE - 60 * MIN)
    expect(step).toEqual({ type: 'askAll' })
    const asking = { ...noPlace(), ...applyStep(noPlace(), step, 'now')! } as Pickup
    expect(['near', 'far', 'unknown'].every((id) => isAskedNow(asking, family, id))).toBe(true)
    expect(isAskedNow(asking, family, 'kid')).toBe(false)
  })

  it('does not time out after 10 minutes; keeps waiting for the others', () => {
    const asking = noPlace({ status: 'asking', asked_at: new Date(DUE - 60 * MIN).toISOString() })
    expect(nextStep(asking, family, DUE - 30 * MIN)).toEqual({ type: 'none' })
  })

  it('a "no" removes only that person; the last "no" raises the alarm', () => {
    const asking = noPlace({ status: 'asking', asked_at: new Date(DUE - 60 * MIN).toISOString() })
    const afterOne = decline(asking, 'near', family, DUE - 50 * MIN)
    expect(afterOne.status).toBe('asking')
    expect(isAskedNow({ ...asking, ...afterOne } as Pickup, family, 'near')).toBe(false)
    expect(isAskedNow({ ...asking, ...afterOne } as Pickup, family, 'far')).toBe(true)
    const last = decline(noPlace({ status: 'asking', declined: ['near', 'far'] }), 'unknown', family, DUE - 40 * MIN)
    expect(last.status).toBe('nobody')
  })

  it('shows no distances', () => {
    expect(rankParents(family, { place_lat: null, place_lng: null }).every((r) => r.km == null)).toBe(true)
  })
})
