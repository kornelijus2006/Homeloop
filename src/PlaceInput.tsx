import { L } from './lib/i18n'
import { useEffect, useId, useState } from 'react'
import { searchPlaces } from './lib/geocode'
import type { PickupPlace } from './lib/places'

interface Props {
  /** Places to offer before anything is found online: presets and places the family used before. */
  known: PickupPlace[]
  value: PickupPlace | null
  onChange: (p: PickupPlace | null) => void
}

/** Type any address or place name, or pick a known one. Only a picked place (with coordinates) counts. */
export function PlaceInput({ known, value, onChange }: Props) {
  const listId = useId()
  const [text, setText] = useState(value?.name ?? '')
  const [found, setFound] = useState<PickupPlace[]>([])
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<'idle' | 'searching' | 'error'>('idle')

  const q = text.trim().toLowerCase()
  const local = known.filter((p) => !q || p.name.toLowerCase().includes(q)).slice(0, 5)
  const typed = text.trim()
  const options = [...local, ...found.filter((f) => !local.some((l) => l.name === f.name))]
  // Words everyone in the family understands ("Močiutės namai") are fine too, just without a distance.
  const asTyped: PickupPlace | null =
    typed.length >= 2 && !options.some((o) => o.name.toLowerCase() === typed.toLowerCase())
      ? { name: typed.charAt(0).toUpperCase() + typed.slice(1), lat: null, lng: null }
      : null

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

  function pick(p: PickupPlace) {
    onChange(p)
    setText(p.name)
    setOpen(false)
  }

  return (
    <div className="place-input">
      <input
        role="combobox"
        aria-expanded={open && (options.length > 0 || !!asTyped)}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label={L('Iš kur? Įrašyk adresą arba vietą', 'From where? Type an address or place')}
        placeholder={L('Įrašyk adresą, pvz. Žirmūnų g. 21', 'Type an address, e.g. Žirmūnų g. 21')}
        value={text}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setText(e.target.value)
          setOpen(true)
          if (value) onChange(null)
        }}
      />
      {open && (options.length > 0 || asTyped) && (
        <ul className="suggest" id={listId} role="listbox">
          {asTyped && (
            <li role="option" aria-selected={false} className="as-typed">
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(asTyped)}>
                {L('Naudoti taip, kaip parašyta:', 'Use as typed:')} <b>{L(`„${asTyped.name}“`, `“${asTyped.name}”`)}</b>
              </button>
            </li>
          )}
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
          ? value.lat == null
            ? L('Vieta be adreso: valandą prieš Homeloop paklaus visų suaugusiųjų iš karto.', 'No address: an hour before, Homeloop will ask all adults at once.')
            : L('Vieta pasirinkta.', 'Place picked.')
          : state === 'searching'
            ? L('Ieškoma…', 'Searching…')
            : state === 'error'
              ? L('Adresų paieška dabar neveikia. Pasirink iš sąrašo.', 'Address search is not working right now. Pick from the list.')
              : L(
                  'Įrašyk adresą, kad Homeloop žinotų, kas arčiausiai, arba tiesiog vietą, pvz. „Močiutės namai“.',
                  'Type an address so Homeloop knows who is nearest, or just a place, e.g. “Grandma\'s house”.',
                )}
      </p>
    </div>
  )
}
