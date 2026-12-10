import { useEffect, useState } from 'react'
import { takeGoogleError } from './lib/oauth'
import { backend } from './lib/config'
import { seedSampleFamily } from './lib/seed'
import type { Member, Role } from './lib/types'
import { Avatar, LangPick } from './ui'
import { EmailSignIn } from './EmailSignIn'
import { both, L } from './lib/i18n'

export const COLORS = ['#e4572e', '#2f5fd0', '#7a4fb8', '#d63c78', '#12907c', '#d98a00', '#3d7a2a', '#a1503a']

type Mode = 'home' | 'create' | 'join'

interface WelcomeProps {
  /** Family id and, when this device already became a member, that member's id. */
  onReady: (familyId: string, memberId?: string) => void
  initialCode: string
}

export function Welcome({ onReady, initialCode }: WelcomeProps) {
  const [mode, setMode] = useState<Mode>(initialCode ? 'join' : 'home')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [familyName, setFamilyName] = useState('')
  const [myName, setMyName] = useState('')
  const [role, setRole] = useState<Role>('parent')
  const [code, setCode] = useState(initialCode)
  // Signed in (Google or email), but that account isn't in any family yet.
  const [accountEmail, setAccountEmail] = useState<string | null>(null)

  useEffect(() => {
    const e = takeGoogleError()
    if (e) setError(e)
    if (backend.kind !== 'supabase') return
    backend
      .account()
      .then((a) => setAccountEmail(!a.anonymous && a.email ? a.email : null))
      .catch(() => {})
  }, [])

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  if (mode === 'create') {
    return (
      <form
        className="welcome"
        onSubmit={(e) => {
          e.preventDefault()
          run(async () => {
            const f = await backend.createFamily(familyName.trim() || L('Mūsų šeima', 'Our family'))
            const uid = await backend.deviceUserId()
            const [me] = await backend.addMembers(f.id, [{ name: myName.trim(), role, color: COLORS[0], user_id: uid }])
            await backend.log(f.id, 'info', both(`${me.name} sukūrė šeimą. Pakvieskite kitus su kodu ${f.code}.`, `${me.name} created the family. Invite the others with code ${f.code}.`))
            onReady(f.id, me.id)
          })
        }}
      >
        <LangPick />
        <button type="button" className="back" onClick={() => setMode('home')}>
          ‹ {L('Atgal', 'Back')}
        </button>
        <h2 className="screen">{L('Nauja šeima', 'New family')}</h2>
        <label className="field">
          {L('Šeimos pavadinimas', 'Family name')}
          <input value={familyName} onChange={(e) => setFamilyName(e.target.value)} placeholder={L('pvz. Sinkevičių šeima', 'e.g. The Smiths')} maxLength={40} />
        </label>
        <label className="field">
          {L('Tavo vardas', 'Your name')}
          <input value={myName} onChange={(e) => setMyName(e.target.value)} placeholder={L('pvz. Tėtis arba Rustė', 'e.g. Dad or Anna')} required maxLength={24} autoComplete="given-name" />
        </label>
        <RolePick role={role} setRole={setRole} />
        <button className="btn wide" disabled={busy || !myName.trim()}>
          {L('Sukurti šeimą', 'Create family')}
        </button>
        <p className="muted small">{L('Tada gausi šeimos kodą, kurį galėsi nusiųsti kitiems.', "You'll get a family code to send to the others.")}</p>
        {error && <p className="error" role="alert">{error}</p>}
      </form>
    )
  }

  if (mode === 'join') {
    return (
      <form
        className="welcome"
        onSubmit={(e) => {
          e.preventDefault()
          run(async () => onReady((await backend.joinFamily(code)).id))
        }}
      >
        <LangPick />
        <button type="button" className="back" onClick={() => setMode('home')}>
          ‹ {L('Atgal', 'Back')}
        </button>
        <h2 className="screen">{L('Prisijungti prie šeimos', 'Join a family')}</h2>
        <label className="field">
          {L('Šeimos kodas', 'Family code')}
          <input
            className="code-input"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="7F3A9C"
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={6}
            autoFocus
          />
        </label>
        <p className="muted small" style={{ marginTop: -4 }}>
          {L('Kodą rasi šeimos nario Homeloop programėlėje, skiltyje „Šeima“.', "Find the code in a family member's Homeloop app, under “Family”.")}
        </p>
        <button className="btn wide" disabled={busy || code.trim().length < 6}>
          {L('Toliau', 'Continue')}
        </button>
        {error && <p className="error" role="alert">{error}</p>}
      </form>
    )
  }

  return (
    <div className="welcome">
      <LangPick />
      <h1>
        Home<span>loop</span>
      </h1>
      <p className="lead">
        {L(
          'Visa šeima vienoje programėlėje: kalendorius, pirkiniai, darbai ir kas paims vaikus.',
          'The whole family in one app: calendar, shopping, chores and who picks up the kids.',
        )}
      </p>
      {accountEmail && (
        <div className="panel google-note" role="status">
          <p style={{ margin: 0 }}>
            {L('Prisijungei kaip', 'You signed in as')} <b>{accountEmail}</b>
            {L(', bet ši paskyra dar neturi šeimos.', ", but this account doesn't have a family yet.")}
          </p>
          <p className="muted small" style={{ margin: '6px 0 10px' }}>
            {L(
              'Sukurk naują šeimą arba įvesk šeimos kodą: kitą kartą su šia paskyra iškart pateksi į savo šeimą.',
              "Create a new family or enter a family code. Next time this account takes you straight to your family.",
            )}
          </p>
          <button
            className="link-btn"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await backend.signOut()
                setAccountEmail(null)
              })
            }
          >
            {L('Prisijungti kita paskyra', 'Use another account')}
          </button>
        </div>
      )}
      <svg className="welcome-art" viewBox="0 0 320 90" role="img" aria-label={L('Visa šeima viename rate', 'The whole family in one loop')}>
        <line x1="40" y1="45" x2="280" y2="45" stroke="#dde2ea" strokeWidth="4" strokeDasharray="2 10" strokeLinecap="round" />
        <circle cx="40" cy="45" r="26" fill="#ffb020" />
        <text x="40" y="52" textAnchor="middle" fontWeight="800" fontSize="20" fill="#14213d">?</text>
        <circle cx="140" cy="45" r="20" fill="#2f5fd0" />
        <circle cx="210" cy="45" r="20" fill="#7a4fb8" />
        <circle cx="280" cy="45" r="20" fill="#138a7e" />
        <path d="m271 45 6 6 11-12" stroke="#fff" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <p style={{ margin: '0 0 8px' }}>
        {L(
          'Homeloop ne tik saugo sąrašus, bet ir pats organizuoja: jei vaiko paėmimo niekas neprisiėmė, paklausia arčiausiai esančio suaugusiojo, o neprisiimtus darbus teisingai paskirsto.',
          "Homeloop doesn't just keep lists, it organizes: if nobody has taken a child's pickup, it asks the nearest adult, and it shares out unclaimed chores fairly.",
        )}
      </p>
      <button className="btn wide" onClick={() => setMode('create')}>
        {L('Sukurti šeimą', 'Create a family')}
      </button>
      {backend.kind === 'supabase' && !accountEmail && (
        <button
          className="btn google wide"
          disabled={busy}
          onClick={() => run(() => backend.signInWithGoogle({ existing: true }))}
        >
          <GoogleMark /> {L('Jau turiu paskyrą: prisijungti su Google', 'I have an account: sign in with Google')}
      {backend.kind === 'supabase' && !accountEmail && <EmailSignIn />}
        </button>
      )}
      <button className="btn quiet wide" onClick={() => setMode('join')}>
        {L('Turiu šeimos kodą', 'I have a family code')}
      </button>
      <button
        className="link-btn"
        disabled={busy}
        onClick={() =>
          run(async () => {
            const f = await backend.createFamily(L('Pavyzdinė šeima', 'Sample family'))
            await seedSampleFamily(backend, f.id, Date.now())
            onReady(f.id)
          })
        }
      >
        {L('Išbandyti su pavyzdine šeima', 'Try it with a sample family')}
      </button>
      {error && <p className="error" role="alert">{error}</p>}
      {backend.kind === 'local' && <p className="muted small">{L('Bandomasis režimas: duomenys saugomi tik šioje naršyklėje.', 'Test mode: data is kept only in this browser.')}</p>}
    </div>
  )
}

function RolePick({ role, setRole }: { role: Role; setRole: (r: Role) => void }) {
  return (
    <fieldset className="field role-pick">
      <legend>{L('Kas tu šeimoje?', 'Who are you in the family?')}</legend>
      <div className="row">
        <button type="button" className={'choice' + (role === 'parent' ? ' on' : '')} aria-pressed={role === 'parent'} onClick={() => setRole('parent')}>
          <b>{L('Suaugęs', 'Adult')}</b>
          <small>{L('gali paimti vaikus', 'can pick up the kids')}</small>
        </button>
        <button type="button" className={'choice' + (role === 'child' ? ' on' : '')} aria-pressed={role === 'child'} onClick={() => setRole('child')}>
          <b>{L('Vaikas', 'Child')}</b>
          <small>{L('mato, kas jį paims', 'sees who picks them up')}</small>
        </button>
      </div>
    </fieldset>
  )
}

interface WhoProps {
  members: Member[]
  familyId: string
  familyName: string
  onPick: (id: string) => void
  onLeave: () => void
}

/** After joining with a code: pick yourself if someone already added you, or add yourself. */
export function WhoAmI({ members, familyId, familyName, onPick, onLeave }: WhoProps) {
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [role, setRole] = useState<Role>('parent')
  const [adding, setAdding] = useState(false)
  // Only people no other phone has taken yet (in the one-browser test mode, anyone).
  const free = members.filter((m) => !m.user_id || backend.kind === 'local')

  async function claim(m: Member) {
    setBusy(true)
    await backend.updateMember(m.id, { user_id: await backend.deviceUserId() })
    onPick(m.id)
  }

  return (
    <div className="welcome">
      <LangPick />
      <h2 className="screen">{L(`Sveiki atvykę į „${familyName}“`, `Welcome to “${familyName}”`)}</h2>
      {free.length > 0 && !adding && (
        <>
          <p className="muted" style={{ marginTop: -8 }}>
            {L('Jei tave jau pridėjo kitas šeimos narys, pasirink save.', 'If another family member already added you, pick yourself.')}
          </p>
          <div className="pick-grid">
            {free.map((m) => (
              <button key={m.id} onClick={() => claim(m)} disabled={busy}>
                <Avatar m={m} size="lg" />
                {m.name}
                <small>{m.role === 'parent' ? L('suaugęs', 'adult') : L('vaikas', 'child')}</small>
              </button>
            ))}
          </div>
          <button className="btn quiet wide" style={{ marginTop: 14 }} onClick={() => setAdding(true)}>
            {L('Manęs sąraše nėra', "I'm not on the list")}
          </button>
        </>
      )}
      {(free.length === 0 || adding) && (
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (!name.trim()) return
            setBusy(true)
            const uid = await backend.deviceUserId()
            const [me] = await backend.addMembers(familyId, [
              { name: name.trim(), role, color: COLORS[members.length % COLORS.length], user_id: uid },
            ])
            await backend.log(familyId, 'info', both(`${me.name} prisijungė prie šeimos.`, `${me.name} joined the family.`))
            onPick(me.id)
          }}
        >
          <label className="field">
            {L('Tavo vardas', 'Your name')}
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={L('pvz. Mama arba Gabija', 'e.g. Mom or Emma')} required maxLength={24} autoFocus />
          </label>
          <RolePick role={role} setRole={setRole} />
          <button className="btn wide" disabled={busy || !name.trim()}>
            {L('Prisijungti', 'Join')}
          </button>
        </form>
      )}
      {members.length === 0 && (
        <button
          className="link-btn"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            await seedSampleFamily(backend, familyId, Date.now())
            setBusy(false)
          }}
        >
          {L('Užpildyti pavyzdine šeima', 'Fill with a sample family')}
        </button>
      )}
      <button className="link-btn" onClick={onLeave}>
        {L('Tai ne mano šeima', 'This is not my family')}
      </button>
    </div>
  )
}

export function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}
