import { both, L, locale } from './lib/i18n'
import { useState } from 'react'
import type { Snapshot } from './lib/backend'
import { backend } from './lib/config'
import { hhmm } from './lib/format'
import type { Member } from './lib/types'
import type { Tab } from './Today'
import { Avatar, icons } from './ui'
import { ArtCalendar, Hero } from './art'
import { googleCalendarUrl } from './lib/gcal'

const weekdays = () => L('Pr An Tr Kt Pn Št Sk', 'Mon Tue Wed Thu Fri Sat Sun').split(' ')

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
                    <span className="chip all">{L('Visa šeima', 'Whole family')}</span>
                  )}
                </span>
                <span className="ev-actions">
                  <a
                    className="gcal"
                    href={googleCalendarUrl(e, (people.length ? people.map((p) => p.name).join(', ') : L('Visa šeima', 'Whole family')) + ' · Homeloop')}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={L(`Į Google kalendorių: ${e.title}`, `Add to Google Calendar: ${e.title}`)}
                  >
                    {icons.calAdd}
                    {L('Į Google kalendorių', 'Add to Google Calendar')}
                  </a>
                </span>
              </span>
              <button className="x" aria-label={L(`Ištrinti: ${e.title}`, `Delete: ${e.title}`)} onClick={() => backend.deleteEvent(e.id)}>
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
            ? L(`paims ${byId(p.claimed_by)?.name ?? ''}`, `${byId(p.claimed_by)?.name ?? ''} picks up`)
            : p.status === 'nobody'
              ? L('niekas nepaims!', 'nobody will pick up!')
              : L('dar niekas neprisiėmė', 'nobody has taken it yet')
        return {
          t: p.pickup_at,
          key: p.id,
          node: (
            <button className={'event pickup ' + p.status} onClick={() => go('pickups')} style={{ ['--c' as string]: child?.color }}>
              <span className="ev-time">{hhmm(p.pickup_at)}</span>
              <span className="ev-body">
                <b>{L('Paimti', 'Pick up')}: {child?.name}</b>
                <span className="muted small">
                  {p.place_name} · {who}
                </span>
              </span>
            </button>
          ),
        }
      }),
  ].sort((a, b) => a.t.localeCompare(b.t))

  const title = new Date(day).toLocaleDateString(locale(), { weekday: 'long', month: 'long', day: 'numeric' })

  return (
    <>
      <Hero title={L('Kalendorius', 'Calendar')} art={<ArtCalendar />} sub={L('Visos šeimos savaitė vienoje vietoje', "The whole family's week in one place")} />
      <div className="cal-head">
        <span />
        <div className="row" style={{ flex: 'none', marginBottom: 8 }}>
          <button className="btn quiet sm" aria-label={L('Ankstesnė savaitė', 'Previous week')} onClick={() => setDay(addDays(day, -7))}>
            ‹
          </button>
          <button className="btn quiet sm" disabled={day === today} onClick={() => setDay(today)}>
            {L('Šiandien', 'Today')}
          </button>
          <button className="btn quiet sm" aria-label={L('Kita savaitė', 'Next week')} onClick={() => setDay(addDays(day, 7))}>
            ›
          </button>
        </div>
      </div>

      <div className="days" role="tablist" aria-label={L('Savaitės dienos', 'Days of the week')}>
        {weekdays().map((w, i) => {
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
      {rows.length === 0 && <div className="empty">{L('Šią dieną nieko nesuplanuota.', 'Nothing planned for this day.')}</div>}
      {rows.map((r) => (
        <div key={r.key}>{r.node}</div>
      ))}

      {adding ? (
        <AddEvent snap={snap} me={me} day={day} onDone={() => setAdding(false)} />
      ) : (
        <button className="btn wide" style={{ marginTop: 12 }} onClick={() => setAdding(true)}>
          {L('Pridėti įvykį', 'Add event')}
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
        await backend.log(
          snap.family.id,
          'info',
          both(
            `${me.name} įrašė į kalendorių: ${title.trim()}, ${date.slice(5).replace('-', '.')} ${time}.`,
            `${me.name} added to the calendar: ${title.trim()}, ${date.slice(8)}/${date.slice(5, 7)} ${time}.`,
          ),
        )
        onDone()
      }}
    >
      <label className="field">
        {L('Kas vyks?', "What's happening?")}
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={L('pvz. Tėvų susirinkimas', 'e.g. Parent-teacher meeting')} autoFocus required />
      </label>
      <div className="row">
        <label className="field">
          {L('Data', 'Date')}
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <label className="field">
          {L('Laikas', 'Time')}
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} required />
        </label>
      </div>
      <label className="field">
        {L('Trukmė', 'Duration')}
        <select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
          <option value={0}>{L('Nenurodyta', 'Not set')}</option>
          <option value={30}>30 min</option>
          <option value={60}>{L('1 val.', '1 h')}</option>
          <option value={120}>{L('2 val.', '2 h')}</option>
          <option value={180}>{L('3 val.', '3 h')}</option>
        </select>
      </label>
      <fieldset className="field who-pick">
        <legend>{L('Kam? (nieko nepažymėjus – visai šeimai)', 'For whom? (none selected = whole family)')}</legend>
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
          {L('Atšaukti', 'Cancel')}
        </button>
        <button className="btn">{L('Pridėti', 'Add')}</button>
      </div>
    </form>
  )
}
