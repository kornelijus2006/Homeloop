import type { Backend, NewMember } from './backend'
import { PARENT_SPOTS, PICKUP_PLACES } from './places'

// Last known positions for the sample family, so the map isn't empty before real phones join.
const at = (p: { lat: number; lng: number; name: string }, minAgo = 3) => ({
  lat: p.lat,
  lng: p.lng,
  loc_label: p.name,
  loc_at: new Date(Date.now() - minAgo * 60_000).toISOString(),
  accuracy: 20,
})

/** A fictional sample family, so the app can be tried without typing anything. */
export const SAMPLE_MEMBERS: NewMember[] = [
  { name: 'Mama', role: 'parent', color: '#e4572e', ...at(PARENT_SPOTS[0], 2) },
  { name: 'Tėtis', role: 'parent', color: '#2f5fd0', ...at(PARENT_SPOTS[4], 6) },
  { name: 'Senelė', role: 'parent', color: '#7a4fb8', ...at(PARENT_SPOTS[1], 12) },
  { name: 'Ema', role: 'child', color: '#d63c78', points: 85, ...at(PICKUP_PLACES[0], 4) },
  { name: 'Lukas', role: 'child', color: '#12907c', points: 120, ...at({ ...PICKUP_PLACES[0], lat: 54.7091, lng: 25.3004 }, 1) },
  { name: 'Gabija', role: 'child', color: '#d98a00', points: 40, ...at(PICKUP_PLACES[2], 5) },
]

export async function seedSampleFamily(backend: Backend, familyId: string, now: number) {
  const members = await backend.addMembers(familyId, SAMPLE_MEMBERS)
  const by = (n: string) => members.find((m) => m.name === n)!
  const roundTo5 = (t: number) => Math.ceil(t / 300_000) * 300_000

  const art = PICKUP_PLACES[2]
  await backend.addPickup(familyId, {
    child_id: by('Gabija').id,
    place_name: art.name,
    place_lat: art.lat,
    place_lng: art.lng,
    pickup_at: new Date(roundTo5(now + 75 * 60_000)).toISOString(),
  })
  const court = PICKUP_PLACES[1]
  await backend.addPickup(familyId, {
    child_id: by('Lukas').id,
    place_name: court.name,
    place_lat: court.lat,
    place_lng: court.lng,
    pickup_at: new Date(roundTo5(now + 4 * 60 * 60_000)).toISOString(),
    status: 'claimed',
    claimed_by: by('Senelė').id,
    claimed_at: new Date(now - 60 * 60_000).toISOString(),
  })
  await backend.addChore(familyId, { title: 'Išnešti šiukšles', points: 5, repeat: 'daily', assignee: by('Lukas').id })
  await backend.addChore(familyId, { title: 'Susitvarkyti kambarį', points: 10, repeat: 'weekly', assignee: by('Gabija').id })
  await backend.addChore(familyId, { title: 'Išplauti indus', points: 5, repeat: 'daily' })
  await backend.addChore(familyId, { title: 'Išsiurbti svetainę', points: 10, repeat: 'weekly' })
  await backend.addChore(familyId, { title: 'Palaistyti gėles', points: 5, repeat: 'weekly' })
  await backend.addChore(familyId, { title: 'Sumokėti už internetą', points: 5, repeat: 'none', assignee: by('Tėtis').id })
  const day = (offsetDays: number, h: number, m = 0) => {
    const d = new Date(now)
    d.setDate(d.getDate() + offsetDays)
    d.setHours(h, m, 0, 0)
    return d.toISOString()
  }
  const saturday = (6 - new Date(now).getDay() + 7) % 7 || 7
  await backend.addEvent(familyId, { title: 'Krepšinio rungtynės', starts_at: day(0, 18), duration_min: 90, member_ids: [by('Lukas').id], created_by: by('Mama').id })
  await backend.addEvent(familyId, { title: 'Šeimos vakarienė', starts_at: day(0, 19, 30), duration_min: 60, member_ids: [], created_by: by('Mama').id })
  await backend.addEvent(familyId, { title: 'Odontologas', starts_at: day(1, 10), duration_min: 30, member_ids: [by('Gabija').id, by('Mama').id], created_by: by('Mama').id })
  await backend.addEvent(familyId, { title: 'Emos tėvų susirinkimas', starts_at: day(2, 17, 30), duration_min: 60, member_ids: [by('Tėtis').id], created_by: by('Tėtis').id })
  await backend.addEvent(familyId, { title: 'Senelės gimtadienis', starts_at: day(saturday, 14), duration_min: 180, member_ids: [], created_by: by('Senelė').id })
  await backend.addNote(familyId, { text: 'Penktadienį Gabijos ekskursija – įdėti 10 € ir sumuštinį', color: '#ffd84d', author: by('Mama').id })
  await backend.addNote(familyId, { text: 'Kas suvalgė paskutinį jogurtą?', color: '#ffb3c7', author: by('Tėtis').id })
  await backend.addNote(familyId, { text: 'Wi-Fi: Homeloop-5G', color: '#b8ecd7', author: by('Ema').id })
  for (const name of ['Pienas', 'Duona', 'Obuoliai']) {
    await backend.addItem(familyId, name, by('Mama').id)
  }
  await backend.log(familyId, 'info', 'Šeima sukurta. Pakvieskite kitus su šeimos kodu.')
  return members
}
