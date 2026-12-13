import { describe, expect, it } from 'vitest'
import { csvItems, markDuplicates, splitItems } from './listParse'

describe('splitItems', () => {
  it('reads a Viber message copied with its timestamp and sender', () => {
    const viber = '[13.12.2026 18:22] Mama: pienas, duona\n[13.12.2026 18:23] Mama: obuoliai 1 kg'
    expect(splitItems(viber)).toEqual(['Pienas', 'Duona', 'Obuoliai 1 kg'])
  })

  it('drops bullets, ticks and numbering', () => {
    expect(splitItems('- sviestas\n• kava\n1. arbata\n2) sūris\n☐ kiaušiniai\n✔ bananai\n- [ ] miltai')).toEqual([
      'Sviestas',
      'Kava',
      'Arbata',
      'Sūris',
      'Kiaušiniai',
      'Bananai',
      'Miltai',
    ])
  })

  it('splits on commas, semicolons and "ir", keeps quantities', () => {
    expect(splitItems('pomidorai 500 g; agurkai ir svogūnai, aliejus 1 l')).toEqual(['Pomidorai 500 g', 'Agurkai', 'Svogūnai', 'Aliejus 1 l'])
  })

  it('skips empty lines, repeats and lone numbers', () => {
    expect(splitItems('pienas\n\nPienas\n  \n12,50\n18:30\nduona')).toEqual(['Pienas', 'Duona'])
  })

  it('reads a WhatsApp copy too', () => {
    expect(splitItems('13.12.26, 18:22 - Tėtis: baterijos AA')).toEqual(['Baterijos AA'])
  })
})

describe('csvItems', () => {
  it('takes the first column and skips the header', () => {
    expect(csvItems('Prekė,Kiekis\nPienas,2\n"Sūris, fermentinis",1\nDuona,1')).toEqual(['Pienas', 'Sūris, fermentinis', 'Duona'])
  })
})

describe('markDuplicates', () => {
  it('marks what is already on the list, ignoring case and spaces', () => {
    expect(markDuplicates(['Pienas', 'Kava'], ['pienas '])).toEqual([
      { name: 'Pienas', duplicate: true },
      { name: 'Kava', duplicate: false },
    ])
  })
})
