import { both, L } from './lib/i18n'
import { useState } from 'react'
import type { Snapshot } from './lib/backend'
import { backend } from './lib/config'
import type { Member } from './lib/types'

const COLORS = [
  { c: '#ffd84d', n: ['Geltonas', 'Yellow'] },
  { c: '#ffb3c7', n: ['Rožinis', 'Pink'] },
  { c: '#b8ecd7', n: ['Mėtinis', 'Mint'] },
] as const

/** The fridge door: short notes everyone sees. */
export function Notes({ snap, me }: { snap: Snapshot; me: Member }) {
  const [text, setText] = useState('')
  const [color, setColor] = useState<string>(COLORS[0].c)
  const name = (id: string | null) => snap.members.find((m) => m.id === id)?.name ?? ''
  const notes = [...snap.notes].sort((a, b) => b.created_at.localeCompare(a.created_at))

  return (
    <section className="notes-panel" aria-labelledby="fridge">
      <h3 className="group" id="fridge">
        {L('Šaldytuvo lapeliai', 'Fridge notes')}
      </h3>
      <form
        className="add"
        onSubmit={async (e) => {
          e.preventDefault()
          const v = text.trim()
          if (!v) return
          setText('')
          await backend.addNote(snap.family.id, { text: v, color, author: me.id })
          await backend.log(snap.family.id, 'info', both(`${me.name} priklijavo lapelį: „${v}“`, `${me.name} posted a note: “${v}”`))
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={L('Parašyk lapelį šeimai', 'Write a note for the family')} aria-label={L('Naujas lapelis', 'New note')} maxLength={120} />
        <div className="swatches" role="radiogroup" aria-label={L('Lapelio spalva', 'Note colour')}>
          {COLORS.map((x) => (
            <button
              type="button"
              key={x.c}
              role="radio"
              aria-checked={color === x.c}
              aria-label={L(x.n[0], x.n[1])}
              className="swatch"
              style={{ background: x.c }}
              onClick={() => setColor(x.c)}
            />
          ))}
        </div>
        <button className="btn">{L('Priklijuoti', 'Post')}</button>
      </form>
      <div className="notes">
        {notes.map((n, i) => (
          <div key={n.id} className="sticky" style={{ background: n.color, ['--r' as string]: `${[-2, 1.5, -1, 2][i % 4]}deg` }}>
            <p>{n.text}</p>
            <small>– {name(n.author)}</small>
            <button className="unstick" aria-label={L(`Nuimti lapelį: ${n.text}`, `Remove note: ${n.text}`)} onClick={() => backend.deleteNote(n.id)}>
              ×
            </button>
          </div>
        ))}
        {notes.length === 0 && <p className="muted small">{L('Lapelių nėra.', 'No notes.')}</p>}
      </div>
    </section>
  )
}
