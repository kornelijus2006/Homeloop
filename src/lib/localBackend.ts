import type { Backend, NewChore, NewMember, NewPickup, Snapshot } from './backend'
import type { Activity, Chore, Family, Item, Member, Pickup } from './types'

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
}

const KEY = 'homeloop-local-db'
const FAMILY_KEY = 'homeloop-local-family'
const empty = (): Db => ({ families: [], members: [], pickups: [], items: [], activity: [], chores: [] })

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

function write(mutate: (db: Db) => void) {
  const db = read()
  mutate(db)
  localStorage.setItem(KEY, JSON.stringify(db))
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
    const family: Family = { id: id(), name, code: code(), clock_offset_min: 0 }
    write((db) => db.families.push(family))
    localStorage.setItem(FAMILY_KEY, family.id)
    return family
  },
  async joinFamily(c) {
    const family = read().families.find((f) => f.code === c.trim().toUpperCase())
    if (!family) throw new Error('Tokio šeimos kodo nėra.')
    localStorage.setItem(FAMILY_KEY, family.id)
    return family
  },
  async leaveFamily() {
    localStorage.removeItem(FAMILY_KEY)
  },
  async load(fid): Promise<Snapshot> {
    const db = read()
    const family = db.families.find((f) => f.id === fid)
    if (!family) throw new Error('Šeima nerasta.')
    const mine = <T extends { family_id: string }>(rows: T[]) => rows.filter((r) => r.family_id === fid)
    return {
      family,
      members: mine(db.members),
      pickups: mine(db.pickups),
      items: mine(db.items),
      activity: mine(db.activity),
      chores: mine(db.chores),
    }
  },
  subscribe(_fid, onChange) {
    listeners.add(onChange)
    return () => listeners.delete(onChange)
  },
  async addMembers(fid, members: NewMember[]) {
    const rows: Member[] = members.map((m) => ({
      lat: null, lng: null, loc_label: null, loc_at: null, points: 0, ...m, id: id(), family_id: fid,
    }))
    write((db) => db.members.push(...rows))
    return rows
  },
  async updateMember(mid, patch) {
    write((db) => {
      const m = db.members.find((x) => x.id === mid)
      if (m) Object.assign(m, patch)
    })
  },
  async addPickup(fid, p: NewPickup) {
    const row: Pickup = {
      status: 'open', claimed_by: null, asked_member: null, asked_at: null, declined: [],
      version: 0, created_at: nowIso(), ...p, id: id(), family_id: fid,
    }
    write((db) => db.pickups.push(row))
  },
  async updatePickup(pid, version, patch) {
    let ok = false
    write((db) => {
      const p = db.pickups.find((x) => x.id === pid)
      if (p && p.version === version) {
        Object.assign(p, patch, { version: version + 1 })
        ok = true
      }
    })
    return ok
  },
  async deletePickup(pid) {
    write((db) => (db.pickups = db.pickups.filter((p) => p.id !== pid)))
  },
  async addItem(fid, name, addedBy) {
    write((db) =>
      db.items.push({ id: id(), family_id: fid, name, done: false, added_by: addedBy, created_at: nowIso() }),
    )
  },
  async updateItem(iid, patch) {
    write((db) => {
      const i = db.items.find((x) => x.id === iid)
      if (i) Object.assign(i, patch)
    })
  },
  async deleteItems(ids) {
    write((db) => (db.items = db.items.filter((i) => !ids.includes(i.id))))
  },
  async addChore(fid, c: NewChore) {
    write((db) =>
      db.chores.push({
        assignee: null, ...c, id: id(), family_id: fid, done_by: null, done_at: null, created_at: nowIso(),
      }),
    )
  },
  async updateChore(cid, patch) {
    write((db) => {
      const c = db.chores.find((x) => x.id === cid)
      if (c) Object.assign(c, patch)
    })
  },
  async deleteChore(cid) {
    write((db) => (db.chores = db.chores.filter((c) => c.id !== cid)))
  },
  async addPoints(mid, points) {
    write((db) => {
      const m = db.members.find((x) => x.id === mid)
      if (m) m.points = (m.points ?? 0) + points
    })
  },
  async log(fid, kind, text) {
    write((db) => db.activity.push({ id: id(), family_id: fid, kind, text, created_at: nowIso() }))
  },
  async setClockOffset(fid, minutes) {
    write((db) => {
      const f = db.families.find((x) => x.id === fid)
      if (f) f.clock_offset_min = minutes
    })
  },
}
