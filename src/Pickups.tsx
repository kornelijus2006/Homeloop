import { useState } from 'react'
import type { Snapshot } from './lib/backend'
import { backend } from './lib/config'
import { ANSWER_TIMEOUT_MIN, ASK_BEFORE_MIN, claim, decline, etaMinutes, hasPlace, isAskedNow, needsReminder, rankParents } from './lib/escalation'
import { accusative, dayLabel, genitive, hhmm, km, relative } from './lib/format'
import { PICKUP_PLACES, type PickupPlace } from './lib/places'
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

      {adding ? (
        <AddPickup snap={snap} me={me} now={now} onDone={() => setAdding(false)} />
      ) : (
        <button className="btn wide" onClick={() => setAdding(true)}>
          {me.role === 'parent' ? 'Pridėti paėmimą' : 'Paprašyti, kad paimtų'}
        </button>
      )}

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
      if (!hasPlace(p)) {
        const waiting = rankParents(snap.members, p).filter((r) => !p.declined.includes(r.member.id)).length
        return `Klausiame visų suaugusiųjų… (laukiame ${waiting})`
      }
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
  // Only adults pick up, and nobody picks up themselves.
  const isAdult = me.role === 'parent' && p.child_id !== me.id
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
                {hasPlace(p) && <span className="muted">{dist == null ? '?' : km(dist)}</span>}
              </span>
            )
          })}
        </div>
      )}

      {me.role === 'parent' && (
        <div className="ticket-actions">
          {isAdult && (p.status === 'open' || p.status === 'asking' || p.status === 'nobody') && (
            <button
              className="btn go"
              disabled={busy}
              onClick={() => act(claim(me.id, now), `${me.name} paims ${accusative(childName)} ${hhmm(p.pickup_at)}.`, 'claim')}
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
  // A child asks to be picked up themselves; an adult can arrange it for anyone in the family.
  const who = me.role === 'child' ? [me] : snap.members
  const kids = who.filter((m) => m.role === 'child')
  const adults = who.filter((m) => m.role === 'parent')
  const inTwoHours = new Date(Math.ceil((now + 2 * 3600_000) / 900_000) * 900_000)
  const isoDay = (t: number) => {
    const d = new Date(t)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  const [childId, setChildId] = useState(me.role === 'child' ? me.id : (kids[0] ?? who[0])?.id ?? '')
  const [place, setPlace] = useState<PickupPlace | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [time, setTime] = useState(hhmm(inTwoHours.getTime()))
  const [date, setDate] = useState(isoDay(inTwoHours.getTime()))
  // Places this family picked before come first, then the sample places.
  const known: PickupPlace[] = []
  for (const p of [...snap.pickups].sort((a, b) => b.created_at.localeCompare(a.created_at))) {
    if (!known.some((k) => k.name === p.place_name)) known.push({ name: p.place_name, lat: p.place_lat, lng: p.place_lng })
  }
  for (const p of PICKUP_PLACES) if (!known.some((k) => k.name === p.name)) known.push(p)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!place) return setError('Pasirink vietą iš sąrašo arba spausk „Naudoti taip, kaip parašyta“.')
    const at = new Date(`${date}T${time}`)
    if (Number.isNaN(at.getTime())) return setError('Patikrink datą ir laiką.')
    if (at.getTime() < now - 5 * 60_000) return setError('Šis laikas jau praėjo. Pasirink vėlesnį.')
    await backend.addPickup(snap.family.id, {
      child_id: childId,
      place_name: place.name,
      place_lat: place.lat,
      place_lng: place.lng,
      pickup_at: at.toISOString(),
    })
    const person = snap.members.find((k) => k.id === childId)
    const when = `${dayLabel(at.toISOString(), now).toLowerCase()} ${time}`
    await backend.log(
      snap.family.id,
      'info',
      me.role === 'child'
        ? `${me.name} prašo paimti: ${place.name}, ${when}.`
        : `${me.name} pridėjo paėmimą: ${person?.name}, ${place.name}, ${when}.`,
    )
    onDone()
  }

  return (
    <form className="panel" onSubmit={save}>
      {me.role === 'parent' && (
        <label className="field">
          Ką paimti?
          <select value={childId} onChange={(e) => setChildId(e.target.value)}>
            {kids.length > 0 && (
              <optgroup label="Vaikai">
                {kids.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.name}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Suaugę">
              {adults.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.name}
                  {k.id === me.id ? ' (aš)' : ''}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
      )}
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
      <div className="row">
        <label className="field">
          Diena
          <input type="date" value={date} min={isoDay(now)} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <label className="field">
          Laikas
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} required />
        </label>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button type="button" className="btn quiet" onClick={onDone}>
          Atšaukti
        </button>
        <button className="btn">{me.role === 'child' ? 'Prašyti paimti' : 'Pridėti'}</button>
      </div>
    </form>
  )
}

const remindedKey = (id: string) => 'homeloop-reminded-' + id
const wasReminded = (id: string) => {
  try {
    return localStorage.getItem(remindedKey(id)) === '1'
  } catch {
    return false
  }
}
const markReminded = (id: string) => {
  try {
    localStorage.setItem(remindedKey(id), '1')
  } catch {
    /* storage unavailable: the reminder may show again, which is harmless */
  }
}

/** The question Homeloop puts to one adult, the alarm when nobody is going, and the reminder an hour before. */
export function AskSheet({ snap, me, now }: Props) {
  const [dismissed, setDismissed] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  if (me.role !== 'parent') return null
  const name = (id: string | null) => snap.members.find((m) => m.id === id)?.name ?? 'Vaikas'

  const asked = snap.pickups.find((p) => isAskedNow(p, snap.members, me.id))
  const alarm = snap.pickups.find(
    (p) => p.status === 'nobody' && !dismissed.includes(p.id) && Date.parse(p.pickup_at) > now - 3600_000 && p.child_id !== me.id,
  )
  const reminder = snap.pickups.find((p) => needsReminder(p, me.id, now) && !dismissed.includes(p.id) && !wasReminded(p.id))
  const p = asked ?? alarm
  if (!p && reminder) {
    const who = name(reminder.child_id)
    const close = () => {
      markReminded(reminder.id)
      setDismissed([...dismissed, reminder.id])
    }
    return (
      <div className="sheet-bg" role="dialog" aria-modal="true" aria-labelledby="remind-title">
        <div className="sheet remind">
          <p>
            <b>{hhmm(reminder.pickup_at)}</b> · {relative(Date.parse(reminder.pickup_at), now)}
          </p>
          <h2 id="remind-title">Nepamiršk: paimti {accusative(who)}</h2>
          <p>{reminder.place_name}</p>
          <div className="why">Tu sutikai paimti. Jei nebegali, spausk „Nebegalėsiu“, ir Homeloop paklaus kito.</div>
          <div className="row">
            <button
              className="btn quiet"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                const ok = await backend.updatePickup(
                  reminder.id,
                  reminder.version,
                  decline({ ...reminder, status: 'open', asked_member: null }, me.id, snap.members, now),
                )
                if (ok) await backend.log(snap.family.id, 'alert', `${me.name} nebegalės paimti ${genitive(who)}. Ieškome kito.`)
                setBusy(false)
                close()
              }}
            >
              Nebegalėsiu
            </button>
            <button className="btn" onClick={close}>
              Gerai, paimsiu
            </button>
          </div>
        </div>
      </div>
    )
  }
  if (!p) return null

  const child = name(p.child_id)
  const ranked = rankParents(snap.members, p)
  const mine = ranked.find((r) => r.member.id === me.id)
  const nearest = ranked[0]?.member.id === me.id
  const left = Math.max(0, ANSWER_TIMEOUT_MIN - Math.floor((now - Date.parse(p.asked_at ?? '')) / 60_000))

  async function answer(yes: boolean) {
    if (!p) return
    setBusy(true)
    const patch = yes ? claim(me.id, now) : decline(p, me.id, snap.members, now)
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
            {hasPlace(p) ? (
              <>
                {nearest ? 'Klausiame tavęs, nes esi arčiausiai' : 'Arčiau esantys negali, todėl klausiame tavęs'}
                {mine?.km != null ? `: ${km(mine.km)}, apie ${etaMinutes(mine.km)} min. kelio.` : '.'}{' '}
                Jei neatsakysi per {left} min., klausime kito.
              </>
            ) : (
              'Ši vieta be adreso, todėl klausiame visų suaugusiųjų iš karto. Kas pirmas atsakys „Taip“, tas ir paims.'
            )}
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
