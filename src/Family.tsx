import { useEffect, useState } from 'react'
import type { Snapshot } from './lib/backend'
import { backend } from './lib/config'
import { takeGoogleError } from './lib/oauth'
import type { Member, Role } from './lib/types'
import { hhmm } from './lib/format'
import { Avatar, LangPick } from './ui'
import { GoogleMark } from './Welcome'
import { L } from './lib/i18n'
import { EmailSignIn } from './EmailSignIn'

const COLORS = ['#e4572e', '#2f5fd0', '#7a4fb8', '#d63c78', '#12907c', '#d98a00', '#3d7a2a', '#a1503a']

interface Props {
  snap: Snapshot
  me: Member
  now: number
  onSwitchMe: () => void
  onLeave: () => void
}

export function Family({ snap, me, now, onSwitchMe, onLeave }: Props) {
  const [msg, setMsg] = useState<string | null>(null)
  const adults = snap.members.filter((m) => m.role === 'parent')
  const kids = snap.members.filter((m) => m.role === 'child')
  const link = `${location.origin}${location.pathname}?kodas=${snap.family.code}`
  const offset = snap.family.clock_offset_min

  async function share() {
    const text = L(
      `Prisijunk prie mūsų šeimos Homeloop programėlėje. Kodas: ${snap.family.code}`,
      `Join our family in the Homeloop app. Code: ${snap.family.code}`,
    )
    try {
      if (navigator.share) await navigator.share({ title: 'Homeloop', text, url: link })
      else {
        await navigator.clipboard.writeText(`${text}\n${link}`)
        setMsg(L('Nuoroda nukopijuota.', 'Link copied.'))
      }
    } catch {
      /* user closed the share sheet */
    }
  }

  async function notifications() {
    if (!('Notification' in window)) return setMsg(L('Ši naršyklė pranešimų nepalaiko.', "This browser doesn't support notifications."))
    const r = await Notification.requestPermission()
    setMsg(r === 'granted' ? L('Pranešimai įjungti.', 'Notifications are on.') : L('Pranešimai neįjungti.', 'Notifications are off.'))
  }

  return (
    <>
      <h2 className="screen">{L('Šeima', 'Family')}</h2>

      <div className="panel">
        <b>{L('Pakvieskite šeimą', 'Invite your family')}</b>
        <div className="code" aria-label={L('Šeimos kodas', 'Family code')}>
          {snap.family.code}
        </div>
        <button className="btn wide" onClick={share}>
          {L('Siųsti kvietimą', 'Send invite')}
        </button>
      </div>

      <h3 className="group">{L('Suaugę', 'Adults')}</h3>
      {adults.map((m) => (
        <div className="member" key={m.id}>
          <Avatar m={m} />
          <span className="name">
            <b>{m.name}</b>
            {m.id === me.id && <span className="muted"> {L('(tu)', '(you)')}</span>}
            <br />
            <span className="muted small">
              {L('gali paimti vaikus', 'can pick up the kids')} · {m.points} {L('tšk.', 'pts')}
            </span>
          </span>
        </div>
      ))}

      <h3 className="group">{L('Vaikai', 'Children')}</h3>
      {kids.map((m) => (
        <div className="member" key={m.id}>
          <Avatar m={m} />
          <span className="name">
            <b>{m.name}</b>
            {m.id === me.id && <span className="muted"> {L('(tu)', '(you)')}</span>}
            <br />
            <span className="muted small">
              {m.points} {L('tšk.', 'pts')}
            </span>
          </span>
        </div>
      ))}
      <p className="muted small">
        {L(
          'Kiekvieno šeimos nario vieta rodoma skiltyje „Kur visi“, kol jo telefone atidarytas Homeloop. Ją mato tik ši šeima.',
          'Each member’s location shows under “Map” while Homeloop is open on their phone. Only this family can see it.',
        )}
      </p>
      <AddMember familyId={snap.family.id} used={snap.members.length} />

      {backend.kind === 'local' && (
        <>
          <h3 className="group">Laiko prasukimas (tik testams)</h3>
          <div className="panel">
            <p style={{ marginTop: 0 }} className="small">
              Prasukite laiką visiems šeimos telefonams, kad nereikėtų laukti valandos. Dabar: <b>{hhmm(now)}</b>
              {offset !== 0 && ` (+${offset} min.)`}
            </p>
            <div className="row">
              <button className="btn quiet sm" onClick={() => backend.setClockOffset(snap.family.id, offset + 10)}>
                +10 min.
              </button>
              <button className="btn quiet sm" onClick={() => backend.setClockOffset(snap.family.id, offset + 30)}>
                +30 min.
              </button>
              <button className="btn quiet sm" disabled={offset === 0} onClick={() => backend.setClockOffset(snap.family.id, 0)}>
                Tikras laikas
              </button>
            </div>
          </div>
        </>
      )}

      <h3 className="group">{L('Kalba', 'Language')}</h3>
      <LangPick />

      <h3 className="group">{L('Paskyra', 'Account')}</h3>
      <Account />

      <h3 className="group">{L('Šis telefonas', 'This phone')}</h3>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button className="btn quiet" onClick={notifications}>
          {L('Įjungti pranešimus', 'Turn on notifications')}
        </button>
        <button className="btn quiet" onClick={onSwitchMe}>
          {L(`Aš ne ${me.name}`, `I'm not ${me.name}`)}
        </button>
      </div>
      <button className="btn danger wide" style={{ marginTop: 8 }} onClick={onLeave}>
        {L('Atsijungti nuo šeimos', 'Leave this family')}
      </button>
      {msg && (
        <p className="muted" role="status">
          {msg}
        </p>
      )}
    </>
  )
}

function AddMember({ familyId, used }: { familyId: string; used: number }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [role, setRole] = useState<Role>('child')
  if (!open)
    return (
      <button className="btn quiet wide" onClick={() => setOpen(true)}>
        {L('Pridėti šeimos narį', 'Add a family member')}
      </button>
    )
  return (
    <form
      className="panel"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!name.trim()) return
        await backend.addMembers(familyId, [{ name: name.trim(), role, color: COLORS[used % COLORS.length] }])
        setName('')
        setOpen(false)
      }}
    >
      <label className="field">
        {L('Vardas', 'Name')}
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus required />
      </label>
      <label className="field">
        {L('Kas tai?', 'Who is it?')}
        <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
          <option value="child">{L('Vaikas', 'Child')}</option>
          <option value="parent">{L('Suaugęs (gali paimti)', 'Adult (can pick up)')}</option>
        </select>
      </label>
      <div className="row">
        <button type="button" className="btn quiet" onClick={() => setOpen(false)}>
          {L('Atšaukti', 'Cancel')}
        </button>
        <button className="btn">{L('Pridėti', 'Add')}</button>
      </div>
    </form>
  )
}

function Account() {
  const [acc, setAcc] = useState<{ email: string | null; anonymous: boolean } | null>(null)
  const [error, setError] = useState<string | null>(() => takeGoogleError())
  useEffect(() => {
    backend
      .account()
      .then(setAcc)
      .catch(() => setAcc(null))
  }, [])
  if (backend.kind === 'local') return <p className="muted small">{L('Bandomajame režime paskyrų nėra.', 'There are no accounts in test mode.')}</p>
  if (!acc) return null
  if (!acc.anonymous && acc.email) {
    return (
      <div className="panel account">
        <p style={{ margin: 0 }}>
          {L('Prisijungta kaip', 'Signed in as')} <b>{acc.email}</b>
        </p>
        <p className="muted small">
          {L(
            'Pametus ar pakeitus telefoną, tiesiog prisijunk ta pačia paskyra, ir šeima bus vietoje.',
            'If you lose or change your phone, just sign in with the same account and your family will be there.',
          )}
        </p>
        <button
          className="btn quiet wide"
          onClick={async () => {
            await backend.signOut()
            location.reload()
          }}
        >
          {L('Atsijungti', 'Sign out')}
        </button>
      </div>
    )
  }
  return (
    <div className="panel account">
      <p style={{ marginTop: 0 }}>
        {L(
          'Dabar šeima išsaugota tik šiame telefone. Prisijunk, kad pametus ar pakeitus telefoną šeimos neprarastum.',
          "Right now your family is saved only on this phone. Sign in so you don't lose it if you lose or change your phone.",
        )}
      </p>
      <button
        className="btn google wide"
        onClick={() => backend.signInWithGoogle().catch((e) => setError(e instanceof Error ? e.message : String(e)))}
      >
        <GoogleMark /> {L('Prisijungti su Google', 'Sign in with Google')}
      </button>
      <EmailSignIn keepThisPhone />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
