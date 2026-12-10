import { useState } from 'react'
import type { Snapshot } from './lib/backend'
import { fairAssign, isDone, isPending, load } from './lib/chores'
import { relative } from './lib/format'
import { backend } from './lib/config'
import type { Chore, Member, Repeat } from './lib/types'
import { icons } from './ui'
import { Pocket } from './Pocket'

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

  const isParent = me.role === 'parent'
  const open = snap.chores.filter((c) => !isDone(c, now))
  const done = snap.chores.filter((c) => isDone(c, now))
  const toCheck = open.filter((c) => isPending(c, now))
  // Parents see claims in their own "check" list; a child keeps seeing them in "my chores", marked as waiting.
  const listed = isParent ? open.filter((c) => !isPending(c, now)) : open
  const mine = listed.filter((c) => c.assignee === me.id)
  const others = listed.filter((c) => c.assignee && c.assignee !== me.id)
  const nobody = listed.filter((c) => !c.assignee)
  const work = load(snap.chores, snap.members, now)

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

      {isParent && toCheck.length > 0 && (
        <section className="to-check" aria-labelledby="to-check">
          <h3 className="group" id="to-check">
            Laukia patvirtinimo
          </h3>
          {toCheck.map((c) => (
            <CheckRow key={c.id} c={c} snap={snap} me={me} now={now} />
          ))}
        </section>
      )}

      <Pocket snap={snap} me={me} />

      {isParent && nobody.length > 0 && (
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

      {isParent &&
        (adding ? (
          <AddChore snap={snap} me={me} onDone={() => setAdding(false)} />
        ) : (
          <button className="btn wide" style={{ marginTop: 12 }} onClick={() => setAdding(true)}>
            Pridėti darbą
          </button>
        ))}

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

  const pending = isPending(c, now)
  const isChild = me.role === 'child'

  async function toggle() {
    if (done) {
      // Only a parent can take back points already given.
      if (isChild) return
      await backend.updateChore(c.id, { done_at: null, done_by: null, pending_by: null, pending_at: null })
      if (c.done_by) await backend.addPoints(c.done_by, -c.points)
      return
    }
    if (isChild) {
      if (pending) {
        await backend.updateChore(c.id, { pending_by: null, pending_at: null })
        return
      }
      await backend.updateChore(c.id, { pending_by: me.id, pending_at: new Date(now).toISOString(), assignee: c.assignee ?? me.id })
      await backend.log(snap.family.id, 'ask', `${me.name} sako, kad atliko: ${c.title.toLowerCase()}. Patikrinkite ir patvirtinkite.`)
      return
    }
    // An adult ticking it: done at once (for their own chore, or a child's chore they checked themselves).
    const who = c.assignee ?? me.id
    await backend.updateChore(c.id, {
      done_at: new Date(now).toISOString(), done_by: who, assignee: who, pending_by: null, pending_at: null,
    })
    await backend.addPoints(who, c.points)
    await backend.log(snap.family.id, 'info', `${name(who)} atliko: ${c.title.toLowerCase()} (+${c.points} tšk.).`)
  }

  return (
    <div className={'item chore' + (done ? ' done' : '') + (pending ? ' pending' : '')}>
      <button
        className="check"
        aria-pressed={done || pending}
        disabled={done && isChild}
        aria-label={done ? `Neatlikta: ${c.title}` : pending ? `Atšaukti: ${c.title}` : `Atlikta: ${c.title}`}
        onClick={toggle}
      >
        {(done || pending) && icons.check}
      </button>
      <span className="name">
        <b>{c.title}</b>
        <small>
          {pending ? (
            <span className="wait">Laukia tėvų patvirtinimo</span>
          ) : (
            <>
              {REPEAT[c.repeat]} · {c.points} tšk.{done && c.done_by ? ` · atliko ${name(c.done_by)}` : ''}
            </>
          )}
        </small>
      </span>
      {!done && !pending && !isChild && (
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

/** A parent checks a child's "done": approve (points go to the child) or send it back. */
function CheckRow({ c, snap, me, now }: Props & { c: Chore }) {
  const [busy, setBusy] = useState(false)
  const kid = snap.members.find((m) => m.id === c.pending_by)
  const who = kid?.name ?? ''

  async function settle(ok: boolean) {
    if (!c.pending_by) return
    setBusy(true)
    const patch: Partial<Chore> = ok
      ? { done_at: c.pending_at ?? new Date(now).toISOString(), done_by: c.pending_by, pending_by: null, pending_at: null }
      : { pending_by: null, pending_at: null }
    if (await backend.settleChore(c.id, c.pending_by, patch)) {
      if (ok) await backend.addPoints(c.pending_by, c.points)
      await backend.log(
        snap.family.id,
        'info',
        ok
          ? `${me.name} patvirtino: ${who} – ${c.title.toLowerCase()} (+${c.points} tšk.).`
          : `${me.name}: ${c.title.toLowerCase()} dar neatlikta. ${who}, pabaik.`,
      )
    }
    setBusy(false)
  }

  return (
    <div className="item chore check-row">
      <span className="name">
        <b>{c.title}</b>
        <small>
          {who} sako: atlikta {c.pending_at ? relative(Date.parse(c.pending_at), now) : ''} · +{c.points} tšk.
        </small>
      </span>
      <button className="btn quiet sm" disabled={busy} onClick={() => settle(false)}>
        Neatlikta
      </button>
      <button className="btn go sm" disabled={busy} onClick={() => settle(true)}>
        Patvirtinti
      </button>
    </div>
  )
}
