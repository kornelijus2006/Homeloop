import { describe, expect, it } from 'vitest'
import { available, canRequest, eurFor, euro, progress } from './pocket'
import type { Member, Payout } from './types'

const fam = { payout_points: 100, payout_eur: 10 }
const kid = (points: number): Member => ({
  id: 'g', family_id: 'f', name: 'Gabija', role: 'child', color: '#000', lat: null, lng: null,
  loc_label: null, loc_at: null, accuracy: null, user_id: null, points,
})
const req = (points: number, status: Payout['status'] = 'requested'): Payout => ({
  id: 'r' + points + status, family_id: 'f', member_id: 'g', points, eur: 10, status, paid_by: null, created_at: '',
})

describe('pocket money', () => {
  it('100 points are 10 €', () => {
    expect(eurFor(100, fam)).toBe(10)
    expect(eurFor(75, fam)).toBe(7.5)
  })
  it('can ask at 100 points, not at 95', () => {
    expect(canRequest(kid(100), [], fam)).toBe(true)
    expect(canRequest(kid(95), [], fam)).toBe(false)
  })
  it('an open request holds its points so they cannot be asked for twice', () => {
    expect(available(kid(130), [req(100)])).toBe(30)
    expect(canRequest(kid(130), [req(100)], fam)).toBe(false)
    expect(available(kid(130), [req(100, 'declined')])).toBe(130)
  })
  it('shows what is missing for the next 10 €', () => {
    expect(progress(kid(75), [], fam)).toEqual({ missing: 25, ratio: 0.75, ready: false })
    expect(progress(kid(120), [], fam).ready).toBe(true)
  })
  it('formats euros the Lithuanian way', () => {
    expect(euro(10)).toBe('10 €')
    expect(euro(7.5)).toBe('7,50 €')
  })
})
