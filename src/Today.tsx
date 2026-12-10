import { L, locale, shown } from './lib/i18n'
import type { Snapshot } from './lib/backend'
import { isDone } from './lib/chores'
import { hhmm, relative } from './lib/format'
import type { Member } from './lib/types'
import { Notes } from './Notes'

export type Tab = 'today' | 'calendar' | 'list' | 'chores' | 'map' | 'pickups' | 'family'

interface Props {
  snap: Snapshot
  me: Member
  now: number
  go: (t: Tab) => void
}

export function Today({ snap, me, now, go }: Props) {
  const name = (id: string | null) => snap.members.find((m) => m.id === id)?.name ?? ''
  const upcoming = snap.pickups
    .filter((p) => p.status !== 'done' && Date.parse(p.pickup_at) > now - 3600_000)
    .filter((p) => me.role === 'parent' || p.child_id === me.id)
    .sort((a, b) => a.pickup_at.localeCompare(b.pickup_at))
  const next = upcoming.find((p) => p.status === 'nobody' || p.status === 'asking' || p.status === 'open') ?? upcoming[0]
  const myChores = snap.chores.filter((c) => c.assignee === me.id && !isDone(c, now))
  const list = snap.items.filter((i) => !i.done)
  const startToday = new Date(now).setHours(0, 0, 0, 0)
  const todayEvents = snap.events
    .filter((e) => Date.parse(e.starts_at) >= startToday && Date.parse(e.starts_at) < startToday + 86_400_000)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  const date = new Date(now).toLocaleDateString(locale(), { weekday: 'long', month: 'long', day: 'numeric' })

  const pickupText = (() => {
    if (!next) return L('Paėmimų šiandien nėra.', 'No pickups today.')
    const child = name(next.child_id)
    switch (next.status) {
      case 'nobody':
        return L(`${child} ${hhmm(next.pickup_at)}: niekas nepaims!`, `${child} ${hhmm(next.pickup_at)}: nobody will pick up!`)
      case 'asking':
        return L(`${child} ${hhmm(next.pickup_at)}: klausiame, kas paims.`, `${child} ${hhmm(next.pickup_at)}: asking who can pick up.`)
      case 'open':
        return L(`${child} ${hhmm(next.pickup_at)}: dar niekas neprisiėmė.`, `${child} ${hhmm(next.pickup_at)}: nobody has taken it yet.`)
      default:
        return L(`${child} ${hhmm(next.pickup_at)}: paims ${name(next.claimed_by)}.`, `${child} ${hhmm(next.pickup_at)}: ${name(next.claimed_by)} picks up.`)
    }
  })()

  return (
    <>
      <h2 className="screen">{L('Labas', 'Hi')}, {me.name}</h2>
      <p className="muted" style={{ marginTop: -10 }}>{date.charAt(0).toUpperCase() + date.slice(1)}</p>

      <button className={'tile ' + (next?.status ?? '')} onClick={() => go('pickups')}>
        <span className="tile-label">{L('Kas paims', 'Who picks up')}</span>
        <b>{pickupText}</b>
        {next && <span className="muted small">{relative(Date.parse(next.pickup_at), now)} · {next.place_name}</span>}
      </button>

      <button className="tile" onClick={() => go('calendar')}>
        <span className="tile-label">{L('Šiandien kalendoriuje', 'Today in the calendar')}</span>
        {todayEvents.length ? (
          todayEvents.slice(0, 3).map((e) => (
            <span key={e.id}>
              <b className="t">{hhmm(e.starts_at)}</b> {e.title}
            </span>
          ))
        ) : (
          <span className="muted">{L('Nieko nesuplanuota.', 'Nothing planned.')}</span>
        )}
      </button>

      <div className="tiles">
        <button className="tile" onClick={() => go('chores')}>
          <span className="tile-label">{L('Mano darbai', 'My chores')}</span>
          <b className="big">{myChores.length}</b>
          <span className="muted small">{myChores.slice(0, 2).map((c) => c.title).join(', ') || L('Viskas atlikta', 'All done')}</span>
        </button>
        <button className="tile" onClick={() => go('list')}>
          <span className="tile-label">{L('Pirkiniai', 'Shopping')}</span>
          <b className="big">{list.length}</b>
          <span className="muted small">{list.slice(0, 3).map((i) => i.name.toLowerCase()).join(', ') || L('Nieko netrūksta', 'Nothing needed')}</span>
        </button>
      </div>

      <Notes snap={snap} me={me} />

      <h3 className="group">{L('Kas vyko', 'What happened')}</h3>
      <ul className="feed">
        {snap.activity
          .slice(-8)
          .reverse()
          .map((a) => (
            <li key={a.id}>
              <time>{hhmm(a.created_at)}</time>
              <span>{shown(a.text)}</span>
            </li>
          ))}
      </ul>
    </>
  )
}
