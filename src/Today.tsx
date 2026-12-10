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
  const date = new Date(now).toLocaleDateString('lt-LT', { weekday: 'long', month: 'long', day: 'numeric' })

  const pickupText = (() => {
    if (!next) return 'Paėmimų šiandien nėra.'
    const child = name(next.child_id)
    switch (next.status) {
      case 'nobody':
        return `${child} ${hhmm(next.pickup_at)}: niekas nepaims!`
      case 'asking':
        return `${child} ${hhmm(next.pickup_at)}: klausiame, kas paims.`
      case 'open':
        return `${child} ${hhmm(next.pickup_at)}: dar niekas neprisiėmė.`
      default:
        return `${child} ${hhmm(next.pickup_at)}: paims ${name(next.claimed_by)}.`
    }
  })()

  return (
    <>
      <h2 className="screen">Labas, {me.name}</h2>
      <p className="muted" style={{ marginTop: -10 }}>{date.charAt(0).toUpperCase() + date.slice(1)}</p>

      {snap.members.filter((m) => m.user_id || m.id === me.id).length < 2 && (
        <div className="tile invite">
          <span className="tile-label">Pakviesk šeimą</span>
          <span>Nusiųsk šį kodą šeimos nariams. Jie atsidarys Homeloop, spaus „Turiu šeimos kodą“ ir įves jį.</span>
          <div className="code" aria-label="Šeimos kodas">{snap.family.code}</div>
          <button className="btn" onClick={() => go('family')}>
            Siųsti kvietimą
          </button>
        </div>
      )}

      <button className={'tile ' + (next?.status ?? '')} onClick={() => go('pickups')}>
        <span className="tile-label">Kas paims</span>
        <b>{pickupText}</b>
        {next && <span className="muted small">{relative(Date.parse(next.pickup_at), now)} · {next.place_name}</span>}
      </button>

      <button className="tile" onClick={() => go('calendar')}>
        <span className="tile-label">Šiandien kalendoriuje</span>
        {todayEvents.length ? (
          todayEvents.slice(0, 3).map((e) => (
            <span key={e.id}>
              <b className="t">{hhmm(e.starts_at)}</b> {e.title}
            </span>
          ))
        ) : (
          <span className="muted">Nieko nesuplanuota.</span>
        )}
      </button>

      <div className="tiles">
        <button className="tile" onClick={() => go('chores')}>
          <span className="tile-label">Mano darbai</span>
          <b className="big">{myChores.length}</b>
          <span className="muted small">{myChores.slice(0, 2).map((c) => c.title).join(', ') || 'Viskas atlikta'}</span>
        </button>
        <button className="tile" onClick={() => go('list')}>
          <span className="tile-label">Pirkiniai</span>
          <b className="big">{list.length}</b>
          <span className="muted small">{list.slice(0, 3).map((i) => i.name.toLowerCase()).join(', ') || 'Nieko netrūksta'}</span>
        </button>
      </div>

      <Notes snap={snap} me={me} />

      <h3 className="group">Kas vyko</h3>
      <ul className="feed">
        {snap.activity
          .slice(-8)
          .reverse()
          .map((a) => (
            <li key={a.id}>
              <time>{hhmm(a.created_at)}</time>
              <span>{a.text}</span>
            </li>
          ))}
      </ul>
    </>
  )
}
