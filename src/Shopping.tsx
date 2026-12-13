import { both, L } from './lib/i18n'
import { useRef, useState } from 'react'
import { ArtShopping, Hero } from './art'
import { ImportList } from './ImportList'
import type { Snapshot } from './lib/backend'
import { backend } from './lib/config'
import type { Member } from './lib/types'
import { Avatar, icons } from './ui'

export function Shopping({ snap, me }: { snap: Snapshot; me: Member }) {
  const [text, setText] = useState('')
  const [importing, setImporting] = useState<null | { mode: 'paste' } | { mode: 'photo'; file: File }>(null)
  const photoRef = useRef<HTMLInputElement>(null)
  const [undo, setUndo] = useState<null | { name: string; added_by: string | null }>(null)
  const undoTimer = useRef<number | undefined>(undefined)
  const member = (id: string | null) => snap.members.find((m) => m.id === id)
  const name = (id: string | null) => member(id)?.name ?? ''
  const todo = snap.items.filter((i) => !i.done).sort((a, b) => b.created_at.localeCompare(a.created_at))

  async function add(e: React.FormEvent) {
    e.preventDefault()
    const v = text.trim()
    if (!v) return
    setText('')
    const nice = v.charAt(0).toUpperCase() + v.slice(1)
    await backend.addItem(snap.family.id, nice, me.id)
    await backend.log(snap.family.id, 'list', both(`${me.name} įdėjo į pirkinius: ${nice.toLowerCase()}.`, `${me.name} added to shopping: ${nice.toLowerCase()}.`))
  }

  async function addMany(names: string[]) {
    for (const n of names) await backend.addItem(snap.family.id, n, me.id)
    const list = names.map((n) => n.toLowerCase()).join(', ')
    await backend.log(snap.family.id, 'list', both(`${me.name} įdėjo į pirkinius: ${list}.`, `${me.name} added to shopping: ${list}.`))
  }

  // Bought = gone. Whoever ticks it removes it for everyone; only what's still needed stays.
  // The last ticked item can be put back for a few seconds, in case of a wrong tap.
  async function bought(i: (typeof todo)[number]) {
    setUndo({ name: i.name, added_by: i.added_by })
    window.clearTimeout(undoTimer.current)
    undoTimer.current = window.setTimeout(() => setUndo(null), 6000)
    await backend.deleteItems([i.id])
    await backend.log(snap.family.id, 'list', both(`${me.name} nupirko: ${i.name.toLowerCase()}.`, `${me.name} bought: ${i.name.toLowerCase()}.`))
  }

  return (
    <>
      <Hero
        title={L('Pirkiniai', 'Shopping')}
        art={<ArtShopping />}
        sub={todo.length ? L(`Liko nupirkti: ${todo.length}`, `Still to buy: ${todo.length}`) : L('Bendras visos šeimos sąrašas', "The whole family's list")}
      />
      <form className="add" onSubmit={add}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={L('Ko trūksta? pvz. aliejus', 'What do we need? e.g. olive oil')}
          aria-label={L('Naujas pirkinys', 'New item')}
          enterKeyHint="done"
        />
        <button className="btn">{L('Įdėti', 'Add')}</button>
      </form>
      <div className="import-actions">
        <button className="btn ghost" onClick={() => setImporting({ mode: 'paste' })}>
          {icons.paste}
          {L('Įklijuoti sąrašą', 'Paste a list')}
        </button>
        <button className="btn ghost" onClick={() => photoRef.current?.click()}>
          {icons.camera}
          {L('Nuskaityti sąrašą', 'Scan a list')}
        </button>
        <input
          ref={photoRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          aria-label={L('Sąrašo nuotrauka', 'Photo of a list')}
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) setImporting({ mode: 'photo', file: f })
          }}
        />
      </div>
      {importing && (
        <ImportList
          mode={importing.mode}
          photo={importing.mode === 'photo' ? importing.file : undefined}
          onList={todo.map((i) => i.name)}
          onAdd={addMany}
          onClose={() => setImporting(null)}
        />
      )}
      {todo.length === 0 && <div className="empty">{L('Sąrašas tuščias. Viskas nupirkta.', 'The list is empty. Everything is bought.')}</div>}
      {todo.map((i) => (
        <div key={i.id} className="item">
          <button className="check" aria-label={L(`Nupirkta: ${i.name}`, `Bought: ${i.name}`)} onClick={() => bought(i)} />
          <span className="name">
            <b>{i.name}</b>
            {i.added_by && (
              <small>
                {member(i.added_by) && <Avatar m={member(i.added_by)!} />}
                {L('įdėjo', 'added by')} {name(i.added_by)}
              </small>
            )}
          </span>
          <button className="x" aria-label={L(`Ištrinti: ${i.name}`, `Delete: ${i.name}`)} onClick={() => backend.deleteItems([i.id])}>
            ×
          </button>
        </div>
      ))}
      {undo && (
        <div className="undo" role="status">
          <span>
            {icons.check} {L('Nupirkta', 'Bought')}: {undo.name}
          </span>
          <button
            className="link-btn inline"
            onClick={async () => {
              const u = undo
              setUndo(null)
              await backend.addItem(snap.family.id, u.name, u.added_by ?? me.id)
            }}
          >
            {L('Grąžinti', 'Undo')}
          </button>
        </div>
      )}
    </>
  )
}
