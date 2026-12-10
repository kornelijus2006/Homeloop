import { describe, expect, it } from 'vitest'
import { accusative, genitive, km, relative } from './format'

describe('accusative', () => {
  it.each([
    ['Gabija', 'Gabiją'],
    ['Lukas', 'Luką'],
    ['Tėtis', 'Tėtį'],
    ['Senelė', 'Senelę'],
    ['Ema', 'Emą'],
    ['Matas', 'Matą'],
    ['Saulius', 'Saulių'],
  ])('%s -> %s', (n, a) => expect(accusative(n)).toBe(a))
})

describe('genitive', () => {
  it.each([
    ['Gabija', 'Gabijos'],
    ['Lukas', 'Luko'],
    ['Tėtis', 'Tėčio'],
    ['Senelė', 'Senelės'],
    ['Mama', 'Mamos'],
  ])('%s -> %s', (n, g) => expect(genitive(n)).toBe(g))
})

describe('relative', () => {
  it('formats future and past', () => {
    expect(relative(65 * 60_000, 0)).toBe('po 1 val. 5 min.')
    expect(relative(0, 3 * 60_000)).toBe('prieš 3 min.')
  })
})

describe('km', () => {
  it('uses a decimal comma', () => expect(km(1.25)).toBe('1,3 km'))
})
