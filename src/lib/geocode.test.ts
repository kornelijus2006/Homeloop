import { describe, expect, it } from 'vitest'
import { shortName } from './geocode'

describe('shortName', () => {
  it('keeps the place name, street with number and city', () => {
    expect(
      shortName('Vilniaus licėjus, 21, Žirmūnų g., Žirmūnai, Žirmūnų seniūnija, Vilnius, Vilniaus m. sav., 09111, Lietuva', 'Vilniaus licėjus'),
    ).toBe('Vilniaus licėjus, Žirmūnų g. 21, Vilnius')
  })
  it('turns a bare address into street + number, city', () => {
    expect(shortName('12, Gedimino pr., Senamiestis, Vilnius, Vilniaus m. sav., 01103, Lietuva')).toBe('Gedimino pr. 12, Vilnius')
  })
  it('falls back to the first part', () => {
    expect(shortName('Kauno pilis, Papilio g., Kaunas, Lietuva', 'Kauno pilis')).toBe('Kauno pilis, Kaunas')
  })
})
