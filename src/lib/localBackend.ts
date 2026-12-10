import { L } from './i18n'
import type { Backend, NewChore, NewEvent, NewMember, NewPickup, Snapshot } from './backend'
import type { Activity, CalEvent, Chore, Family, Item, Member, Note, Payout, Pickup } from './types'

/**
 * Stores everything in this browser and syncs between its tabs.
 * Used when Supabase isn't configured, and in tests. It is NOT shared between phones.
 */
interface Db {
  families: Family[]
  members: Member[]
  pickups: Pickup[]
  items: Item[]
  activity: Activity[]
  chores: Chore[]
  events: CalEvent[]
  notes: Note[]
  payouts: Payout[]
}

const KEY = 'homeloop-local-db'
const FAMILY_KEY = 'homeloop-local-family'
const empty = (): Db => ({ families: [], members: [], pickups: [], items: [], activity: [], chores: [], events: [], notes: [], payouts: [] })

function read(): Db {
  try {
    return { ...empty(), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return empty()
  }
}

const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('homeloop') : null
const listeners = new Set<() => void>()
channel?.addEventListener('message', () => listeners.forEach((l) => l()))

/** Read-modify-write under a cross-tab lock, so two tabs writing at once don't lose each other's change. */
async function write(mutate: (db: Db) => void): Promise<void> {
  const run = () => {
    const db = read()
    mutate(db)
    localStorage.setItem(KEY, JSON.stringify(db))
  }
  if (navigator.locks) await navigator.locks.request('homeloop-local-db', run)
  else run()
  channel?.postMessage('change')
  listeners.forEach((l) => l())
}

const id = () => crypto.randomUUID()
const nowIso = () => new Date().toISOString()
const code = () => Math.random().toString(36).slice(2, 8).toUpperCase()

export const localBackend: Backend = {
  kind: 'local',
  async currentFamilyId() {
    const fid = localStorage.getItem(FAMILY_KEY)
    return fid && read().families.some((f) => f.id === fid) ? fid : null
  },
  async createFamily(name) {
    const family: Family = { id: id(), name, code: code(), clock_offset_min: 0, payout_points: 100, payout_eur: 10 }
    await write((db) => db.families.push(family))
    localStorage.setItem(FAMILY_KEY, family.id)
    return family
  },
  async joinFamily(c) {
    const family = read().families.find((f) => f.code === c.trim().toUpperCase())
    if (!family) throw new Error(L('Tokio šeimos kodo nėra.', 'There is no family with this code.'))
    localStorage.setItem(FAMILY_KEY, family.id)
    return family
  },
  async deviceUserId() {
    // Each tab acts as its own device here, so one browser can play several family members in tests.
    let u = sessionStorage.getItem('homeloop-local-device')
    if (!u) sessionStorage.setItem('homeloop-local-device', (u = id()))
    return u
  },
  async account() {
    return { email: null, anonymous: true }
  },
  async signInWithGoogle() {
    throw new Error(L('Prisijungimas su Google veikia tik tikroje versijoje, ne bandomajame režime.', 'Google sign-in works only in the real version, not in test mode.'))
  },
  async signedIn() {
    return true // test mode has no accounts
  },
  async sendEmailLink() {
    throw new Error(L('Prisijungimas el. paštu veikia tik tikroje versijoje, ne bandomajame režime.', 'Email sign-in works only in the real version, not in test mode.'))
  },
  async signOut() {
    localStorage.removeItem(FAMILY_KEY)
  },
  async leaveFamily() {
    localStorage.removeItem(FAMILY_KEY)
  },
  async load(fid): Promise<Snapshot> {
    const db = read()
    const family = db.families.find((f) => f.id === fid)
    if (!family) throw new Error(L('Šeima nerasta.', 'Family not found.'))
    const mine = <T extends { family_id: string }>(rows: T[]) => rows.filter((r) => r.family_id === fid)
    return {
      family,
      members: mine(db.members),
      pickups: mine(db.pickups),
      items: mine(db.items),
      activity: mine(db.activity),
      chores: mine(db.chores),
      events: mine(db.events),
      notes: mine(db.notes),
      payouts: mine(db.payouts),
    }
  },
  subscribe(_fid, onChange) {
    listeners.add(onChange)
    return () => listeners.delete(onChange)
  },
  async addMembers(fid, members: NewMember[]) {
    const rows: Member[] = members.map((m) => ({
      lat: null, lng: null, loc_label: null, loc_at: null, accuracy: null, points: 0, user_id: null, ...m, id: id(), family_id: fid,
    }))
    await write((db) => db.members.push(...rows))
    return rows
  },
  async updateMember(mid, patch) {
    await write((db) => {
      const m = db.members.find((x) => x.id === mid)
      if (m) Object.assign(m, patch)
    })
  },
  async addPickup(fid, p: NewPickup) {
    const row: Pickup = {
      status: 'open', claimed_by: null, claimed_at: null, asked_member: null, asked_at: null, declined: [],
      version: 0, created_at: nowIso(), ...p, id: id(), family_id: fid,
    }
    await write((db) => db.pickups.push(row))
  },
  async updatePickup(pid, version, patch) {
    let ok = false
    await write((db) => {
      const p = db.pickups.find((x) => x.id === pid)
      if (p && p.version === version) {
        Object.assign(p, patch, { version: version + 1 })
        ok = true
      }
    })
    return ok
  },
  async deletePickup(pid) {
    await write((db) => (db.pickups = db.pickups.filter((p) => p.id !== pid)))
  },
  async addItem(fid, name, addedBy) {
    await write((db) =>
      db.items.push({ id: id(), family_id: fid, name, done: false, added_by: addedBy, created_at: nowIso() }),
    )
  },
  async updateItem(iid, patch) {
    await write((db) => {
      const i = db.items.find((x) => x.id === iid)
      if (i) Object.assign(i, patch)
    })
  },
  async deleteItems(ids) {
    await write((db) => (db.items = db.items.filter((i) => !ids.includes(i.id))))
  },
  async addChore(fid, c: NewChore) {
    await write((db) =>
      db.chores.push({
        assignee: null, ...c, id: id(), family_id: fid, done_by: null, done_at: null,
        pending_by: null, pending_at: null, created_at: nowIso(),
      }),
    )
  },
  async updateChore(cid, patch) {
    await write((db) => {
      const c = db.chores.find((x) => x.id === cid)
      if (c) Object.assign(c, patch)
    })
  },
  async settleChore(cid, pendingBy, patch) {
    let ok = false
    await write((db) => {
      const c = db.chores.find((x) => x.id === cid)
      if (c && c.pending_by === pendingBy) {
        Object.assign(c, patch)
        ok = true
      }
    })
    return ok
  },
  async deleteChore(cid) {
    await write((db) => (db.chores = db.chores.filter((c) => c.id !== cid)))
  },
  async addPoints(mid, points) {
    await write((db) => {
      const m = db.members.find((x) => x.id === mid)
      if (m) m.points = (m.points ?? 0) + points
    })
  },
  async addEvent(fid, e: NewEvent) {
    await write((db) => db.events.push({ ...e, id: id(), family_id: fid, created_at: nowIso() }))
  },
  async deleteEvent(eid) {
    await write((db) => (db.events = db.events.filter((e) => e.id !== eid)))
  },
  async addNote(fid, n) {
    await write((db) => db.notes.push({ ...n, id: id(), family_id: fid, created_at: nowIso() }))
  },
  async deleteNote(nid) {
    await write((db) => (db.notes = db.notes.filter((n) => n.id !== nid)))
  },
  async requestPayout(fid, memberId, points, eur) {
    await write((db) =>
      db.payouts.push({
        id: id(), family_id: fid, member_id: memberId, points, eur, status: 'requested', paid_by: null, created_at: nowIso(),
      }),
    )
  },
  async settlePayout(p, status, by) {
    let ok = false
    await write((db) => {
      const row = db.payouts.find((x) => x.id === p.id)
      if (!row || row.status !== 'requested') return
      row.status = status
      row.paid_by = by
      if (status === 'paid') {
        const m = db.members.find((x) => x.id === row.member_id)
        if (m) m.points -= row.points
      }
      ok = true
    })
    return ok
  },
  async setPayoutRate(fid, points, eur) {
    await write((db) => {
      const f = db.families.find((x) => x.id === fid)
      if (f) Object.assign(f, { payout_points: points, payout_eur: eur })
    })
  },
  async log(fid, kind, text) {
    await write((db) => db.activity.push({ id: id(), family_id: fid, kind, text, created_at: nowIso() }))
  },
  async vapidPublicKey() {
    return null
  },
  async savePush() {},
  async setClockOffset(fid, minutes) {
    await write((db) => {
      const f = db.families.find((x) => x.id === fid)
      if (f) f.clock_offset_min = minutes
    })
  },
}
