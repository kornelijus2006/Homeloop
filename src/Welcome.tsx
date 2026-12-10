import { useState } from 'react'
import { backend } from './lib/config'
import { seedSampleFamily } from './lib/seed'
import type { Member } from './lib/types'
import { Avatar } from './ui'

export function Welcome({ onReady, initialCode }: { onReady: (familyId: string) => void; initialCode: string }) {
  const [code, setCode] = useState(initialCode)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(fn: () => Promise<string>) {
    setBusy(true)
    setError(null)
    try {
      onReady(await fn())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="welcome">
      <h1>
        Home<span>loop</span>
      </h1>
      <p className="lead">Visa šeima vienoje programėlėje: pirkiniai, darbai ir kas paims vaikus.</p>
      <svg className="welcome-art" viewBox="0 0 320 90" role="img" aria-label="Visa šeima viename rate">
        <line x1="40" y1="45" x2="280" y2="45" stroke="#dde2ea" strokeWidth="4" strokeDasharray="2 10" strokeLinecap="round" />
        <circle cx="40" cy="45" r="26" fill="#ffb020" />
        <text x="40" y="52" textAnchor="middle" fontWeight="800" fontSize="20" fill="#14213d">?</text>
        <circle cx="140" cy="45" r="20" fill="#2f5fd0" />
        <circle cx="210" cy="45" r="20" fill="#7a4fb8" />
        <circle cx="280" cy="45" r="20" fill="#138a7e" />
        <path d="m271 45 6 6 11-12" stroke="#fff" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>

      <div className="panel">
        <p style={{ marginTop: 0 }}>
          Homeloop ne tik saugo sąrašus, bet ir pats organizuoja: jei vaiko paėmimo niekas neprisiėmė, paklausia arčiausiai esančio suaugusiojo, o neprisiimtus darbus teisingai paskirsto.
        </p>
        <button
          className="btn wide"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const f = await backend.createFamily('Mūsų šeima')
              await seedSampleFamily(backend, f.id, Date.now())
              return f.id
            })
          }
        >
          Sukurti šeimą su pavyzdžiu
        </button>
      </div>

      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault()
          run(async () => (await backend.joinFamily(code)).id)
        }}
      >
        <label className="field">
          Turite šeimos kodą?
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="pvz. 7F3A9C"
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={6}
          />
        </label>
        <button className="btn quiet wide" disabled={busy || code.trim().length < 4}>
          Prisijungti prie šeimos
        </button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {backend.kind === 'local' && (
        <p className="muted small">Bandomasis režimas: duomenys saugomi tik šioje naršyklėje.</p>
      )}
    </div>
  )
}

export function WhoAmI({ members, onPick, familyId }: { members: Member[]; onPick: (id: string) => void; familyId: string }) {
  const [busy, setBusy] = useState(false)
  if (members.length === 0) {
    return (
      <div className="welcome">
        <h2 className="screen">Šeima dar tuščia</h2>
        <p className="muted">Pridėk pavyzdinę šeimą, kad galėtum išbandyti, arba prisijunk prie kitos šeimos.</p>
        <button
          className="btn wide"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            await seedSampleFamily(backend, familyId, Date.now())
            setBusy(false)
          }}
        >
          Pridėti pavyzdinę šeimą
        </button>
        <button
          className="btn quiet wide"
          onClick={async () => {
            await backend.leaveFamily()
            location.reload()
          }}
        >
          Prisijungti prie kitos šeimos
        </button>
      </div>
    )
  }
  const adults = members.filter((m) => m.role === 'parent')
  const kids = members.filter((m) => m.role === 'child')
  return (
    <div className="welcome">
      <h2 className="screen">Kas tu?</h2>
      <p className="muted" style={{ marginTop: -8 }}>Pasirink save. Kiekvienas telefonas yra vieno šeimos nario.</p>
      <h3 className="group">Suaugę</h3>
      <div className="pick-grid">
        {adults.map((m) => (
          <button key={m.id} onClick={() => onPick(m.id)}>
            <Avatar m={m} size="lg" />
            {m.name}
          </button>
        ))}
      </div>
      <h3 className="group">Vaikai</h3>
      <div className="pick-grid">
        {kids.map((m) => (
          <button key={m.id} onClick={() => onPick(m.id)}>
            <Avatar m={m} size="lg" />
            {m.name}
            <small>mato, kas paims</small>
          </button>
        ))}
      </div>
    </div>
  )
}
