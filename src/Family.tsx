import { useState } from 'react'
import type { Snapshot } from './lib/backend'
import { backend } from './lib/config'
import { PARENT_SPOTS } from './lib/places'
import type { Member, Role } from './lib/types'
import { hhmm } from './lib/format'
import { Avatar } from './ui'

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

  async function setSpot(m: Member, value: string) {
    if (value === 'gps') {
      if (!navigator.geolocation) return setMsg('Šis telefonas neturi vietos nustatymo.')
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          backend.updateMember(m.id, {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            loc_label: 'Tikra vieta',
            loc_at: new Date().toISOString(),
          }),
        () => setMsg('Vietos negauta. Leiskite naršyklei naudoti vietą arba pasirinkite iš sąrašo.'),
        { enableHighAccuracy: false, timeout: 10_000 },
      )
      return
    }
    if (value === 'none') {
      return backend.updateMember(m.id, { lat: null, lng: null, loc_label: null, loc_at: null })
    }
    const s = PARENT_SPOTS[Number(value)]
    await backend.updateMember(m.id, { lat: s.lat, lng: s.lng, loc_label: s.name, loc_at: new Date().toISOString() })
  }

  async function share() {
    const text = `Prisijunk prie mūsų šeimos Homeloop programėlėje. Kodas: ${snap.family.code}`
    try {
      if (navigator.share) await navigator.share({ title: 'Homeloop', text, url: link })
      else {
        await navigator.clipboard.writeText(`${text}\n${link}`)
        setMsg('Nuoroda nukopijuota.')
      }
    } catch {
      /* user closed the share sheet */
    }
  }

  async function notifications() {
    if (!('Notification' in window)) return setMsg('Ši naršyklė pranešimų nepalaiko.')
    const r = await Notification.requestPermission()
    setMsg(r === 'granted' ? 'Pranešimai įjungti.' : 'Pranešimai neįjungti.')
  }

  return (
    <>
      <h2 className="screen">Šeima</h2>

      <div className="panel">
        <b>Pakvieskite šeimą</b>
        <div className="code" aria-label="Šeimos kodas">{snap.family.code}</div>
        <button className="btn wide" onClick={share}>
          Siųsti kvietimą
        </button>
      </div>

      <h3 className="group">Suaugę: kur esate dabar</h3>
      {adults.map((m) => {
        const spot = PARENT_SPOTS.findIndex((s) => s.lat === m.lat && s.lng === m.lng)
        const value = m.lat == null ? 'none' : spot >= 0 ? String(spot) : 'gps'
        return (
          <div className="member" key={m.id}>
            <Avatar m={m} />
            <span className="name">
              <b>{m.name}</b>
              {m.id === me.id && <span className="muted"> (tu)</span>}
              <br />
              <span className="muted small">{m.loc_at ? `atnaujinta ${hhmm(m.loc_at)}` : 'vieta nežinoma'}</span>
            </span>
            <select
              aria-label={`${m.name} vieta`}
              value={value}
              disabled={m.id !== me.id && backend.kind === 'supabase'}
              onChange={(e) => setSpot(m, e.target.value)}
            >
              {PARENT_SPOTS.map((s, i) => (
                <option key={s.name} value={i}>
                  {s.name}
                </option>
              ))}
              <option value="gps">{m.id === me.id ? 'Mano tikra vieta' : 'Tikra vieta'}</option>
              <option value="none">Nesidalinu</option>
            </select>
          </div>
        )
      })}
      <p className="muted small">
        Vaikų vieta nesekama. Suaugusiųjų vieta naudojama tik tam, kad Homeloop žinotų, ko klausti pirmiausia. Ją mato tik
        jūsų šeima.
      </p>

      <h3 className="group">Vaikai</h3>
      {kids.map((m) => (
        <div className="member" key={m.id}>
          <Avatar m={m} />
          <span className="name">
            <b>{m.name}</b>
            {m.id === me.id && <span className="muted"> (tu)</span>}
          </span>
        </div>
      ))}
      <AddMember familyId={snap.family.id} used={snap.members.length} />

      <h3 className="group">Demonstracinis laikas</h3>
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

      <h3 className="group">Šis telefonas</h3>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button className="btn quiet" onClick={notifications}>
          Įjungti pranešimus
        </button>
        <button className="btn quiet" onClick={onSwitchMe}>
          Aš ne {me.name}
        </button>
      </div>
      <button className="btn danger wide" style={{ marginTop: 8 }} onClick={onLeave}>
        Atsijungti nuo šeimos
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
        Pridėti šeimos narį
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
        Vardas
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus required />
      </label>
      <label className="field">
        Kas tai?
        <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
          <option value="child">Vaikas</option>
          <option value="parent">Suaugęs (gali paimti)</option>
        </select>
      </label>
      <div className="row">
        <button type="button" className="btn quiet" onClick={() => setOpen(false)}>
          Atšaukti
        </button>
        <button className="btn">Pridėti</button>
      </div>
    </form>
  )
}
