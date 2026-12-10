import { useState } from 'react'
import type { Snapshot } from './lib/backend'
import { backend } from './lib/config'
import type { Member } from './lib/types'

const COLORS = [
  { c: '#ffd84d', n: 'Geltonas' },
  { c: '#ffb3c7', n: 'Rožinis' },
  { c: '#b8ecd7', n: 'Mėtinis' },
]

/** The fridge door: short notes everyone sees. */
export function Notes({ snap, me }: { snap: Snapshot; me: Member }) {
  const [text, setText] = useState('')
  const [color, setColor] = useState(COLORS[0].c)
  const name = (id: string | null) => snap.members.find((m) => m.id === id)?.name ?? ''
  const notes = [...snap.notes].sort((a, b) => b.created_at.localeCompare(a.created_at))

  return (
    <section aria-labelledby="fridge">
      <h3 className="group" id="fridge">
        Šaldytuvo lapeliai
      </h3>
      <form
        className="add"
        onSubmit={async (e) => {
          e.preventDefault()
          const v = text.trim()
          if (!v) return
          setText('')
          await backend.addNote(snap.family.id, { text: v, color, author: me.id })
          await backend.log(snap.family.id, 'info', `${me.name} priklijavo lapelį: „${v}“`)
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Parašyk lapelį šeimai" aria-label="Naujas lapelis" maxLength={120} />
        <div className="swatches" role="radiogroup" aria-label="Lapelio spalva">
          {COLORS.map((x) => (
            <button
              type="button"
              key={x.c}
              role="radio"
              aria-checked={color === x.c}
              aria-label={x.n}
              className="swatch"
              style={{ background: x.c }}
              onClick={() => setColor(x.c)}
            />
          ))}
        </div>
        <button className="btn">Priklijuoti</button>
      </form>
      <div className="notes">
        {notes.map((n, i) => (
          <div key={n.id} className="sticky" style={{ background: n.color, ['--r' as string]: `${[-2, 1.5, -1, 2][i % 4]}deg` }}>
            <p>{n.text}</p>
            <small>– {name(n.author)}</small>
            <button className="unstick" aria-label={`Nuimti lapelį: ${n.text}`} onClick={() => backend.deleteNote(n.id)}>
              ×
            </button>
          </div>
        ))}
        {notes.length === 0 && <p className="muted small">Lapelių nėra.</p>}
      </div>
    </section>
  )
}
