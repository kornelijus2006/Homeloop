import { afterEach, describe, expect, it } from 'vitest'
import { both, L, setLang, shown } from './i18n'
import { km, relative } from './format'

afterEach(() => setLang('lt'))

describe('language', () => {
  it('picks the text for the chosen language', () => {
    expect(L('Pirkiniai', 'Shopping')).toBe('Pirkiniai')
    setLang('en')
    expect(L('Pirkiniai', 'Shopping')).toBe('Shopping')
  })

  it('shows a feed message in the reader’s language, whoever wrote it', () => {
    const saved = both('Mama įdėjo pieną.', 'Mom added milk.')
    expect(shown(saved)).toBe('Mama įdėjo pieną.')
    setLang('en')
    expect(shown(saved)).toBe('Mom added milk.')
  })

  it('keeps old plain messages as they are', () => {
    setLang('en')
    expect(shown('Senas įrašas')).toBe('Senas įrašas')
  })

  it('formats times and distances in English', () => {
    setLang('en')
    const now = Date.UTC(2026, 0, 1, 12)
    expect(relative(now + 65 * 60_000, now)).toBe('in 1 h 5 min')
    expect(relative(now - 3 * 60_000, now)).toBe('3 min ago')
    expect(km(2.46)).toBe('2.5 km')
  })
})
