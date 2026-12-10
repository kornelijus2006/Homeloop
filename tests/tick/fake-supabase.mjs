// A tiny in-memory stand-in for the supabase-js calls the server function makes.
export const db = { pickups: [], members: [], activity: [], push_subscriptions: [], push_keys: [] }
class Q {
  constructor(t) { this.t = t; this.filters = []; this.op = 'select' }
  select() { if (this.op === 'select') this.op = 'select'; this.ret = true; return this }
  eq(c, v) { this.filters.push((r) => r[c] === v); return this }
  is(c, v) { this.filters.push((r) => (r[c] ?? null) === v); return this }
  in(c, vs) { this.filters.push((r) => vs.includes(r[c])); return this }
  gte(c, v) { this.filters.push((r) => r[c] >= v); return this }
  lte(c, v) { this.filters.push((r) => r[c] <= v); return this }
  update(p) { this.op = 'update'; this.patch = p; return this }
  delete() { this.op = 'delete'; return this }
  insert(row) { db[this.t].push({ ...row, created_at: new Date().toISOString() }); return Promise.resolve({ data: null, error: null }) }
  upsert(row) { if (!db[this.t].some((r) => r.id === row.id)) db[this.t].push(row); return Promise.resolve({ data: null, error: null }) }
  rows() { return db[this.t].filter((r) => this.filters.every((f) => f(r))) }
  run() {
    const rows = this.rows()
    if (this.op === 'update') rows.forEach((r) => Object.assign(r, this.patch))
    if (this.op === 'delete') db[this.t] = db[this.t].filter((r) => !rows.includes(r))
    return { data: rows.map((r) => ({ ...r })), error: null }
  }
  maybeSingle() { const { data } = this.run(); return Promise.resolve({ data: data[0] ?? null, error: null }) }
  then(ok, bad) { return Promise.resolve(this.run()).then(ok, bad) }
}
export function createClient() { return { from: (t) => new Q(t) } }
