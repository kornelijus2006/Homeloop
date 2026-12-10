import type { Chore, Member } from './types'

/** Start of the period a repeating chore belongs to: today for daily, Monday for weekly. */
function periodStart(repeat: Chore['repeat'], now: number): number {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  if (repeat === 'weekly') {
    const day = (d.getDay() + 6) % 7 // Monday = 0
    d.setDate(d.getDate() - day)
  }
  return d.getTime()
}

/** A repeating chore counts as done only for the current day or week, then comes back by itself. */
export function isDone(c: Chore, now: number): boolean {
  if (!c.done_at) return false
  if (c.repeat === 'none') return true
  return Date.parse(c.done_at) >= periodStart(c.repeat, now)
}

/** A child marked it done in this day/week and no parent has checked yet. */
export function isPending(c: Chore, now: number): boolean {
  if (!c.pending_by || !c.pending_at || isDone(c, now)) return false
  if (c.repeat === 'none') return true
  return Date.parse(c.pending_at) >= periodStart(c.repeat, now)
}

/** How much open work each member already has, in points. */
export function load(chores: Chore[], members: Member[], now: number): Map<string, number> {
  const m = new Map(members.map((x) => [x.id, 0]))
  for (const c of chores) {
    if (c.assignee && !isDone(c, now) && m.has(c.assignee)) m.set(c.assignee, m.get(c.assignee)! + c.points)
  }
  return m
}

/**
 * Share out the chores nobody has taken, fairly: biggest chore first, each to whoever
 * has the least open work at that moment (ties: fewer points earned so far, then name).
 * Returns chore id -> member id.
 */
export function fairAssign(chores: Chore[], members: Member[], now: number): Map<string, string> {
  const out = new Map<string, string>()
  if (members.length === 0) return out
  const work = load(chores, members, now)
  const open = chores
    .filter((c) => !c.assignee && !isDone(c, now))
    .sort((a, b) => b.points - a.points || a.title.localeCompare(b.title))
  for (const c of open) {
    const who = [...members].sort(
      (a, b) => work.get(a.id)! - work.get(b.id)! || a.points - b.points || a.name.localeCompare(b.name),
    )[0]
    out.set(c.id, who.id)
    work.set(who.id, work.get(who.id)! + c.points)
  }
  return out
}
