import type { Backend, NewMember } from './backend'
import { PARENT_SPOTS, PICKUP_PLACES } from './places'

const at = (spot: number) => ({
  lat: PARENT_SPOTS[spot].lat,
  lng: PARENT_SPOTS[spot].lng,
  loc_label: PARENT_SPOTS[spot].name,
  loc_at: new Date().toISOString(),
})

/** A fictional sample family, so the app can be tried without typing anything. */
export const SAMPLE_MEMBERS: NewMember[] = [
  { name: 'Mama', role: 'parent', color: '#e4572e', ...at(0) },
  { name: 'Tėtis', role: 'parent', color: '#2f5fd0', ...at(4) },
  { name: 'Senelė', role: 'parent', color: '#7a4fb8', ...at(1) },
  { name: 'Ema', role: 'child', color: '#d63c78' },
  { name: 'Lukas', role: 'child', color: '#12907c' },
  { name: 'Gabija', role: 'child', color: '#d98a00' },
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
  })
  await backend.addChore(familyId, { title: 'Išnešti šiukšles', points: 5, repeat: 'daily', assignee: by('Lukas').id })
  await backend.addChore(familyId, { title: 'Susitvarkyti kambarį', points: 10, repeat: 'weekly', assignee: by('Gabija').id })
  await backend.addChore(familyId, { title: 'Išplauti indus', points: 5, repeat: 'daily' })
  await backend.addChore(familyId, { title: 'Išsiurbti svetainę', points: 10, repeat: 'weekly' })
  await backend.addChore(familyId, { title: 'Palaistyti gėles', points: 5, repeat: 'weekly' })
  await backend.addChore(familyId, { title: 'Sumokėti už internetą', points: 5, repeat: 'none', assignee: by('Tėtis').id })
  for (const name of ['Pienas', 'Duona', 'Obuoliai']) {
    await backend.addItem(familyId, name, by('Mama').id)
  }
  await backend.log(familyId, 'info', 'Šeima sukurta. Pakvieskite kitus su šeimos kodu.')
  return members
}
