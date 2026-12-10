/**
 * Homeloop's server clock. Runs every minute (pg_cron calls it), so pickups are handled
 * even when every phone is locked in a pocket:
 *  - an hour before an unclaimed pickup it asks the nearest adult (or everyone, for a place without an address),
 *  - moves on to the next adult after 10 minutes without an answer,
 *  - sounds the alarm when nobody is going,
 *  - reminds whoever agreed, an hour before.
 * It uses the very same rules as the app (src/lib/escalation.ts) and the same version check,
 * so a phone and the server can never both act on one step.
 *
 * Deployed as one bundled file: npm run build:tick, then paste supabase/functions/tick/dist.js.
 */
import { createClient } from 'npm:@supabase/supabase-js@2'
import { applyStep, needsReminder, nextStep, rankParents, type NextStep } from '../../../src/lib/escalation.ts'
import { accusative, genitive } from '../../../src/lib/names.ts'
import type { Member, Pickup } from '../../../src/lib/types.ts'
import { generateVapidKeys, sendPush, type VapidKeys } from '../../../src/lib/webpush.ts'

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (req: Request) => Promise<Response>): void }

const CONTACT = 'mailto:kornelijus.bag@gmail.com'
const TIME_ZONE = 'Europe/Vilnius'
const MIN = 60_000

// The server key Supabase gives every function: the legacy service-role key, or one of the newer secret keys.
function serverKey(): string {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (legacy) return legacy
  const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>
  return keys.default ?? Object.values(keys)[0]
}

const sb = createClient(Deno.env.get('SUPABASE_URL')!, serverKey(), {
  auth: { persistSession: false },
})

const at = (iso: string) => new Date(iso).toLocaleTimeString('lt-LT', { hour: '2-digit', minute: '2-digit', timeZone: TIME_ZONE })
const both = (lt: string, en: string) => 'i18n:' + JSON.stringify({ lt, en })
type Text = { lt: string; en: string }

/** The VAPID key pair is made here, once, and kept in a table only the server can read: nobody ever handles it. */
async function vapidKeys(): Promise<VapidKeys> {
  const read = async () => (await sb.from('push_keys').select('public_key, private_jwk').eq('id', 'vapid').maybeSingle()).data
  let row = await read()
  if (!row) {
    const k = await generateVapidKeys()
    const { error } = await sb
      .from('push_keys')
      .upsert({ id: 'vapid', public_key: k.publicKey, private_jwk: k.privateJwk }, { onConflict: 'id', ignoreDuplicates: true })
    if (error) throw new Error('push_keys: ' + error.message)
    row = await read()
  }
  if (!row) throw new Error('push_keys: could not read the key back')
  return { publicKey: row!.public_key, privateJwk: row!.private_jwk }
}

async function notify(keys: VapidKeys, memberIds: string[], title: Text, body: Text, tag: string): Promise<number> {
  if (!memberIds.length) return 0
  const { data: subs } = await sb.from('push_subscriptions').select('endpoint, p256dh, auth, lang').in('member_id', memberIds)
  let sent = 0
  for (const s of subs ?? []) {
    const en = s.lang === 'en'
    const status = await sendPush(s, { title: en ? title.en : title.lt, body: en ? body.en : body.lt, tag }, keys, CONTACT).catch(() => 0)
    if (status === 404 || status === 410) await sb.from('push_subscriptions').delete().eq('endpoint', s.endpoint)
    else if (status >= 200 && status < 300) sent++
  }
  return sent
}

const log = (familyId: string, kind: string, text: string) => sb.from('activity').insert({ family_id: familyId, kind, text })

async function handle(p: Pickup, members: Member[], now: number, keys: VapidKeys) {
  const name = (id: string | null) => members.find((m) => m.id === id)?.name ?? '?'
  const child = name(p.child_id)
  const when = at(p.pickup_at)

  if (p.status === 'claimed') {
    if (!p.claimed_by || !needsReminder(p, p.claimed_by, now) || (p as Pickup & { reminded_at?: string }).reminded_at) return 0
    const { data } = await sb.from('pickups').update({ reminded_at: new Date(now).toISOString() }).eq('id', p.id).is('reminded_at', null).select('id')
    if (!data?.length) return 0
    return notify(
      keys,
      [p.claimed_by],
      { lt: `Po valandos: ${accusative(child)} ${when}`, en: `In an hour: ${child} at ${when}` },
      { lt: `Tu sutikai paimti. ${p.place_name}.`, en: `You agreed to pick up. ${p.place_name}.` },
      'remind-' + p.id,
    )
  }

  const step: NextStep = nextStep(p, members, now)
  const patch = applyStep(p, step, new Date(now).toISOString())
  if (step.type === 'none' || !patch) return 0
  const { data } = await sb.from('pickups').update({ ...patch, version: p.version + 1 }).eq('id', p.id).eq('version', p.version).select('id')
  if (!data?.length) return 0 // a phone got there first

  const adults = rankParents(members, p)
  if (step.type !== 'askAll' && step.skipped) {
    await log(p.family_id, 'ask', both(`${name(step.skipped)} neatsakė per 10 min.`, `${name(step.skipped)} didn't answer within 10 min.`))
  }
  const question = {
    lt: `Ar gali paimti ${accusative(child)} ${when}?`,
    en: `Can you pick up ${child} at ${when}?`,
  }
  if (step.type === 'askAll') {
    await log(
      p.family_id,
      'ask',
      both(
        `Niekas neprisiėmė ${genitive(child)} ${when} (${p.place_name}). Klausiame visų suaugusiųjų.`,
        `Nobody has taken ${child}'s pickup at ${when} (${p.place_name}). Asking all adults.`,
      ),
    )
    const ids = adults.filter((r) => !p.declined.includes(r.member.id)).map((r) => r.member.id)
    return notify(keys, ids, question, { lt: `${p.place_name}. Kas pirmas atsakys, tas paims.`, en: `${p.place_name}. Whoever answers first picks up.` }, 'ask-' + p.id)
  }
  if (step.type === 'ask') {
    const r = adults.find((x) => x.member.id === step.memberId)
    const dist = r?.km != null ? ` (${r.km < 10 ? r.km.toFixed(1) : Math.round(r.km)} km)` : ''
    await log(
      p.family_id,
      'ask',
      both(
        `Niekas neprisiėmė ${genitive(child)} ${when}. Klausiame ${genitive(name(step.memberId))}${dist.replace('.', ',')}.`,
        `Nobody has taken ${child}'s pickup at ${when}. Asking ${name(step.memberId)}${dist}.`,
      ),
    )
    return notify(
      keys,
      [step.memberId],
      question,
      { lt: `${p.place_name}. Esi arčiausiai${dist}. Atsakyk per 10 min.`, en: `${p.place_name}. You're nearest${dist}. Answer within 10 min.` },
      'ask-' + p.id,
    )
  }
  // Nobody is going.
  await log(p.family_id, 'alert', both(`Niekas nepaims ${genitive(child)} ${when}!`, `Nobody will pick up ${child} at ${when}!`))
  return notify(
    keys,
    adults.map((r) => r.member.id),
    { lt: `Niekas nepaims ${genitive(child)} ${when}!`, en: `Nobody will pick up ${child} at ${when}!` },
    { lt: `${p.place_name}. Susiskambinkite arba paimkite patys.`, en: `${p.place_name}. Call each other or pick up yourself.` },
    'alarm-' + p.id,
  )
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  try {
    return Response.json(await tick(), { headers: CORS })
  } catch (e) {
    console.error(e)
    return Response.json({ error: String(e) }, { status: 500, headers: CORS })
  }
})

async function tick() {
  const now = Date.now()
  const keys = await vapidKeys()
  const { data: pickups, error } = await sb
    .from('pickups')
    .select('*')
    .in('status', ['open', 'asking', 'claimed'])
    .gte('pickup_at', new Date(now - 2 * 60 * MIN).toISOString())
    .lte('pickup_at', new Date(now + 61 * MIN).toISOString())
  if (error) throw new Error('pickups: ' + error.message)

  const familyIds = [...new Set((pickups ?? []).map((p) => p.family_id))]
  const { data: members } = familyIds.length ? await sb.from('members').select('*').in('family_id', familyIds) : { data: [] }
  let sent = 0
  for (const p of (pickups ?? []) as Pickup[]) {
    sent += await handle(p, ((members ?? []) as Member[]).filter((m) => m.family_id === p.family_id), now, keys).catch((e) => {
      console.error('pickup', p.id, e)
      return 0
    })
  }
  return { checked: pickups?.length ?? 0, sent, key: keys.publicKey.slice(0, 8) }
}
