import { useEffect, useRef, useState } from 'react'
import { L } from './lib/i18n'
import { csvItems, markDuplicates, splitItems } from './lib/listParse'
import { readPhoto } from './lib/ocr'

/**
 * Adds many items at once: text pasted from Viber or Messenger, a TXT/CSV file, or a photo of a paper list.
 * Every way ends in the same review: untick what isn't needed, fix a misread word, add all at once.
 */
type Row = { name: string; on: boolean; duplicate: boolean }
type Step = { kind: 'paste' } | { kind: 'reading'; share: number } | { kind: 'review'; rows: Row[]; from: 'text' | 'photo' }

export function ImportList({
  mode,
  photo,
  onList,
  onAdd,
  onClose,
}: {
  mode: 'paste' | 'photo'
  photo?: File
  onList: string[]
  onAdd: (names: string[]) => Promise<void>
  onClose: () => void
}) {
  const [step, setStep] = useState<Step>(mode === 'photo' ? { kind: 'reading', share: 0 } : { kind: 'paste' })
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const dialog = useRef<HTMLDivElement>(null)

  const review = (names: string[], from: 'text' | 'photo') => {
    if (!names.length) {
      setError(
        from === 'photo'
          ? L('Nuotraukoje neradome teksto. Fotografuok iš arčiau, gerame apšvietime.', 'No text found in the photo. Take it closer, in good light.')
          : L('Neradome prekių. Kiekvieną rašyk naujoje eilutėje arba atskirk kableliais.', 'No items found. Put each on its own line or separate them with commas.'),
      )
      setStep({ kind: 'paste' })
      return
    }
    setError(null)
    setStep({ kind: 'review', from, rows: markDuplicates(names, onList).map((p) => ({ ...p, on: !p.duplicate })) })
  }

  useEffect(() => {
    if (mode !== 'photo' || !photo) return
    let live = true
    readPhoto(photo, (share) => live && setStep({ kind: 'reading', share }))
      .then((t) => live && review(splitItems(t), 'photo'))
      .catch(() => {
        if (!live) return
        setError(L('Nepavyko nuskaityti nuotraukos. Bandyk dar kartą.', "Couldn't read the photo. Try again."))
        setStep({ kind: 'paste' })
      })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    dialog.current?.querySelector<HTMLElement>('textarea, input, button.primary')?.focus()
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [step.kind, onClose])

  async function openFile(f: File) {
    const t = await f.text()
    review(/\.csv$/i.test(f.name) || f.type === 'text/csv' ? csvItems(t) : splitItems(t), 'text')
  }

  const rows = step.kind === 'review' ? step.rows : []
  const chosen = rows.filter((r) => r.on && r.name.trim())
  const setRow = (i: number, patch: Partial<Row>) =>
    step.kind === 'review' && setStep({ ...step, rows: step.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) })

  return (
    <div className="modal-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal import" role="dialog" aria-modal="true" aria-labelledby="import-title" ref={dialog}>
        <header>
          <h2 id="import-title">
            {step.kind === 'review'
              ? L('Peržiūrėk prekes', 'Review the items')
              : step.kind === 'reading'
                ? L('Skaitomas sąrašas', 'Reading the list')
                : L('Įklijuoti sąrašą', 'Paste a list')}
          </h2>
          <button className="x" aria-label={L('Uždaryti', 'Close')} onClick={onClose}>
            ×
          </button>
        </header>

        {step.kind === 'paste' && (
          <>
            <p className="muted small">
              {L(
                'Įklijuok žinutę iš Viber, Messenger ar užrašų. Kiekviena eilutė ar kableliu atskirtas žodis taps preke.',
                'Paste a message from Viber, Messenger or notes. Each line or comma-separated word becomes an item.',
              )}
            </p>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={6}
              aria-label={L('Sąrašo tekstas', 'List text')}
              placeholder={L('pienas, duona\nobuoliai 1 kg\nkava', 'milk, bread\napples 1 kg\ncoffee')}
            />
            <button type="button" className="btn quiet wide" onClick={() => fileRef.current?.click()}>
              {L('Atidaryti TXT ar CSV failą', 'Open a TXT or CSV file')}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".txt,.csv,text/plain,text/csv"
              hidden
              aria-label={L('Sąrašo failas', 'List file')}
              onChange={(e) => e.target.files?.[0] && openFile(e.target.files[0])}
            />
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <footer>
              <button className="btn quiet" onClick={onClose}>
                {L('Atšaukti', 'Cancel')}
              </button>
              <button className="btn primary" disabled={!text.trim()} onClick={() => review(splitItems(text), 'text')}>
                {L('Peržiūrėti prekes', 'Review items')}
              </button>
            </footer>
          </>
        )}

        {step.kind === 'reading' && (
          <div className="reading" role="status">
            <div className="bar" aria-hidden="true">
              <span style={{ width: `${Math.round(step.share * 100)}%` }} />
            </div>
            <p>
              {step.share > 0
                ? L(`Atpažįstamas tekstas… ${Math.round(step.share * 100)} %`, `Recognizing text… ${Math.round(step.share * 100)}%`)
                : L('Ruošiamasi skaityti (pirmą kartą užtrunka kelias sekundes)…', 'Getting ready (the first time takes a few seconds)…')}
            </p>
            <p className="muted small">{L('Nuotrauka niekur nesiunčiama: skaitoma šiame telefone.', 'The photo is not sent anywhere: it is read on this phone.')}</p>
          </div>
        )}

        {step.kind === 'review' && (
          <>
            <p className="muted small">
              {step.from === 'photo'
                ? L('Pataisyk, jei kuris žodis perskaitytas netiksliai.', 'Fix any word that was misread.')
                : L('Nuimk varnelę nuo to, ko nereikia.', "Untick what you don't need.")}
            </p>
            <ul className="review">
              {rows.map((r, i) => (
                <li key={i} className={r.on ? '' : 'off'}>
                  <input type="checkbox" checked={r.on} onChange={(e) => setRow(i, { on: e.target.checked })} aria-label={L(`Pridėti: ${r.name}`, `Add: ${r.name}`)} />
                  <input
                    className="name"
                    value={r.name}
                    onChange={(e) => setRow(i, { name: e.target.value })}
                    aria-label={L(`Prekės pavadinimas ${i + 1}`, `Item name ${i + 1}`)}
                  />
                  {r.duplicate && <span className="tag">{L('jau sąraše', 'on the list')}</span>}
                </li>
              ))}
            </ul>
            <footer>
              <button className="btn quiet" onClick={() => setStep({ kind: 'paste' })}>
                {L('Atgal', 'Back')}
              </button>
              <button
                className="btn primary"
                disabled={!chosen.length || busy}
                onClick={async () => {
                  setBusy(true)
                  await onAdd(chosen.map((r) => r.name.trim()))
                  onClose()
                }}
              >
                {L(`Pridėti ${chosen.length}`, `Add ${chosen.length}`)}
              </button>
            </footer>
          </>
        )}
      </div>
    </div>
  )
}
