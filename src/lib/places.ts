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

export const PICKUP_PLACES: Place[] = [
  { name: 'Mokykla (Žirmūnai)', lat: 54.7085, lng: 25.2995 },
  { name: 'Krepšinio treniruotė (Šeškinė)', lat: 54.7166, lng: 25.247 },
  { name: 'Dailės būrelis (Senamiestis)', lat: 54.682, lng: 25.287 },
  { name: 'Darželis (Antakalnis)', lat: 54.6995, lng: 25.316 },
  { name: 'Baseinas (Lazdynai)', lat: 54.6702, lng: 25.2075 },
]

export const PARENT_SPOTS: Place[] = [
  { name: 'Darbe (Naujamiestis)', lat: 54.679, lng: 25.265 },
  { name: 'Namuose (Pašilaičiai)', lat: 54.732, lng: 25.228 },
  { name: 'Prekybos centre (Ozas)', lat: 54.7105, lng: 25.2763 },
  { name: 'Senamiestyje', lat: 54.6835, lng: 25.2885 },
  { name: 'Kaune (komandiruotė)', lat: 54.8985, lng: 23.9036 },
]
