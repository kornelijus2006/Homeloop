import { both, L } from './lib/i18n'
import { useState } from 'react'
import type { Snapshot } from './lib/backend'
import { backend } from './lib/config'
import type { Member } from './lib/types'
import { icons } from './ui'

export function Shopping({ snap, me }: { snap: Snapshot; me: Member }) {
  const [text, setText] = useState('')
  const name = (id: string | null) => snap.members.find((m) => m.id === id)?.name ?? ''
  const todo = snap.items.filter((i) => !i.done).sort((a, b) => b.created_at.localeCompare(a.created_at))
  const done = snap.items.filter((i) => i.done)

  async function add(e: React.FormEvent) {
    e.preventDefault()
    const v = text.trim()
    if (!v) return
    setText('')
    const nice = v.charAt(0).toUpperCase() + v.slice(1)
    await backend.addItem(snap.family.id, nice, me.id)
    await backend.log(snap.family.id, 'list', both(`${me.name} įdėjo į pirkinius: ${nice.toLowerCase()}.`, `${me.name} added to shopping: ${nice.toLowerCase()}.`))
  }

  return (
    <>
      <h2 className="screen">{L('Pirkiniai', 'Shopping')}</h2>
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
      {todo.length === 0 && <div className="empty">{L('Sąrašas tuščias. Viskas nupirkta.', 'The list is empty. Everything is bought.')}</div>}
      {[...todo, ...done].map((i) => (
        <div key={i.id} className={'item' + (i.done ? ' done' : '')}>
          <button
            className="check"
            aria-label={i.done ? L(`Grąžinti: ${i.name}`, `Put back: ${i.name}`) : L(`Nupirkta: ${i.name}`, `Bought: ${i.name}`)}
            aria-pressed={i.done}
            onClick={() => backend.updateItem(i.id, { done: !i.done })}
          >
            {i.done && icons.check}
          </button>
          <span className="name">
            <b>{i.name}</b>
            {i.added_by && <small>{L('įdėjo', 'added by')} {name(i.added_by)}</small>}
          </span>
          <button className="x" aria-label={L(`Ištrinti: ${i.name}`, `Delete: ${i.name}`)} onClick={() => backend.deleteItems([i.id])}>
            ×
          </button>
        </div>
      ))}
      {done.length > 0 && (
        <button className="btn quiet wide" style={{ marginTop: 10 }} onClick={() => backend.deleteItems(done.map((i) => i.id))}>
          {L('Išvalyti nupirktus', 'Clear bought items')} ({done.length})
        </button>
      )}
    </>
  )
}
