import { describe, expect, it } from 'vitest'
import { fairAssign, isDone, isPending, load } from './chores'
import type { Chore, Member } from './types'

const member = (id: string, points = 0): Member => ({
  id, family_id: 'f', name: id, role: 'child', color: '#000', lat: null, lng: null, loc_label: null, loc_at: null, accuracy: null, user_id: null, points,
})
const chore = (id: string, p: Partial<Chore> = {}): Chore => ({
  id, family_id: 'f', title: id, assignee: null, points: 5, repeat: 'none', done_by: null, done_at: null, pending_by: null, pending_at: null, created_at: '', ...p,
})

// Thursday 2026-12-10, 12:00 local
const NOW = new Date(2026, 11, 10, 12, 0).getTime()

describe('isDone', () => {
  it('a one-off chore stays done', () => {
    expect(isDone(chore('a', { done_at: new Date(2026, 10, 1).toISOString() }), NOW)).toBe(true)
  })
  it('a daily chore done yesterday is open again today', () => {
    expect(isDone(chore('a', { repeat: 'daily', done_at: new Date(2026, 11, 9, 20).toISOString() }), NOW)).toBe(false)
    expect(isDone(chore('a', { repeat: 'daily', done_at: new Date(2026, 11, 10, 8).toISOString() }), NOW)).toBe(true)
  })
  it('a weekly chore done on Monday is still done on Thursday, not after Sunday', () => {
    expect(isDone(chore('a', { repeat: 'weekly', done_at: new Date(2026, 11, 7, 9).toISOString() }), NOW)).toBe(true)
    expect(isDone(chore('a', { repeat: 'weekly', done_at: new Date(2026, 11, 6, 9).toISOString() }), NOW)).toBe(false)
  })
})

describe('fairAssign', () => {
  const kids = [member('Ema'), member('Lukas'), member('Gabija')]

  it('gives the open chores to whoever has the least work', () => {
    const chores = [
      chore('dishes', { assignee: 'Ema', points: 10 }),
      chore('trash', { points: 5 }),
      chore('vacuum', { points: 10 }),
    ]
    const out = fairAssign(chores, kids, NOW)
    // Biggest first: vacuum (10) -> Gabija (no work, first by name), then trash (5) -> Lukas
    expect(out.get('vacuum')).toBe('Gabija')
    expect(out.get('trash')).toBe('Lukas')
  })

  it('ends with an even split', () => {
    const chores = Array.from({ length: 6 }, (_, i) => chore('c' + i, { points: 5 }))
    const out = fairAssign(chores, kids, NOW)
    const counts = [...out.values()].reduce((m, id) => m.set(id, (m.get(id) ?? 0) + 1), new Map<string, number>())
    expect([...counts.values()]).toEqual([2, 2, 2])
  })

  it('ignores done chores and leaves assigned ones alone', () => {
    const chores = [chore('done', { done_at: new Date(NOW).toISOString() }), chore('mine', { assignee: 'Ema' })]
    expect(fairAssign(chores, kids, NOW).size).toBe(0)
  })

  it('counts open work per person', () => {
    const chores = [chore('a', { assignee: 'Ema', points: 5 }), chore('b', { assignee: 'Ema', points: 10 })]
    expect(load(chores, kids, NOW).get('Ema')).toBe(15)
  })
})

describe('isPending', () => {
  it('a child said done today: waits for a parent', () => {
    expect(isPending(chore('a', { pending_by: 'Lukas', pending_at: new Date(NOW).toISOString() }), NOW)).toBe(true)
  })
  it('a daily claim from yesterday no longer waits', () => {
    expect(isPending(chore('a', { repeat: 'daily', pending_by: 'Lukas', pending_at: new Date(2026, 11, 9, 20).toISOString() }), NOW)).toBe(false)
  })
  it('an approved chore is not pending', () => {
    expect(isPending(chore('a', { pending_by: 'Lukas', pending_at: new Date(NOW).toISOString(), done_at: new Date(NOW).toISOString() }), NOW)).toBe(false)
  })
})
