import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { backend } from './lib/config'
import { applyStep, isAskedNow, needsReminder, nextStep, rankParents } from './lib/escalation'
import { isDone, isPending } from './lib/chores'
import { accusative, genitive, hhmm, km } from './lib/format'
import { useFamily, useNow } from './lib/useFamily'
import { Family } from './Family'
import { AskSheet, Pickups } from './Pickups'
import { Shopping } from './Shopping'
import { Avatar, icons } from './ui'
import { Welcome, WhoAmI } from './Welcome'
import { SignIn } from './SignIn'
import { Chores } from './Chores'
import { Today, type Tab } from './Today'
import { Calendar } from './Calendar'
import { useLiveLocation } from './lib/useLiveLocation'
import { both, L, shown, useLang } from './lib/i18n'
import { refreshPush } from './lib/push'

// The map library is large, so it loads only when someone opens the map.
const MapView = lazy(() => import('./MapView'))
const meKey = (fid: string) => 'homeloop-me-' + fid

export default function App() {
  const language = useLang() // re-render everything when the language changes
  const [familyId, setFamilyId] = useState<string | null | undefined>(undefined)
  // Everyone signs in first (Google or email); test mode has no accounts.
  const [signedIn, setSignedIn] = useState<boolean | undefined>(undefined)
  const [meId, setMeId] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('today')
  const [toast, setToast] = useState<string | null>(null)
  const { snap, error } = useFamily(familyId ?? null)
  // The time-travel clock exists only in the local test mode; real families always use real time.
  const clockOffset = backend.kind === 'local' ? (snap?.family.clock_offset_min ?? 0) : 0
  const now = useNow(clockOffset)
  const params = new URLSearchParams(location.search)

  useEffect(() => {
    // Came back from Google, but that Google account already has its own Homeloop: sign in to it instead.
    if ((location.hash + location.search).includes('identity_already_exists')) {
      history.replaceState(null, '', location.pathname)
      backend.signInWithGoogle({ existing: true, quiet: true })
      return
    }
    backend
      .signedIn()
      .then(setSignedIn)
      .catch(() => setSignedIn(false))
    backend
      .currentFamilyId()
      .then((fid) => setFamilyId(params.get('kodas') && !fid ? null : fid))
      .catch(() => setFamilyId(null))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!familyId) return
    // sessionStorage lets two tabs on one computer be two different people when testing.
    setMeId(sessionStorage.getItem(meKey(familyId)) ?? localStorage.getItem(meKey(familyId)))
  }, [familyId])

  // A phone that signed in before (or with Google on a new phone) is already linked to a family member.
  useEffect(() => {
    // Not right after "I'm not X": the phone was just unlinked and the data may not have caught up yet.
    if (!snap || meId || sessionStorage.getItem('homeloop-picking')) return
    backend.deviceUserId().then((uid) => {
      const mine = snap.members.find((m) => m.user_id === uid)
      if (mine && familyId) {
        localStorage.setItem(meKey(familyId), mine.id)
        setMeId(mine.id)
      }
    }).catch(() => {})
  }, [snap, meId, familyId])

  const me = snap?.members.find((m) => m.id === meId) ?? null
  const locState = useLiveLocation(me?.id ?? null)

  // A new section opens at its top, not wherever the last one was scrolled to.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [tab])

  // Keep the server's notification record for this phone current: who uses it and in which language.
  useEffect(() => {
    if (familyId && me?.id) refreshPush(familyId, me.id).catch(() => {})
  }, [familyId, me?.id, language])

  // ---- The engine: every open phone checks the pickups; the version check lets only one of them act. ----
  const running = useRef(false)
  useEffect(() => {
    if (!snap || running.current) return
    const work = snap.pickups
      .map((p) => ({ p, step: nextStep(p, snap.members, now) }))
      .filter((w) => w.step.type !== 'none')
    if (!work.length) return
    running.current = true
    ;(async () => {
      for (const { p, step } of work) {
        const patch = applyStep(p, step, new Date(now).toISOString())
        if (step.type === 'none' || !patch || !(await backend.updatePickup(p.id, p.version, patch))) continue
        const child = snap.members.find((m) => m.id === p.child_id)?.name ?? '?'
        const name = (id: string | null) => snap.members.find((m) => m.id === id)?.name ?? '?'
        if (step.type !== 'askAll' && step.skipped)
          await backend.log(snap.family.id, 'ask', both(`${name(step.skipped)} neatsakė per 10 min.`, `${name(step.skipped)} didn't answer within 10 min.`))
        if (step.type === 'askAll') {
          await backend.log(
            snap.family.id,
            'ask',
            both(
              `Niekas neprisiėmė ${genitive(child)} ${hhmm(p.pickup_at)} (${p.place_name}). Klausiame visų suaugusiųjų.`,
              `Nobody has taken ${child}'s pickup at ${hhmm(p.pickup_at)} (${p.place_name}). Asking all adults.`,
            ),
          )
        } else if (step.type === 'ask') {
          const r = rankParents(snap.members, p).find((x) => x.member.id === step.memberId)
          const dist = r?.km != null ? ` (${km(r.km)})` : ''
          await backend.log(
            snap.family.id,
            'ask',
            both(
              `Niekas neprisiėmė ${genitive(child)} ${hhmm(p.pickup_at)}. Klausiame ${genitive(name(step.memberId))}${dist}.`,
              `Nobody has taken ${child}'s pickup at ${hhmm(p.pickup_at)}. Asking ${name(step.memberId)}${dist}.`,
            ),
          )
        } else {
          await backend.log(snap.family.id, 'alert', both(`Niekas nepaims ${genitive(child)} ${hhmm(p.pickup_at)}!`, `Nobody will pick up ${child} at ${hhmm(p.pickup_at)}!`))
        }
      }
    })().finally(() => (running.current = false))
  }, [snap, now])

  // ---- Tell this person when something happens that someone else did ----
  const seen = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!snap) return
    if (!seen.current) {
      seen.current = new Set(snap.activity.map((a) => a.id))
      return
    }
    const fresh = snap.activity.filter((a) => !seen.current!.has(a.id))
    fresh.forEach((a) => seen.current!.add(a.id))
    const last = fresh.at(-1)
    if (!last || !me) return
    const text = shown(last.text)
    if (text.startsWith(me.name + ' ')) return // my own action
    setToast(text)
    window.setTimeout(() => setToast(null), 4500)
  }, [snap, me])

  // ---- System notification an hour before a pickup I agreed to ----
  const reminderFor = snap?.pickups.find((p) => meId && needsReminder(p, meId, now))
  useEffect(() => {
    if (!reminderFor || !snap) return
    const who = snap.members.find((m) => m.id === reminderFor.child_id)?.name ?? ''
    navigator.vibrate?.([200, 100, 200])
    if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
      new Notification('Homeloop', { body: L(
          `Po valandos paimti ${accusative(who)}: ${reminderFor.place_name}, ${hhmm(reminderFor.pickup_at)}.`,
          `In an hour: pick up ${who} at ${reminderFor.place_name}, ${hhmm(reminderFor.pickup_at)}.`,
        ), })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reminderFor?.id])

  // ---- System notification + vibration when Homeloop asks me ----
  const askedFor = snap?.pickups.find((p) => meId && isAskedNow(p, snap.members, meId))
  useEffect(() => {
    if (!askedFor || !snap) return
    const child = snap.members.find((m) => m.id === askedFor.child_id)?.name ?? ''
    navigator.vibrate?.([200, 100, 200])
    if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
      new Notification('Homeloop', { body: L(`Ar gali paimti ${accusative(child)} ${hhmm(askedFor.pickup_at)}?`, `Can you pick up ${child} at ${hhmm(askedFor.pickup_at)}?`) })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askedFor?.id, askedFor?.asked_member])

  if (familyId === undefined || signedIn === undefined) return <div className="empty">{L('Kraunama…', 'Loading…')}</div>
  if (!signedIn) return <SignIn />

  if (!familyId) {
    return (
      <Welcome
        initialCode={params.get('kodas') ?? ''}
        onReady={(fid, memberId) => {
          history.replaceState(null, '', location.pathname + (params.has('local') ? '?local' : ''))
          if (memberId) {
            sessionStorage.setItem(meKey(fid), memberId)
            localStorage.setItem(meKey(fid), memberId)
            setMeId(memberId)
          }
          setFamilyId(fid)
        }}
      />
    )
  }

  if (error && !snap) return <div className="empty error">{error}</div>
  if (!snap) return <div className="empty">{L('Kraunama…', 'Loading…')}</div>

  if (!me) {
    return (
      <WhoAmI
        familyId={familyId}
        familyName={snap.family.name}
        onLeave={async () => {
          await backend.leaveFamily()
          setFamilyId(null)
        }}
        members={snap.members}
        onPick={(id) => {
          sessionStorage.setItem(meKey(familyId), id)
          sessionStorage.removeItem('homeloop-picking')
          localStorage.setItem(meKey(familyId), id)
          setMeId(id)
          setTab('today')
        }}
      />
    )
  }

  const alerts = snap.pickups.filter((p) => p.status === 'nobody' || isAskedNow(p, snap.members, me.id)).length
  const listCount = snap.items.filter((i) => !i.done).length
  const choreCount =
    snap.chores.filter((c) => c.assignee === me.id && !isDone(c, now) && !isPending(c, now)).length +
    (me.role === 'parent' ? snap.chores.filter((c) => isPending(c, now)).length : 0)

  return (
    <div className="app">
      <header className="top">
        <h1 className="wordmark">
          <svg className="mark" viewBox="0 0 32 32" aria-hidden="true">
            <path d="M6 15 16 7l10 8v9.5a2.5 2.5 0 0 1-2.5 2.5h-15A2.5 2.5 0 0 1 6 24.5z" fill="none" stroke="#ffb020" strokeWidth="3" strokeLinejoin="round" />
            <circle cx="13" cy="20" r="2.4" fill="#34c3a9" />
            <circle cx="19.5" cy="20" r="2.4" fill="#ff7a59" />
          </svg>
          <span className="wm">
            Home<span>loop</span>
          </span>
        </h1>
        <button className="me" onClick={() => setTab('family')} aria-label={L(`Tu esi ${me.name}. Atidaryti šeimą`, `You are ${me.name}. Open family`)}>
          <Avatar m={me} />
          {me.name}
        </button>
      </header>
      {clockOffset !== 0 && (
        <div className="demo-clock">{L('Laikas (testas):', 'Time (test):')} {hhmm(now)}</div>
      )}

      <main>
        {tab === 'today' && <Today snap={snap} me={me} now={now} go={setTab} />}
        {tab === 'pickups' && <Pickups snap={snap} me={me} now={now} />}
        {tab === 'chores' && <Chores snap={snap} me={me} now={now} />}
        {tab === 'calendar' && <Calendar snap={snap} me={me} now={now} go={setTab} />}
        {tab === 'map' && (
          <Suspense fallback={<div className="empty">{L('Kraunamas žemėlapis…', 'Loading the map…')}</div>}>
            <MapView snap={snap} me={me} locState={locState} />
          </Suspense>
        )}
        {tab === 'list' && <Shopping snap={snap} me={me} />}
        {tab === 'family' && (
          <Family
            snap={snap}
            me={me}
            now={now}
            onSwitchMe={async () => {
              // Unlink this phone from that person, or it would pick them again straight away.
              sessionStorage.setItem('homeloop-picking', '1')
              await backend.updateMember(me.id, { user_id: null })
              sessionStorage.removeItem(meKey(familyId))
              localStorage.removeItem(meKey(familyId))
              setMeId(null)
            }}
            onLeave={async () => {
              await backend.leaveFamily()
              setFamilyId(null)
            }}
          />
        )}
      </main>

      <nav className="tabs" aria-label={L('Skiltys', 'Sections')}>
        {(
          [
            ['today', L('Šiandien', 'Today'), icons.today, alerts],
            ['calendar', L('Kalendorius', 'Calendar'), icons.calendar, 0],
            ['list', L('Pirkiniai', 'Shopping'), icons.list, listCount],
            ['chores', L('Darbai', 'Chores'), icons.chores, choreCount],
            ['map', L('Kur visi', 'Map'), icons.map, 0],
          ] as const
        ).map(([id, label, icon, n]) => (
          <button key={id} aria-current={tab === id || (id === 'today' && tab === 'pickups') ? 'page' : undefined} onClick={() => setTab(id)}>
            {icon}
            {label}
            {n > 0 && (
              <span className="badge" style={id === 'today' ? undefined : { background: 'var(--surface-3)' }}>
                {n}
              </span>
            )}
          </button>
        ))}
      </nav>

      <AskSheet snap={snap} me={me} now={now} />
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  )
}
