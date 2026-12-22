---
title: Vakten underhålls i två kopior
status: done
tags: [tooling, ci]
updated: 2026-12-22
---

## Goal
Vaktens **regelverk** ska finnas på ett ställe och nå de andra repona genom generering,
som allt annat verktyget skickar vidare. Instansens `SERVED`-karta ska däremot stå kvar
i varje repo och skrivas för hand — den är påståendet om vad just den instansen
publicerar, och två instanser som serverar olika filer *ska* ha olika kartor.

Klart när regelverket har en enda källa och sajtens kopia av det är genererad. **Inte**
när `check-bundle.mjs` finns i ett exemplar: en sådan läsning skriver över sajtens
konfiguration, vilket är precis den halva som måste skilja sig.

## Research

Filen finns i **tre exemplar**, och bara ett av dem är skrivet på rätt sätt:

| var | hur den kom dit |
|---|---|
| `tor2dbear/roadmap` | skriven — originalet |
| `tor2dbear/etapp` | **genererad** av `export-product.mjs` |
| `tor2dbear/etapp-site` | **skriven för hand**, hållen lika med originalet av någon som minns |

Den tredje raden är problemet. Produkten får sin kopia gratis vid varje spegling; sajten
får sin genom att en människa kopierar rätt.

### Att de glider isär är mätt, inte befarat

Det har redan hänt en gång. Kopian i sajten hade en bugg som originalet aldrig kunde
visa (2026-08-29): mönstret matchades segment för segment, så `demo/data/build.mjs`
jämfördes mot `demo`, `data` och `build.mjs` var för sig och matchade inget. Inget
mönster i roadmaps egen `.assetsignore` har ett snedstreck, så dess kontroller kunde
inte se felet.

Och en gång till, åt andra hållet (2026-08-31): `auditBundle()` krävde att roten slutade
med snedstreck, upptäckt i sajten och lagad i **båda** — för hand, i två commits, i två
repon, i samma session.

### Det avgörande fyndet: bara halva filen ska delas

En diff mellan de två skrivna kopiorna:

```
167 rader vardera
 20 rader skiljer
 20 av 20 är antingen en kommentar eller SERVED-kartan
```

**Regelverket är identiskt tecken för tecken.** Mönstermatcharen, git-läsningen,
katalogvandringen, rapporteringen — allt.

Filen är alltså redan två saker som råkat hamna i samma fil:

- **~140 rader regelverk** som ska vara lika överallt, och som är det idag av tur
- **~10 rader `SERVED`** som *ska* skilja sig, och som är hela poängen: roadmap serverar
  `app.js` och `data/`, sajten serverar `demo/`

Det gör den gamla frågan — *"duplicera eller hämta filen?"* — fel ställd. Det är inte
filen som ska delas, det är dess ena hälft.

### Skiss

- Regelverket till `scripts/lib/bundle-guard.mjs`.
- `check-bundle.mjs` krymper till `SERVED` plus ett anrop — den korta filen är
  instansens påstående om vad den publicerar, vilket är precis vad den bör vara.
- Lägg regelverket i `sync-product.yml`:s spegling till `etapp-site`, bredvid `app.js`
  och `styles.css`. Då blir kopian **genererad i stället för underhållen** — drift blir
  omöjlig av konstruktion, inte upptäckt av en kontroll.
- Produkten får det gratis: `export-product.mjs` kopierar redan hela `scripts/lib/`.

Det är samma lösning demodatan just fick, av samma skäl. Att *hämta* filen över nätet
vid bygget vore däremot fel form för en vakt — ett beroende som kan fallera, i det enda
som står mellan repot och en publicering.

## Open questions
- Kostar det läsbarhet? Den som öppnar `check-bundle.mjs` i sajten ser femton rader och
  måste leta upp resten. Vinsten är att den inte längre kan ha fel; förlusten är att den
  inte längre förklarar sig själv på plats. En kommentar som pekar på originalet räcker
  troligen, men det är en gissning.
- Ska `SERVED` valideras mot repots faktiska träd vid bygget? En regel som inte matchar
  någon fil är antingen inaktuell eller ett tecken på att en fil försvunnit — men filens
  egen kommentar säger att inget i `SERVED` *måste* finnas (en instans utan `_headers`
  är inte trasig). Sajtens nya svit kollar det för sitt eget repo; frågan är om det hör
  hemma i vakten själv.

## Outcome

**2026-12-22.** The guard is two files.

- **`scripts/lib/bundle-guard.mjs`** is the rulebook: the matcher, the walk, the three readings
  and the report. There is one copy, in this repo. It reaches tor2dbear/etapp with `scripts/lib/`
  and tor2dbear/etapp-site through the mirror, beside the demo.
- **`scripts/check-bundle.mjs`** in each repo is that repo's `SERVED` map and a call into the
  rules: `bundleGuard(SERVED)` and `runGuard(import.meta.url, guard)`. What a repo publishes is
  its own statement, so the map stays in that repo.

Delivered in two PRs:

- **#91 (this repo).** The split, the mirror copy, and tests that the map imports only the rules
  and the rules hold no `SERVED`.
- **tor2dbear/etapp-site#16.** The site switched to the mirrored rulebook. Its test holds that
  `check-bundle.mjs` defines no rules itself. Its AGENTS.md now says the rules are reviewed here,
  security review included.

The mirror now runs the site's guard and suite before it pushes (`produktspegeln-ar-obevakad`).
A change to the rules that would break the site therefore stops there and does not land.

