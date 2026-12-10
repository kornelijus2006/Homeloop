# Homeloop

**Visa šeima vienoje programėlėje.** Homeloop yra šeimos arba poros programėlė: bendras pirkinių sąrašas, namų darbai su taškais ir vaikų paėmimai iš mokyklos ar būrelių. Visi telefonai sinchronizuojasi realiu laiku.

Skirtumas nuo kitų šeimos programėlių: Homeloop ne tik saugo sąrašus, bet ir pats organizuoja.

- **Kas paims?** Jei paėmimo niekas neprisiėmė likus valandai, Homeloop pats klausia arčiausiai esančio suaugusiojo. Atsako „Negaliu“ arba neatsako per 10 min. → klausia kito pagal atstumą. Niekas negali → aliarmas visiems.
- **Teisingas darbų paskirstymas.** Neprisiimtus darbus Homeloop paskirsto tam, kas tuo metu turi mažiausiai darbų.

Sukurta IT109 perlaikymui (Unfair Weekend taisyklės), 2026-12-10 – 2026-12-15.

## Pagrindinis srautas: kas paims

1. Suaugęs prideda paėmimą: kas, iš kur, kada.
2. Bet kuris suaugęs gali paspausti **„Aš paimsiu“**.
3. Likus 60 min., jei niekas neprisiėmė, artimiausias suaugęs gauna klausimą „Ar gali paimti Gabiją?“ su atstumu ir kelionės laiku.
4. „Negaliu“ arba 10 min. tylos → klausiamas kitas pagal atstumą.
5. Visi atsisakė → aliarmas visiems: „Niekas nepaims Gabijos!“
6. Vaikai mato tik savo paėmimus: kas juos paims.

Logika: `src/lib/escalation.ts` (paėmimai) ir `src/lib/chores.ts` (darbai). Abi grynai funkcinės ir padengtos testais.

## Privatumas

- Vaikų vieta **niekada** nesekama.
- Suaugęs pats pasirenka, ar dalintis vieta (tikra GPS vieta, apytikslė vieta iš sąrašo arba „Nesidalinu“). Ji naudojama tik nuspręsti, ko klausti pirmiausia.
- Kiekvienas telefonas prisijungia anonimiškai; duomenų bazės eilutės lygio saugumas (RLS) leidžia matyti tik tos šeimos duomenis, prie kurios prisijungta su šeimos kodu (`supabase/schema.sql`).
- Demonstracijoje naudojami tik išgalvoti šeimos nariai.

## Paleidimas

```bash
npm install
npm run dev          # be Supabase: duomenys tik šioje naršyklėje (sinchronizuojasi tarp skirtukų)
npm test             # logikos testai
python3 tests/e2e_two_phones.py   # du „telefonai“ naršyklėje: sinchronizacija ir klausimų eilė
```

Su tikra sinchronizacija tarp telefonų:

1. Supabase projekte paleiskite `supabase/schema.sql` (SQL Editor).
2. Authentication → Sign In / Providers → įjunkite **Anonymous sign-ins**.
3. Sukurkite `.env.production` (ir/ar `.env.local`):
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=...
   ```
   Anon raktas skirtas naršyklei; ką juo galima pasiekti, riboja RLS.

Adresas su `?local` visada naudoja vietinį režimą.

## Technologijos

React + TypeScript + Vite, Supabase (Postgres, Realtime, anoniminė autentifikacija), Vitest, Playwright. Talpinama GitHub Pages.

## Ankstesnis darbas

Iki 2026-12-10 08:00 buvo tik idėja ir interaktyvus vizualinis eskizas („Kartu“ prototipas), sukurtas kaip idėjos iliustracija. Šio repozitorijos kodas parašytas nuo nulio nuo 2026-12-10 08:00.
