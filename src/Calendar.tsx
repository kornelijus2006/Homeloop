import { useState } from 'react'
import type { Snapshot } from './lib/backend'
import { backend } from './lib/config'
import { hhmm } from './lib/format'
import type { Member } from './lib/types'
import type { Tab } from './Today'
import { Avatar } from './ui'

const WEEKDAYS = ['Pr', 'An', 'Tr', 'Kt', 'Pn', 'Št', 'Sk']

function startOfDay(t: number) {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}
function mondayOf(t: number) {
  const d = new Date(startOfDay(t))
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.getTime()
}
function addDays(t: number, n: number) {
  const d = new Date(t)
  d.setDate(d.getDate() + n)
  return d.getTime()
}
const sameDay = (iso: string, day: number) => startOfDay(Date.parse(iso)) === day

interface Props {
  snap: Snapshot
  me: Member
  now: number
  go: (t: Tab) => void
}

export function Calendar({ snap, me, now, go }: Props) {
  const today = startOfDay(now)
  const [day, setDay] = useState(today)
  const [adding, setAdding] = useState(false)
  const week = mondayOf(day)
  const byId = (id: string | null) => snap.members.find((m) => m.id === id)

  const hasSomething = (d: number) =>
    snap.events.some((e) => sameDay(e.starts_at, d)) || snap.pickups.some((p) => sameDay(p.pickup_at, d))

  type Row = { t: string; key: string; node: React.ReactNode }
  const rows: Row[] = [
    ...snap.events
      .filter((e) => sameDay(e.starts_at, day))
      .map((e) => {
        const people = e.member_ids.map((id) => byId(id)).filter(Boolean) as Member[]
        const end = e.duration_min ? hhmm(Date.parse(e.starts_at) + e.duration_min * 60_000) : null
        return {
          t: e.starts_at,
          key: e.id,
          node: (
            <div className="event" style={{ ['--c' as string]: people[0]?.color ?? 'var(--ink)' }}>
              <span className="ev-time">
                {hhmm(e.starts_at)}
                {end && <small>–{end}</small>}
              </span>
              <span className="ev-body">
                <b>{e.title}</b>
                <span className="ev-who">
                  {people.length ? (
                    people.map((p) => (
                      <span key={p.id} className="chip">
                        <Avatar m={p} />
                        {p.name}
                      </span>
                    ))
                  ) : (
                    <span className="chip all">Visa šeima</span>
                  )}
                </span>
              </span>
              <button className="x" aria-label={`Ištrinti: ${e.title}`} onClick={() => backend.deleteEvent(e.id)}>
                ×
              </button>
            </div>
          ),
        }
      }),
    ...snap.pickups
      .filter((p) => sameDay(p.pickup_at, day))
      .map((p) => {
        const child = byId(p.child_id)
        const who =
          p.status === 'claimed' || p.status === 'done'
            ? `paims ${byId(p.claimed_by)?.name ?? ''}`
            : p.status === 'nobody'
              ? 'niekas nepaims!'
              : 'dar niekas neprisiėmė'
        return {
          t: p.pickup_at,
          key: p.id,
          node: (
            <button className={'event pickup ' + p.status} onClick={() => go('pickups')} style={{ ['--c' as string]: child?.color }}>
              <span className="ev-time">{hhmm(p.pickup_at)}</span>
              <span className="ev-body">
                <b>Paimti: {child?.name}</b>
                <span className="muted small">
                  {p.place_name} · {who}
                </span>
              </span>
            </button>
          ),
        }
      }),
  ].sort((a, b) => a.t.localeCompare(b.t))

  const title = new Date(day).toLocaleDateString('lt-LT', { weekday: 'long', month: 'long', day: 'numeric' })

  return (
    <>
      <div className="cal-head">
        <h2 className="screen">Kalendorius</h2>
        <div className="row" style={{ flex: 'none' }}>
          <button className="btn quiet sm" aria-label="Ankstesnė savaitė" onClick={() => setDay(addDays(day, -7))}>
            ‹
          </button>
          <button className="btn quiet sm" disabled={day === today} onClick={() => setDay(today)}>
            Šiandien
          </button>
          <button className="btn quiet sm" aria-label="Kita savaitė" onClick={() => setDay(addDays(day, 7))}>
            ›
          </button>
        </div>
      </div>

      <div className="days" role="tablist" aria-label="Savaitės dienos">
        {WEEKDAYS.map((w, i) => {
          const d = addDays(week, i)
          return (
            <button
              key={d}
              role="tab"
              aria-selected={d === day}
              className={(d === day ? 'on' : '') + (d === today ? ' today' : '')}
              onClick={() => setDay(d)}
            >
              {w}
              <b>{new Date(d).getDate()}</b>
              <span className={'dot' + (hasSomething(d) ? '' : ' none')} />
            </button>
          )
        })}
      </div>

      <h3 className="group">{title.charAt(0).toUpperCase() + title.slice(1)}</h3>
      {rows.length === 0 && <div className="empty">Šią dieną nieko nesuplanuota.</div>}
      {rows.map((r) => (
        <div key={r.key}>{r.node}</div>
      ))}

      {adding ? (
        <AddEvent snap={snap} me={me} day={day} onDone={() => setAdding(false)} />
      ) : (
        <button className="btn wide" style={{ marginTop: 12 }} onClick={() => setAdding(true)}>
          Pridėti įvykį
        </button>
      )}
    </>
  )
}

function AddEvent({ snap, me, day, onDone }: { snap: Snapshot; me: Member; day: number; onDone: () => void }) {
  const iso = new Date(day - new Date(day).getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(iso)
  const [time, setTime] = useState('18:00')
  const [duration, setDuration] = useState(60)
  const [who, setWho] = useState<string[]>([])

  return (
    <form
      className="panel"
      style={{ marginTop: 12 }}
      onSubmit={async (e) => {
        e.preventDefault()
        if (!title.trim()) return
        const starts = new Date(`${date}T${time}`)
        await backend.addEvent(snap.family.id, {
          title: title.trim(),
          starts_at: starts.toISOString(),
          duration_min: duration,
          member_ids: who,
          created_by: me.id,
        })
        await backend.log(snap.family.id, 'info', `${me.name} įrašė į kalendorių: ${title.trim()}, ${date.slice(5).replace('-', '.')} ${time}.`)
        onDone()
      }}
    >
      <label className="field">
        Kas vyks?
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="pvz. Tėvų susirinkimas" autoFocus required />
      </label>
      <div className="row">
        <label className="field">
          Data
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <label className="field">
          Laikas
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} required />
        </label>
      </div>
      <label className="field">
        Trukmė
        <select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
          <option value={0}>Nenurodyta</option>
          <option value={30}>30 min.</option>
          <option value={60}>1 val.</option>
          <option value={120}>2 val.</option>
          <option value={180}>3 val.</option>
        </select>
      </label>
      <fieldset className="field who-pick">
        <legend>Kam? (nieko nepažymėjus – visai šeimai)</legend>
        <div className="ev-who">
          {snap.members.map((m) => (
            <button
              type="button"
              key={m.id}
              className={'chip' + (who.includes(m.id) ? ' picked' : '')}
              aria-pressed={who.includes(m.id)}
              onClick={() => setWho(who.includes(m.id) ? who.filter((x) => x !== m.id) : [...who, m.id])}
            >
              <Avatar m={m} />
              {m.name}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="row">
        <button type="button" className="btn quiet" onClick={onDone}>
          Atšaukti
        </button>
        <button className="btn">Pridėti</button>
      </div>
    </form>
  )
}
