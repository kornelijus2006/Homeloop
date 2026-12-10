import type { Backend, NewMember } from './backend'
import { both, L } from './i18n'
import { parentSpots, pickupPlaces } from './places'

// Last known positions for the sample family, so the map isn't empty before real phones join.
const at = (p: { lat: number; lng: number; name: string }, minAgo = 3) => ({
  lat: p.lat,
  lng: p.lng,
  loc_label: p.name,
  loc_at: new Date(Date.now() - minAgo * 60_000).toISOString(),
  accuracy: 20,
})

/** Names of the sample family in the phone's language. */
const names = () => ({
  mom: L('Mama', 'Mom'),
  dad: L('Tėtis', 'Dad'),
  gran: L('Senelė', 'Grandma'),
  ema: L('Ema', 'Emma'),
  lukas: L('Lukas', 'Luke'),
  gabija: L('Gabija', 'Gabby'),
})

/** A fictional sample family, so the app can be tried without typing anything. */
export function sampleMembers(): NewMember[] {
  const n = names()
  const spots = parentSpots()
  const places = pickupPlaces()
  return [
    { name: n.mom, role: 'parent', color: '#e4572e', ...at(spots[0], 2) },
    { name: n.dad, role: 'parent', color: '#2f5fd0', ...at(spots[4], 6) },
    { name: n.gran, role: 'parent', color: '#7a4fb8', ...at(spots[1], 12) },
    { name: n.ema, role: 'child', color: '#d63c78', points: 85, ...at(places[0], 4) },
    { name: n.lukas, role: 'child', color: '#12907c', points: 120, ...at({ ...places[0], lat: 54.7091, lng: 25.3004 }, 1) },
    { name: n.gabija, role: 'child', color: '#d98a00', points: 40, ...at(places[2], 5) },
  ]
}

export async function seedSampleFamily(backend: Backend, familyId: string, now: number) {
  const n = names()
  const places = pickupPlaces()
  const members = await backend.addMembers(familyId, sampleMembers())
  const by = (name: string) => members.find((m) => m.name === name)!
  const roundTo5 = (t: number) => Math.ceil(t / 300_000) * 300_000

  const art = places[2]
  await backend.addPickup(familyId, {
    child_id: by(n.gabija).id,
    place_name: art.name,
    place_lat: art.lat,
    place_lng: art.lng,
    pickup_at: new Date(roundTo5(now + 75 * 60_000)).toISOString(),
  })
  const court = places[1]
  await backend.addPickup(familyId, {
    child_id: by(n.lukas).id,
    place_name: court.name,
    place_lat: court.lat,
    place_lng: court.lng,
    pickup_at: new Date(roundTo5(now + 4 * 60 * 60_000)).toISOString(),
    status: 'claimed',
    claimed_by: by(n.gran).id,
    claimed_at: new Date(now - 60 * 60_000).toISOString(),
  })
  await backend.addChore(familyId, { title: L('Išnešti šiukšles', 'Take out the trash'), points: 5, repeat: 'daily', assignee: by(n.lukas).id })
  await backend.addChore(familyId, { title: L('Susitvarkyti kambarį', 'Tidy your room'), points: 10, repeat: 'weekly', assignee: by(n.gabija).id })
  await backend.addChore(familyId, { title: L('Išplauti indus', 'Do the dishes'), points: 5, repeat: 'daily' })
  await backend.addChore(familyId, { title: L('Išsiurbti svetainę', 'Vacuum the living room'), points: 10, repeat: 'weekly' })
  await backend.addChore(familyId, { title: L('Palaistyti gėles', 'Water the plants'), points: 5, repeat: 'weekly' })
  await backend.addChore(familyId, { title: L('Sumokėti už internetą', 'Pay the internet bill'), points: 5, repeat: 'none', assignee: by(n.dad).id })
  const day = (offsetDays: number, h: number, m = 0) => {
    const d = new Date(now)
    d.setDate(d.getDate() + offsetDays)
    d.setHours(h, m, 0, 0)
    return d.toISOString()
  }
  const saturday = (6 - new Date(now).getDay() + 7) % 7 || 7
  await backend.addEvent(familyId, { title: L('Krepšinio rungtynės', 'Basketball game'), starts_at: day(0, 18), duration_min: 90, member_ids: [by(n.lukas).id], created_by: by(n.mom).id })
  await backend.addEvent(familyId, { title: L('Šeimos vakarienė', 'Family dinner'), starts_at: day(0, 19, 30), duration_min: 60, member_ids: [], created_by: by(n.mom).id })
  await backend.addEvent(familyId, { title: L('Odontologas', 'Dentist'), starts_at: day(1, 10), duration_min: 30, member_ids: [by(n.gabija).id, by(n.mom).id], created_by: by(n.mom).id })
  await backend.addEvent(familyId, { title: L('Emos tėvų susirinkimas', "Emma's parent-teacher meeting"), starts_at: day(2, 17, 30), duration_min: 60, member_ids: [by(n.dad).id], created_by: by(n.dad).id })
  await backend.addEvent(familyId, { title: L('Senelės gimtadienis', "Grandma's birthday"), starts_at: day(saturday, 14), duration_min: 180, member_ids: [], created_by: by(n.gran).id })
  await backend.addNote(familyId, { text: L('Penktadienį Gabijos ekskursija – įdėti 10 € ir sumuštinį', "Gabby's school trip on Friday: pack €10 and a sandwich"), color: '#ffd84d', author: by(n.mom).id })
  await backend.addNote(familyId, { text: L('Kas suvalgė paskutinį jogurtą?', 'Who ate the last yogurt?'), color: '#ffb3c7', author: by(n.dad).id })
  await backend.addNote(familyId, { text: 'Wi-Fi: Homeloop-5G', color: '#b8ecd7', author: by(n.ema).id })
  for (const item of L('Pienas|Duona|Obuoliai', 'Milk|Bread|Apples').split('|')) {
    await backend.addItem(familyId, item, by(n.mom).id)
  }
  await backend.log(familyId, 'info', both('Šeima sukurta. Pakvieskite kitus su šeimos kodu.', 'Family created. Invite the others with the family code.'))
  return members
}
