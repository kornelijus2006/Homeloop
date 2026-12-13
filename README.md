# Homeloop

**Visa šeima vienoje programėlėje.** Kalendorius, bendras pirkinių sąrašas, namų darbai su taškais ir kišenpinigiais, šaldytuvo lapeliai, gyvas „Kur visi“ žemėlapis ir vaikų paėmimai. Visi šeimos telefonai sinchronizuojasi realiu laiku.

**Išbandyti:** https://kornelijus2006.github.io/Homeloop/ (telefone galima pridėti į pradžios ekraną, tada atsidaro kaip programėlė)

Skirtumas nuo kitų šeimos programėlių: Homeloop ne tik saugo sąrašus, bet ir pats organizuoja.

- **Kas paims?** Jei paėmimo niekas neprisiėmė likus valandai, Homeloop paklausia arčiausiai esančio suaugusiojo. Prašymas ateina pranešimu net su užrakintu telefonu. „Negaliu“ arba 10 min. tylos → klausiamas kitas pagal atstumą. Niekas negali → aliarmas visiems. Sutikusiam primenama valandą prieš.
- **Teisingas darbų paskirstymas.** Neprisiimtus darbus Homeloop atiduoda tam, kas tuo metu turi mažiausiai darbų.


## Ką moka

| Dalis | Kaip veikia |
| --- | --- |
| Prisijungimas | Pirmas ekranas: Google arba el. pašto nuoroda. Tada „Sukurti šeimą“ arba „Turiu šeimos kodą“. Ta pačia paskyra kitame telefone iškart atsidaro ta pati šeima |
| Kas paims | Paėmimą prideda suaugęs bet kuriai dienai; vaikas gali pats paprašyti, kad jį paimtų. Paimti gali tik suaugę. Vieta – adresas iš paieškos arba tiesiog žodžiai („pas močiutę“): be adreso klausiami visi suaugę iš karto |
| Darbai | Tik suaugę prideda darbus. Vaiko „atlikta“ laukia tėvų patvirtinimo, tada skiriami taškai. 100 tšk. = 10 € (kursą keičia tėvai), vaikas prašo išmokos, tėvai pažymi „Išmokėjau“ |
| Pirkiniai | Bendras sąrašas, keičiasi gyvai visuose telefonuose; nupirkta prekė iškart dingsta visiems, lieka tik tai, ko dar reikia (netyčia paspaustą galima grąžinti). **Įklijuoti sąrašą**: tekstas iš Viber/WhatsApp ar TXT/CSV failas išskaidomas į prekes, pasikartojančios pažymimos. **Nuskaityti sąrašą**: popierinio sąrašo nuotrauka perskaitoma pačiame telefone (Tesseract, lietuvių kalba), nuotrauka niekur nesiunčiama. Prieš pridedant viską galima peržiūrėti ir pataisyti |
| Kalendorius, lapeliai | Bendri visai šeimai. Kiekvieną įvykį vienu paspaudimu galima įsidėti į savo Google kalendorių (be prieigos prie paskyros) |
| Kur visi | Gyva vieta žemėlapyje, kol programėlė atidaryta; saugoma tik paskutinė vieta |
| Pranešimai | Serveris kas minutę tikrina paėmimus ir siunčia Web Push pranešimus (iPhone – kai Homeloop pridėtas į pradžios ekraną) |
| Kalbos | Lietuvių ir anglų; kiekvienas telefonas renkasi savo. Šeimos įrašai rodomi skaitytojo kalba |

## Kaip tai veikia

- **Taisyklės vienoje vietoje.** Paėmimų logika `src/lib/escalation.ts` yra gryna funkcija: tie patys duomenys visada duoda tą patį sprendimą. Ją naudoja ir programėlė, ir serveris (`supabase/functions/tick`, sukompiliuota iš to paties failo).
- **Niekas neklausiama du kartus.** Kiekvienas paėmimas turi versijos numerį. Pakeitimas įrašomas tik jei versija nepasikeitė, todėl iš kelių telefonų ir serverio laimi tik vienas.
- **Serverio laikrodis.** `pg_cron` kas minutę kviečia funkciją `tick`. Ji klausia, pereina prie kito, kelia aliarmą, primena ir siunčia pranešimus. Pranešimų šifravimas (RFC 8291) ir parašas (VAPID, RFC 8292) parašyti su WebCrypto (`src/lib/webpush.ts`). Raktų porą serveris susikuria pats ir laiko lentelėje, kurios niekas kitas neskaito.
- **Duomenų apsauga.** Supabase eilučių lygio teisės (RLS): telefonas mato tik tos šeimos duomenis, kurios narys yra (`supabase/schema.sql`).

## Privatumas

- Saugoma tik **paskutinė** kiekvieno nario vieta, be judėjimo istorijos. Ją mato tik ta šeima.
- Vieta naudojama tik nuspręsti, ko klausti pirmiausia.
- Apribojimas: tinklapis negauna vietos, kai programėlė uždaryta. Sekimui fone reikėtų App Store programėlės (kitas žingsnis).
- Privatumo politika: [privacy.html](https://kornelijus2006.github.io/Homeloop/privacy.html).

## Kaip patikrinta

- **71 testas** (`npm test`): paėmimų taisyklės, darbai, kišenpinigiai, datos ir kalbos, prisijungimo klaidos, sąrašų skaidymas (Viber, sąrašai su punktais, CSV), Google kalendoriaus nuoroda, pranešimų šifravimas (patikrintas su etalonine `http_ece` ir `jose` bibliotekomis).
- **9 naršyklės testai** (`tests/e2e_*.py`, Playwright): du skirtukai elgiasi kaip du šeimos telefonai. Šeimos kūrimas ir prisijungimas su kodu, sinchronizacija, klausimų eilė, vieta be adreso, darbų patvirtinimas, kišenpinigiai, adresų paieška, anglų kalba, sąrašo įklijavimas ir popierinio sąrašo nuotraukos nuskaitymas.
- **Serverio testas** (`npm run test:tick`): funkcija `tick` su netikra duomenų baze ir pranešimų paslauga. Klausia arčiausio, po 10 min. kito, aliarmas, priminimas, kalba pagal telefoną, jokių dvigubų pranešimų.
- Kiekvienas `git push` paleidžia testus ir įkelia svetainę (GitHub Actions). Gyvai išbandyta telefone.

## Paleidimas

```bash
npm install
npm run dev          # be Supabase: duomenys tik šioje naršyklėje (sinchronizuojasi tarp skirtukų)
npm test
npm run test:tick
python3 tests/e2e_two_phones.py   # reikia veikiančio `npm run dev`
```

Su tikru serveriu:

1. Supabase projekte paleiskite `supabase/schema.sql` (SQL Editor).
2. Authentication → Providers: įjunkite Anonymous, Google (Client ID ir Secret iš Google Cloud) ir Email; URL Configuration: Site URL = svetainės adresas.
3. `npm run build:tick` ir įkelkite `supabase/functions/tick/dist.js` kaip Edge Function `tick`, išjungus JWT tikrinimą (ji atlieka tik tai, kas tuo metu turi įvykti).
4. `.env.production`:
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=...
   ```
   Anon raktas skirtas naršyklei; ką juo galima pasiekti, riboja RLS.

Adresas su `?local` visada naudoja vietinį režimą (be paskyrų).

## Technologijos

React + TypeScript + Vite, Leaflet + MapLibre (OpenFreeMap žemėlapiai), Nominatim adresų paieška, Tesseract.js (teksto atpažinimas telefone), Supabase (Postgres, RLS, Realtime, Auth, Edge Functions, pg_cron), Web Push, Vitest, Playwright. Talpinama GitHub Pages.

## AI naudojimas

Kodą rašiau su Claude kaip AI programavimo partneriu. Produkto sprendimai mano: pavadinimas, kalbos, taisyklės (tėvai tvirtina darbus, 100 tšk. = 10 €, vaikai gali prašyti paėmimo, bet paima tik suaugę, priminimas valandą prieš, vieta be adreso), prisijungimo eiga. Didžiausia rizika – kodas, kurio iki galo nesupranti, todėl pagrindinė logika yra mažuose, aiškiai aprašytuose failuose ir padengta testais.

## Ankstesnis darbas

Iki 2026-12-10 08:00 buvo tik idėja ir interaktyvus vizualinis eskizas („Kartu“ prototipas), sukurtas kaip idėjos iliustracija. Šios repozitorijos kodas parašytas nuo nulio nuo 2026-12-10 08:00.
