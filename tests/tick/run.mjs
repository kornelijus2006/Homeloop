// Runs the bundled server function against fake-supabase and a fake push service.
import { build } from 'esbuild'
import { createECDH, randomBytes } from 'node:crypto'
import ece from 'http_ece'
import assert from 'node:assert/strict'
import { db } from './fake-supabase.mjs'

let handler
globalThis.Deno = { env: { get: () => 'x' }, serve: (h) => (handler = h) }
const pushed = []
const browsers = {}
globalThis.fetch = async (url, init) => {
  const b = browsers[url]
  const text = ece.decrypt(Buffer.from(init.body), { version: 'aes128gcm', privateKey: b.ecdh, authSecret: b.auth }).toString()
  pushed.push({ to: b.member, auth: init.headers.Authorization.slice(0, 8), ...JSON.parse(text) })
  return { status: 201 }
}

await build({
  entryPoints: ['supabase/functions/tick/index.ts'], bundle: true, format: 'esm', platform: 'neutral', outfile: '/tmp/tick-test.mjs',
  plugins: [{ name: 'fake', setup(b) { b.onResolve({ filter: /^npm:@supabase/ }, () => ({ path: new URL('./fake-supabase.mjs', import.meta.url).href, external: true })) } }],
})
await import('/tmp/tick-test.mjs')

const fam = 'f1'
const m = (id, name, role, lat, lng) => ({ id, family_id: fam, name, role, lat, lng })
db.members.push(m('mama', 'Mama', 'parent', 54.68, 25.27), m('tetis', 'Tėtis', 'parent', 54.9, 23.9), m('gabija', 'Gabija', 'child', 54.68, 25.28))
function subscribe(member, lang) {
  const ecdh = createECDH('prime256v1'); ecdh.generateKeys(); const auth = randomBytes(16)
  const endpoint = 'https://push.example/' + member
  browsers[endpoint] = { ecdh, auth, member }
  db.push_subscriptions.push({ endpoint, member_id: member, family_id: fam, lang, p256dh: ecdh.getPublicKey('base64url'), auth: auth.toString('base64url') })
}
subscribe('mama', 'lt'); subscribe('tetis', 'en')
const now = Date.now()
const pickup = (id, minFromNow, extra = {}) => ({
  id, family_id: fam, child_id: 'gabija', place_name: 'Dailės būrelis', place_lat: 54.682, place_lng: 25.287,
  pickup_at: new Date(now + minFromNow * 60_000).toISOString(), status: 'open', claimed_by: null, claimed_at: null,
  asked_member: null, asked_at: null, declined: [], version: 0, ...extra,
})
db.pickups.push(
  pickup('soon', 50),                                     // unclaimed, inside the hour: ask the nearest (Mama)
  pickup('later', 120),                                   // too early: nothing
  pickup('words', 40, { place_lat: null, place_lng: null }), // no address: ask every adult
  pickup('claimed', 45, { status: 'claimed', claimed_by: 'tetis', claimed_at: new Date(now - 3 * 3600_000).toISOString() }), // reminder
)

let res = await (await handler(new Request("http://x", { method: "POST" }))).json()
const p = (id) => db.pickups.find((x) => x.id === id)
assert.equal(p('soon').status, 'asking'); assert.equal(p('soon').asked_member, 'mama'); assert.equal(p('soon').version, 1)
assert.equal(p('later').status, 'open')
assert.equal(p('words').status, 'asking'); assert.equal(p('words').asked_member, null)
assert.ok(p('claimed').reminded_at)
const to = (who, tag) => pushed.filter((x) => x.to === who && x.tag.startsWith(tag))
assert.equal(to('mama', 'ask-soon').length, 1)
assert.equal(to('mama', 'ask-soon')[0].title, 'Ar gali paimti Gabiją ' + new Date(now + 50 * 60_000).toLocaleTimeString('lt-LT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vilnius' }) + '?')
assert.equal(to('tetis', 'ask-soon').length, 0, 'only the nearest is asked')
assert.equal(to('mama', 'ask-words').length, 1); assert.equal(to('tetis', 'ask-words').length, 1)
assert.match(to('tetis', 'ask-words')[0].title, /^Can you pick up Gabija/, 'English phone gets English')
assert.equal(to('tetis', 'remind-claimed').length, 1)
assert.equal(pushed[0].auth, 'vapid t=')
assert.ok(db.push_keys[0].public_key, 'VAPID keys were created by the server')
console.log('run 1:', res, pushed.length, 'pushes')

// A minute later nothing new happens (no double asks, no second reminder).
pushed.length = 0
res = await (await handler(new Request("http://x", { method: "POST" }))).json()
assert.equal(pushed.length, 0)

// Mama doesn't answer for 10 minutes: Tėtis is asked next.
p('soon').asked_at = new Date(now - 11 * 60_000).toISOString()
res = await (await handler(new Request("http://x", { method: "POST" }))).json()
assert.equal(p('soon').asked_member, 'tetis'); assert.deepEqual(p('soon').declined, ['mama'])
assert.equal(to('tetis', 'ask-soon').length, 1)
assert.ok(db.activity.some((a) => a.text.includes('Mama neatsakė per 10 min.')))

// Tėtis doesn't answer either: nobody left, everyone gets the alarm.
pushed.length = 0
p('soon').asked_at = new Date(now - 11 * 60_000).toISOString()
await handler(new Request('http://x'))
assert.equal(p('soon').status, 'nobody')
assert.equal(to('mama', 'alarm-soon').length, 1); assert.equal(to('tetis', 'alarm-soon').length, 1)

// A subscription the push service says is gone gets removed.
globalThis.fetch = async () => ({ status: 410 })
p('later').pickup_at = new Date(now + 30 * 60_000).toISOString()
await handler(new Request('http://x'))
assert.equal(db.push_subscriptions.find((s) => s.member_id === 'mama'), undefined)
console.log('ALL GOOD')
