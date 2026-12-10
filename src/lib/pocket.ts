import { locale } from './i18n'
import type { Family, Member, Payout } from './types'

/** Euros a number of points is worth at the family's rate (e.g. 100 points = 10 €). */
export function eurFor(points: number, f: Pick<Family, 'payout_points' | 'payout_eur'>): number {
  if (f.payout_points <= 0) return 0
  return Math.round(((points * Number(f.payout_eur)) / f.payout_points) * 100) / 100
}

/** Points not already waiting in an open request. */
export function available(m: Member, payouts: Payout[]): number {
  const pending = payouts
    .filter((p) => p.member_id === m.id && p.status === 'requested')
    .reduce((s, p) => s + p.points, 0)
  return m.points - pending
}

export function canRequest(m: Member, payouts: Payout[], f: Pick<Family, 'payout_points'>): boolean {
  return available(m, payouts) >= f.payout_points
}

/** Points still missing for the next payout, and progress 0..1 towards it. */
export function progress(m: Member, payouts: Payout[], f: Pick<Family, 'payout_points'>) {
  const have = Math.max(0, available(m, payouts))
  const within = have % f.payout_points
  const ready = have >= f.payout_points
  return { missing: ready ? 0 : f.payout_points - within, ratio: ready ? 1 : within / f.payout_points, ready }
}

export function euro(n: number): string {
  return n.toLocaleString(locale(), { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' €'
}
