import { useEffect, useId, useState } from 'react'
import { searchPlaces } from './lib/geocode'
import type { Place } from './lib/places'

interface Props {
  /** Places to offer before anything is found online: presets and places the family used before. */
  known: Place[]
  value: Place | null
  onChange: (p: Place | null) => void
}

/** Type any address or place name, or pick a known one. Only a picked place (with coordinates) counts. */
export function PlaceInput({ known, value, onChange }: Props) {
  const listId = useId()
  const [text, setText] = useState(value?.name ?? '')
  const [found, setFound] = useState<Place[]>([])
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<'idle' | 'searching' | 'error'>('idle')

  const q = text.trim().toLowerCase()
  const local = known.filter((p) => !q || p.name.toLowerCase().includes(q)).slice(0, 5)
  const options = [...local, ...found.filter((f) => !local.some((l) => l.name === f.name))]

  useEffect(() => {
    if (value && text === value.name) return
    if (text.trim().length < 3) {
      setFound([])
      return
    }
    const ctl = new AbortController()
    const t = window.setTimeout(async () => {
      setState('searching')
      try {
        setFound(await searchPlaces(text, ctl.signal))
        setState('idle')
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setState('error')
      }
    }, 450)
    return () => {
      window.clearTimeout(t)
      ctl.abort()
    }
  }, [text, value])

  function pick(p: Place) {
    onChange(p)
    setText(p.name)
    setOpen(false)
  }

  return (
    <div className="place-input">
      <input
        role="combobox"
        aria-expanded={open && options.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label="Iš kur? Įrašyk adresą arba vietą"
        placeholder="Įrašyk adresą, pvz. Žirmūnų g. 21"
        value={text}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setText(e.target.value)
          setOpen(true)
          if (value) onChange(null)
        }}
      />
      {open && options.length > 0 && (
        <ul className="suggest" id={listId} role="listbox">
          {options.map((p) => (
            <li key={p.name + p.lat} role="option" aria-selected={value?.name === p.name}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)}>
                {p.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="muted small hint" aria-live="polite">
        {value
          ? 'Vieta pasirinkta.'
          : state === 'searching'
            ? 'Ieškoma…'
            : state === 'error'
              ? 'Adresų paieška dabar neveikia. Pasirink iš sąrašo.'
              : text.trim().length >= 3 && options.length === 0
                ? 'Nieko nerasta. Patikslink adresą, pvz. pridėk miestą.'
                : 'Pasirink vietą iš sąrašo, kad Homeloop žinotų atstumą.'}
      </p>
    </div>
  )
}
