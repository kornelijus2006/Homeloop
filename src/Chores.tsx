import { useState } from 'react'
import type { Snapshot } from './lib/backend'
import { fairAssign, isDone, load } from './lib/chores'
import { backend } from './lib/config'
import type { Chore, Member, Repeat } from './lib/types'
import { Avatar, icons } from './ui'

const REPEAT: Record<Repeat, string> = { none: 'vieną kartą', daily: 'kasdien', weekly: 'kas savaitę' }

interface Props {
  snap: Snapshot
  me: Member
  now: number
}

export function Chores({ snap, me, now }: Props) {
  const [adding, setAdding] = useState(false)
  const [kidsOnly, setKidsOnly] = useState(false)
  const name = (id: string | null) => snap.members.find((m) => m.id === id)?.name ?? ''

  const open = snap.chores.filter((c) => !isDone(c, now))
  const done = snap.chores.filter((c) => isDone(c, now))
  const mine = open.filter((c) => c.assignee === me.id)
  const others = open.filter((c) => c.assignee && c.assignee !== me.id)
  const nobody = open.filter((c) => !c.assignee)
  const work = load(snap.chores, snap.members, now)
  const ranking = [...snap.members].sort((a, b) => b.points - a.points)

  async function share() {
    const pool = snap.members.filter((m) => !kidsOnly || m.role === 'child')
    const plan = fairAssign(snap.chores, pool, now)
    for (const [choreId, memberId] of plan) await backend.updateChore(choreId, { assignee: memberId })
    const lines = [...plan].map(([c, m]) => `${name(m)} – ${snap.chores.find((x) => x.id === c)?.title.toLowerCase()}`)
    await backend.log(snap.family.id, 'info', `Homeloop paskirstė darbus: ${lines.join(', ')}.`)
  }

  return (
    <>
      <h2 className="screen">Darbai</h2>

      <div className="scores" aria-label="Taškai">
        {ranking.map((m) => (
          <div key={m.id} className={m.id === me.id ? 'me-score' : ''}>
            <Avatar m={m} />
            <span>
              <b>{m.points}</b>
              <small>{m.name}</small>
            </span>
          </div>
        ))}
      </div>

      {nobody.length > 0 && (
        <div className="panel fair">
          <p style={{ margin: 0 }}>
            <b>{nobody.length} {nobody.length === 1 ? 'darbas' : 'darbai'} be atsakingo.</b> Homeloop paskirstys juos tam, kas
            dabar turi mažiausiai darbų.
          </p>
          <div className="row" style={{ marginTop: 12 }}>
            <select aria-label="Tarp ko skirstyti" value={kidsOnly ? 'kids' : 'all'} onChange={(e) => setKidsOnly(e.target.value === 'kids')}>
              <option value="all">Visiems</option>
              <option value="kids">Tik vaikams</option>
            </select>
            <button className="btn" onClick={share}>
              Paskirstyti teisingai
            </button>
          </div>
        </div>
      )}

      {mine.length > 0 && <h3 className="group">Mano darbai</h3>}
      {mine.map((c) => (
        <ChoreRow key={c.id} c={c} snap={snap} me={me} now={now} />
      ))}
      {nobody.length > 0 && <h3 className="group">Niekam nepaskirta</h3>}
      {nobody.map((c) => (
        <ChoreRow key={c.id} c={c} snap={snap} me={me} now={now} />
      ))}
      {others.length > 0 && <h3 className="group">Kitų darbai</h3>}
      {others.map((c) => (
        <ChoreRow key={c.id} c={c} snap={snap} me={me} now={now} />
      ))}
      {open.length === 0 && <div className="empty">Visi darbai atlikti.</div>}

      {adding ? (
        <AddChore snap={snap} me={me} onDone={() => setAdding(false)} />
      ) : (
        <button className="btn wide" style={{ marginTop: 12 }} onClick={() => setAdding(true)}>
          Pridėti darbą
        </button>
      )}

      {done.length > 0 && <h3 className="group">Atlikta</h3>}
      {done.map((c) => (
        <ChoreRow key={c.id} c={c} snap={snap} me={me} now={now} />
      ))}
      <p className="muted small" style={{ marginTop: 16 }}>
        Kasdieniai darbai sugrįžta kitą rytą, savaitiniai – pirmadienį. Dabar daugiausiai neatliktų darbų turi{' '}
        {name([...work].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null) || '–'}.
      </p>
    </>
  )
}

function ChoreRow({ c, snap, me, now }: Props & { c: Chore }) {
  const done = isDone(c, now)
  const name = (id: string | null) => snap.members.find((m) => m.id === id)?.name ?? ''

  async function toggle() {
    if (!done) {
      const who = c.assignee ?? me.id
      await backend.updateChore(c.id, { done_at: new Date(now).toISOString(), done_by: who, assignee: c.assignee ?? me.id })
      await backend.addPoints(who, c.points)
      await backend.log(snap.family.id, 'info', `${name(who)} atliko: ${c.title.toLowerCase()} (+${c.points} tšk.).`)
    } else {
      await backend.updateChore(c.id, { done_at: null, done_by: null })
      if (c.done_by) await backend.addPoints(c.done_by, -c.points)
    }
  }

  return (
    <div className={'item chore' + (done ? ' done' : '')}>
      <button className="check" aria-pressed={done} aria-label={done ? `Neatlikta: ${c.title}` : `Atlikta: ${c.title}`} onClick={toggle}>
        {done && icons.check}
      </button>
      <span className="name">
        <b>{c.title}</b>
        <small>
          {REPEAT[c.repeat]} · {c.points} tšk.{done && c.done_by ? ` · atliko ${name(c.done_by)}` : ''}
        </small>
      </span>
      {!done && (
        <select
          className="assignee"
          aria-label={`Kas atsakingas: ${c.title}`}
          value={c.assignee ?? ''}
          onChange={(e) => backend.updateChore(c.id, { assignee: e.target.value || null })}
        >
          <option value="">Niekas</option>
          {snap.members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      )}
      {me.role === 'parent' && (
        <button className="x" aria-label={`Ištrinti: ${c.title}`} onClick={() => backend.deleteChore(c.id)}>
          ×
        </button>
      )}
    </div>
  )
}

function AddChore({ snap, me, onDone }: { snap: Snapshot; me: Member; onDone: () => void }) {
  const [title, setTitle] = useState('')
  const [points, setPoints] = useState(5)
  const [repeat, setRepeat] = useState<Repeat>('none')
  const [assignee, setAssignee] = useState('')

  return (
    <form
      className="panel"
      style={{ marginTop: 12 }}
      onSubmit={async (e) => {
        e.preventDefault()
        if (!title.trim()) return
        await backend.addChore(snap.family.id, { title: title.trim(), points, repeat, assignee: assignee || null })
        await backend.log(snap.family.id, 'info', `${me.name} pridėjo darbą: ${title.trim().toLowerCase()}.`)
        onDone()
      }}
    >
      <label className="field">
        Ką reikia padaryti?
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="pvz. Išnešti šiukšles" autoFocus required />
      </label>
      <div className="row">
        <label className="field">
          Kaip dažnai?
          <select value={repeat} onChange={(e) => setRepeat(e.target.value as Repeat)}>
            <option value="none">Vieną kartą</option>
            <option value="daily">Kasdien</option>
            <option value="weekly">Kas savaitę</option>
          </select>
        </label>
        <label className="field">
          Taškai
          <select value={points} onChange={(e) => setPoints(Number(e.target.value))}>
            <option value={5}>5</option>
            <option value={10}>10</option>
            <option value={20}>20</option>
          </select>
        </label>
      </div>
      <label className="field">
        Kas atsakingas?
        <select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
          <option value="">Niekas (paskirstys Homeloop)</option>
          {snap.members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        <button type="button" className="btn quiet" onClick={onDone}>
          Atšaukti
        </button>
        <button className="btn">Pridėti</button>
      </div>
    </form>
  )
}
