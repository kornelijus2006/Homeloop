import { useState } from 'react'
import type { Snapshot } from './lib/backend'
import { backend } from './lib/config'
import { ANSWER_TIMEOUT_MIN, ASK_BEFORE_MIN, claim, decline, etaMinutes, rankParents } from './lib/escalation'
import { accusative, dayLabel, genitive, hhmm, km, relative } from './lib/format'
import { PICKUP_PLACES, type Place } from './lib/places'
import { PlaceInput } from './PlaceInput'
import type { Member, Pickup } from './lib/types'
import { Avatar } from './ui'

interface Props {
  snap: Snapshot
  me: Member
  now: number
}

export function Pickups({ snap, me, now }: Props) {
  const [adding, setAdding] = useState(false)
  const byId = (id: string | null) => snap.members.find((m) => m.id === id)
  const visible = snap.pickups
    .filter((p) => p.status !== 'done' || Date.parse(p.pickup_at) > now - 3 * 3600_000)
    .filter((p) => me.role === 'parent' || p.child_id === me.id)
    .sort((a, b) => a.pickup_at.localeCompare(b.pickup_at))

  const groups = new Map<string, Pickup[]>()
  for (const p of visible) {
    const k = dayLabel(p.pickup_at, now)
    groups.set(k, [...(groups.get(k) ?? []), p])
  }

  return (
    <>
      <h2 className="screen">{me.role === 'parent' ? 'Kas paims?' : 'Kas mane paims?'}</h2>
      {visible.length === 0 && (
        <div className="empty">
          {me.role === 'parent' ? 'Paėmimų dar nėra. Pridėkite pirmą.' : 'Šiandien tavęs paimti nereikia.'}
        </div>
      )}
      {[...groups].map(([day, list]) => (
        <section key={day}>
          <h3 className="group">{day}</h3>
          {list.map((p) => (
            <Ticket key={p.id} p={p} snap={snap} me={me} now={now} child={byId(p.child_id)} />
          ))}
        </section>
      ))}

      {me.role === 'parent' &&
        (adding ? (
          <AddPickup snap={snap} me={me} now={now} onDone={() => setAdding(false)} />
        ) : (
          <button className="btn wide" onClick={() => setAdding(true)}>
            Pridėti paėmimą
          </button>
        ))}

    </>
  )
}

function statusLine(p: Pickup, snap: Snapshot, me: Member, now: number): string {
  const name = (id: string | null) => snap.members.find((m) => m.id === id)?.name ?? '?'
  const due = Date.parse(p.pickup_at)
  switch (p.status) {
    case 'claimed':
      return p.claimed_by === me.id ? 'Paimsi tu' : `Paims ${name(p.claimed_by)}`
    case 'done':
      return `Paimta (${name(p.claimed_by)})`
    case 'nobody':
      return 'Niekas nepaims!'
    case 'asking': {
      const left = Math.max(0, ANSWER_TIMEOUT_MIN - Math.floor((now - Date.parse(p.asked_at ?? '')) / 60_000))
      const who = p.asked_member === me.id ? 'tavęs' : genitive(name(p.asked_member))
      return `Klausiame ${who}… (dar ${left} min.)`
    }
    default: {
      const askAt = due - ASK_BEFORE_MIN * 60_000
      return `Niekas neprisiėmė. Homeloop klaus ${relative(askAt, now)}`
    }
  }
}

function Ticket({ p, snap, me, now, child }: Props & { p: Pickup; child?: Member }) {
  const [busy, setBusy] = useState(false)
  const ranked = rankParents(snap.members, p)
  const isAdult = me.role === 'parent'
  const childName = child?.name ?? 'Vaikas'

  async function act(patch: Partial<Pickup>, text: string, kind: 'claim' | 'info' | 'ask' | 'alert') {
    setBusy(true)
    const ok = await backend.updatePickup(p.id, p.version, patch)
    if (ok) await backend.log(snap.family.id, kind, text)
    setBusy(false)
  }

  return (
    <article className={'ticket ' + p.status} aria-label={`${childName}, ${p.place_name}, ${hhmm(p.pickup_at)}`}>
      <div className="ticket-main">
        <div className="time">
          {hhmm(p.pickup_at)}
          <small>{relative(Date.parse(p.pickup_at), now)}</small>
        </div>
        <div className="who-what">
          <b>{childName}</b>
          <span className="muted">{p.place_name}</span>
        </div>
      </div>
      <div className={'status ' + p.status}>
        <span className="dot" />
        {statusLine(p, snap, me, now)}
      </div>

      {(p.status === 'open' || p.status === 'asking' || p.status === 'nobody') && (
        <div className="chain" aria-label="Klausimo eilė: nuo arčiausio">
          {ranked.map(({ member, km: dist }) => {
            const cls = p.declined.includes(member.id) ? 'no' : p.asked_member === member.id ? 'now' : ''
            return (
              <span key={member.id} className={'link ' + cls}>
                <Avatar m={member} />
                {member.name}
                <span className="muted">{dist == null ? '?' : km(dist)}</span>
              </span>
            )
          })}
        </div>
      )}

      {isAdult && (
        <div className="ticket-actions">
          {(p.status === 'open' || p.status === 'asking' || p.status === 'nobody') && (
            <button
              className="btn go"
              disabled={busy}
              onClick={() => act(claim(me.id), `${me.name} paims ${accusative(childName)} ${hhmm(p.pickup_at)}.`, 'claim')}
            >
              Aš paimsiu
            </button>
          )}
          {p.status === 'claimed' && p.claimed_by === me.id && (
            <>
              <button
                className="btn go"
                disabled={busy}
                onClick={() => act({ status: 'done' }, `${childName} paimta, ${hhmm(now)}.`, 'info')}
              >
                Paimta
              </button>
              <button
                className="btn quiet"
                disabled={busy}
                onClick={() =>
                  act(
                    decline({ ...p, status: 'open', asked_member: null }, me.id, snap.members, now),
                    `${me.name} nebegalės paimti ${genitive(childName)}. Ieškome kito.`,
                    'alert',
                  )
                }
              >
                Nebegalėsiu
              </button>
            </>
          )}
          {p.status !== 'claimed' && p.status !== 'done' && (
            <button
              className="btn danger sm"
              disabled={busy}
              onClick={async () => {
                await backend.deletePickup(p.id)
                await backend.log(snap.family.id, 'info', `${me.name} ištrynė paėmimą: ${childName}, ${hhmm(p.pickup_at)}.`)
              }}
            >
              Ištrinti
            </button>
          )}
        </div>
      )}
    </article>
  )
}

function AddPickup({ snap, me, now, onDone }: Props & { onDone: () => void }) {
  const kids = snap.members.filter((m) => m.role === 'child')
  const inTwoHours = new Date(Math.ceil((now + 2 * 3600_000) / 900_000) * 900_000)
  const [childId, setChildId] = useState(kids[0]?.id ?? '')
  const [place, setPlace] = useState<Place | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Places this family picked before come first, then the sample places.
  const known: Place[] = []
  for (const p of [...snap.pickups].sort((a, b) => b.created_at.localeCompare(a.created_at))) {
    if (!known.some((k) => k.name === p.place_name)) known.push({ name: p.place_name, lat: p.place_lat, lng: p.place_lng })
  }
  for (const p of PICKUP_PLACES) if (!known.some((k) => k.name === p.name)) known.push(p)
  const [time, setTime] = useState(hhmm(inTwoHours.getTime()))
  const [tomorrow, setTomorrow] = useState(false)

  if (kids.length === 0) {
    return (
      <div className="panel">
        <p style={{ marginTop: 0 }}>Pirmiausia pridėk vaiką skiltyje „Šeima“ (paspausk savo vardą viršuje).</p>
        <button className="btn quiet wide" onClick={onDone}>
          Gerai
        </button>
      </div>
    )
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!place) return setError('Pasirink vietą iš pasiūlymų sąrašo.')
    const [h, m] = time.split(':').map(Number)
    const d = new Date(now)
    d.setHours(h, m, 0, 0)
    if (tomorrow) d.setDate(d.getDate() + 1)
    const pl = place
    await backend.addPickup(snap.family.id, {
      child_id: childId,
      place_name: pl.name,
      place_lat: pl.lat,
      place_lng: pl.lng,
      pickup_at: d.toISOString(),
    })
    const child = kids.find((k) => k.id === childId)
    await backend.log(snap.family.id, 'info', `${me.name} pridėjo: ${child?.name}, ${pl.name}, ${time}.`)
    onDone()
  }

  return (
    <form className="panel" onSubmit={save}>
      <label className="field">
        Ką paimti?
        <select value={childId} onChange={(e) => setChildId(e.target.value)}>
          {kids.map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </select>
      </label>
      <div className="field">
        <span aria-hidden="true">Iš kur?</span>
        <PlaceInput
          known={known}
          value={place}
          onChange={(p) => {
            setPlace(p)
            setError(null)
          }}
        />
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <label className="field">
          Kada?
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} required />
        </label>
        <label className="field">
          Diena
          <select value={tomorrow ? '1' : '0'} onChange={(e) => setTomorrow(e.target.value === '1')}>
            <option value="0">Šiandien</option>
            <option value="1">Rytoj</option>
          </select>
        </label>
      </div>
      <div className="row">
        <button type="button" className="btn quiet" onClick={onDone}>
          Atšaukti
        </button>
        <button className="btn">Pridėti</button>
      </div>
    </form>
  )
}

/** The question Homeloop puts to one adult, and the alarm when nobody is going. */
export function AskSheet({ snap, me, now }: Props) {
  const [dismissed, setDismissed] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  if (me.role !== 'parent') return null
  const name = (id: string | null) => snap.members.find((m) => m.id === id)?.name ?? 'Vaikas'

  const asked = snap.pickups.find((p) => p.status === 'asking' && p.asked_member === me.id)
  const alarm = snap.pickups.find((p) => p.status === 'nobody' && !dismissed.includes(p.id) && Date.parse(p.pickup_at) > now - 3600_000)
  const p = asked ?? alarm
  if (!p) return null

  const child = name(p.child_id)
  const ranked = rankParents(snap.members, p)
  const mine = ranked.find((r) => r.member.id === me.id)
  const nearest = ranked[0]?.member.id === me.id
  const left = Math.max(0, ANSWER_TIMEOUT_MIN - Math.floor((now - Date.parse(p.asked_at ?? '')) / 60_000))

  async function answer(yes: boolean) {
    if (!p) return
    setBusy(true)
    const patch = yes ? claim(me.id) : decline(p, me.id, snap.members, now)
    const ok = await backend.updatePickup(p.id, p.version, patch)
    if (ok) {
      await backend.log(
        snap.family.id,
        yes ? 'claim' : 'ask',
        yes
          ? `${me.name} paims ${accusative(child)} ${hhmm(p.pickup_at)}.`
          : `${me.name} negali paimti ${genitive(child)}.`,
      )
    }
    setBusy(false)
  }

  if (asked) {
    return (
      <div className="sheet-bg" role="dialog" aria-modal="true" aria-labelledby="ask-title">
        <div className="sheet">
          <p>
            <b>{hhmm(p.pickup_at)}</b> · {relative(Date.parse(p.pickup_at), now)}
          </p>
          <h2 id="ask-title">Ar gali paimti {accusative(child)}?</h2>
          <p>{p.place_name}</p>
          <div className="why">
            {nearest ? 'Klausiame tavęs, nes esi arčiausiai' : 'Arčiau esantys negali, todėl klausiame tavęs'}
            {mine?.km != null ? `: ${km(mine.km)}, apie ${etaMinutes(mine.km)} min. kelio.` : '.'}{' '}
            Jei neatsakysi per {left} min., klausime kito.
          </div>
          <div className="row">
            <button className="btn quiet" disabled={busy} onClick={() => answer(false)}>
              Negaliu
            </button>
            <button className="btn" disabled={busy} onClick={() => answer(true)}>
              Taip, paimsiu
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="sheet-bg" role="alertdialog" aria-modal="true" aria-labelledby="alarm-title">
      <div className="sheet alarm">
        <p>
          <b>{hhmm(p.pickup_at)}</b> · {p.place_name}
        </p>
        <h2 id="alarm-title">Niekas nepaims {genitive(child)}!</h2>
        <div className="why">Visi suaugę atsisakė arba neatsakė. Susiskambinkite arba paimkite patys.</div>
        <div className="row">
          <button className="btn quiet" style={{ color: 'var(--ink)' }} onClick={() => setDismissed([...dismissed, p.id])}>
            Supratau
          </button>
          <button className="btn" disabled={busy} onClick={() => answer(true)}>
            Aš paimsiu
          </button>
        </div>
      </div>
    </div>
  )
}
