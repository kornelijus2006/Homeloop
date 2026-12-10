import { L } from './i18n'

// Sample places in Vilnius for the demo family. Names are generic; no real person is tied to them.
export interface Place {
  name: string
  lat: number
  lng: number
}

/** A pickup place: an address with coordinates, or just words everyone in the family understands. */
export interface PickupPlace {
  name: string
  lat: number | null
  lng: number | null
}

// Functions, not constants, so the names follow the phone's language.
export const pickupPlaces = (): Place[] => [
  { name: L('Mokykla (Žirmūnai)', 'School (Žirmūnai)'), lat: 54.7085, lng: 25.2995 },
  { name: L('Krepšinio treniruotė (Šeškinė)', 'Basketball practice (Šeškinė)'), lat: 54.7166, lng: 25.247 },
  { name: L('Dailės būrelis (Senamiestis)', 'Art class (Old Town)'), lat: 54.682, lng: 25.287 },
  { name: L('Darželis (Antakalnis)', 'Kindergarten (Antakalnis)'), lat: 54.6995, lng: 25.316 },
  { name: L('Baseinas (Lazdynai)', 'Swimming pool (Lazdynai)'), lat: 54.6702, lng: 25.2075 },
]

export const parentSpots = (): Place[] => [
  { name: L('Darbe (Naujamiestis)', 'At work (Naujamiestis)'), lat: 54.679, lng: 25.265 },
  { name: L('Namuose (Pašilaičiai)', 'At home (Pašilaičiai)'), lat: 54.732, lng: 25.228 },
  { name: L('Prekybos centre (Ozas)', 'At the mall (Ozas)'), lat: 54.7105, lng: 25.2763 },
  { name: L('Senamiestyje', 'In the Old Town'), lat: 54.6835, lng: 25.2885 },
  { name: L('Kaune (komandiruotė)', 'In Kaunas (work trip)'), lat: 54.8985, lng: 23.9036 },
]
