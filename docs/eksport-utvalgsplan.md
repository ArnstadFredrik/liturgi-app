# Plan: tydeligere eksportutvalg (tri-state per ledd) + Eksportoversikt

Bakgrunn: hovedboksen per ledd i Eksport-modulen gjør to ting på en gang —
«leddet er med i eksporten» og «overskriften vises». Da brukeren fjernet preken
fra medarbeiderprogrammet (naturlig gest: hake bort hovedboksen), forsvant også
overskriften «Preken», som gjerne skulle hatt vært et programledd for
medarbeiderne. I tillegg er det i dag ingen plass som viser hva de ulike
profilene tar med, på ett sted.

## Dagens tilstand (fakta fra koden)

- Valgene lagres per profil i `o.eksportValg[profil][leddId]` (`true/false`),
  med undernøkler `:t` (innhold), `:i` (innledning), `:a` (avslutning),
  `:br` (bibelreferanse). Skriving: `sett()` (Eksport.svelte:663).
- Overskriften ligger hardt opp til hovedboksen: `it.__visOverskrift = it.enabled`
  i `klonMedValg()` (Eksport.svelte ~1020).
- Motoren støtter allerede «overskrift uten innhold»: `enabled = true` +
  `:t = false` → `__visInnhold = false` konsumeres i `buildOutline`
  (export.js:292), `buildPdfBase64` (:1283) og `byggSlidePlan` (:784/:804).
  UI-et har allerede «Innhold med/uten»-indikatorknapp i raden.
- Standardmarkering: `standardFor(profil, it)` (Eksport.svelte:946).
  Medarbeider = `!PREKEN_RE` — preken står som standard **helt** borte
  (overskrift og alt).

Sammendrag: funksjonaliteten finnes, men tilstanden «kun overskrift» er ikke
eksponert som hovedvalg — og hovedboksens naturlige gest («ta bort») gir det
minst ønsket resultat.

## Forslag 1 — tri-state hovedboks: Alt / Kun overskrift / Borte

### Tilstandsmodell (per ledd × profil)

| Verdi i `eksportValg[profil][id]` | Betydning | Blir i kopien |
|---|---|---|
| `true` | **Alt** — overskrift + innhold | `enabled=true`, `__visInnhold=true` |
| `'hode'` | **Kun overskrift** — overskriften er et programledd, innholdet ut | `enabled=true`, `__visInnhold=false` |
| `false` | **Helt borte** — verken overskrift eller innhold | `enabled=false` |

Undernøklene `:t/:i/:a/:br` uforandret i «Alt»-tilstanden (finfordeling).
«Kun overskrift» tilsvarer dagens `enabled + :t=false`, så Word/PDF/pptx-filene
trenger ingen endringer — bare `klonMedValg` må oversette verdien riktig:

```js
const v = lagret?.[it.id] ?? standardFor(profil, it);      // true | 'hode' | false
it.__kode = v === 'hode' ? 'hode' : (v ? 'alt' : 'borte');
it.enabled = it.__kode !== 'borte';
it.__visOverskrift = it.enabled;
it.__visInnhold = it.__kode === 'alt' && (lagret?.[it.id + ':t'] !== false);
```

NB: `erMed()`/`visHode()` i Eksport.svelte og `nokkel()`-lesere må tåle `'hode'`
(både sannhetslesing (med/ikke med) og eksplisitt tilstandslesing).

### Gestene i UI-et

- **Hovedboksen blir tri-state** (midtillstanden tegnes som en dempet/stripet
  boks, ikke som tomt):
  klikk på avmerket boks → **kun overskrift** (første klikk tar bort talen —
  riktig første reaksjon), klikk på kun-overskrift → **helt borte**, klikk på
  tom boks → **alt**. Tooltip forteller hvilken tilstand neste klikk gir.
- **Kontekstmeny** på leddraden (utvid `menyLedd`, i dag bare for Skjerm) med
  alle tre tilstandene merket, for hurtig direktevalg — og samme menymønster
  gjenbrukes av oversikten i punkt 2.
- Raden viser tilstanden som i dag: gråtone for «borte», navnet står alene
  for «kun overskrift» (ingen tekstblokk).

### Standard per profil

- **Medarbeider:** `standardFor` gir `'hode'` for `PREKEN_RE`-ledd (i stedet for
  `false`) — medarbeiderprogrammet får «Preken» som programoverskrift uten tale-
  teksten fra start. Dette er brukerens konkrete ønske, nå som standard.
- **Prest / egne profilter:** alt som i dag (alle ledd med).
- **Menighet / Skjerm:** uendrede regler (A/M-rollen, salmer/lesninger).
  Men: tri-state maskineriet er der også — menighetsprogrammet kan senere få
  «Preken = kun overskrift» som standard uten ny motor.

### Migrering (sikkerhet)

- Nytt flagg `o.eksportValgV3 = true` (samme mønster som `eksportInnstV2` i
  load-effekten; avslutt med markDirty()).
- Gammel boolsk verdi beholdes som den var: `true` forblir altså `true`,
  eksplisitt `false` forblir `false` = helt borte (ingen gammel atferdsendring).
- Har et gammelt dokument ledd som heller burde vært «kun overskrift», er det
  ett-klikks opprydding via hovedboksen — pluss «Følg standard»-kommandoen
  (høyreklikk i Eksportoversikt) som fjerner eksplisitte valg og faller tilbake
  til profilens standard.

## Forslag 2 — Eksportoversikt (undermodulen)

Ny visning `eksoversikt` («Eksportoversikt») i samme sidebar-gruppe som
Redigering/Oversikt/Salmer/Eksport — ny fil `src/lib/EksOversikt.svelte`,
registrert i `+page.svelte` (sidebar-gruppa ~linje 166). Den lister alle
ledda og hva de enkelte profilene tar med, i én skjerm:

### Oppbygning

- **Rader:** seksjonstopp (kolonnespennende) → ett ledd per rad, søskenrader i
  samme grid (Oversikt-modulens mønster). Leddnavnet som i Eksport-modulen
  (salmenr + tittel lagt på heading).
- **Kolonner: en per profil** (Prest, Medarbeider, Menighet, Skjerm + egne
  profiler; horisontal rulling ved mange).
- **Celle:** tilstand som ikon (kun mdi):
  - mdi-check → alt med
  - mdi-format-title → kun overskrift
  - tomt / svak prikk → helt borte
  - dempet ikon (ingen eksplisitt lagring) → «følger standard»
- **Klikk på celle sykler tilstanden** (alt → hode → borte → alt) via de samme
  valg-funksjonene — én felles kilde, en endring slår øyeblikkelig gjennom i
  forhåndsvisningen/eksporten.
- **Høyreklikk → «Følg standard»** — fjerner eksplisitt lagret verdi.
- **Deaktivert profil pr dokument** (`o.eksProfilerAv`): kolonneoverskrift med
  strikethrough og mørk cellebakgrunn (svarer til dagens `.prof-av`).
- **Kolonne-oppsummering:** antall alt/overskrift/borte (f.eks. «31 / 4 / 3»)
  under profilnavnet — rask lesing av forskjellene.
- **«Strømlinjeformet»-knapp** (øverst): fremhever (highlighter) leddene som
  avviker mellom profilene, så avvikene synes med én gang.

### Delt kode

For å overholde «visning = eksport, felles motor»-prinsippet flyttes
`standardFor`, `PREKEN_RE`/`LESNING_RE`, `erMed`- og valgskrivingen inn i
eksport.js (eller nytt `src/lib/eksport-valg.js`) som *begge* moduler importerer,
så oversikten aldri kan drive ut av Eksport-modulens tilstand.

### Responsivitet

Under 640 px gjør vi tabellen om til kort per ledd med profileraden under
(samme tilpassning som Oversikt-modulen fase D: tabell → kort, drawer).

## Implementeringsplan

| Trinn | Innhold | Test | Commit |
|---|---|---|---|
| 1 | Nytt `eksport-valg.js`: les/skriv, tri-state, `standardFor` flyttet inn, `eksportValgV3`-migrering i load-effekten; Eksport.svelte bruker dem | ny enhetstest: `eksport-valg.test.mjs` (tri-state + migrering av gamle bool) | 1 |
| 2 | `klonMedValg`: oversetting av 'hode' → `enabled/__visInnhold/__visOverskrift`; Medarbeider-standard: preken `'hode'` | utvid `data.test.mjs`/ny klon-test: kun-overskrift-ledd viser heading uten innhold i buildOutline + buildPdfBase64 + byggSlidePlan | 2 |
| 3 | UI: tri-state hovedboks (stil + tooltip), utvid kontekstmeny, fargetilstander | svelte-check + test:royk (CDP-klikk) | 3 |
| 4 | `EksOversikt.svelte` + sidebar-punkt + app.css-scope `#eksoversikt` | enhetstest av cellelesing; royktest utvides med oversikten | 4 |
| 5 | Bygg + installasjon, byggnr-bump, push | full kjøring (npm test, test:royk, build) | per trinn |

Estimert kodeendring: `eksport-valg.js` (ny, ~120 linjer), Eksport.svelte
(-30/+15 netto), `EksOversikt.svelte` (~250 linjer), +page.svelte og app.css små.

## Åpne spørsmål til brukeren

1. Skal **Menighet** (og Skjerm) også ha «preken = kun overskrift» som standard,
   eller bare Medarbeider? (Foreslår: bare Medarbeider i første omgang —
   resten kan aktiveres uten motorarbeid.)
2. I Menighet/Skjerm-programmene: er «overskrift uten innhold» ønskelig der
   også (f.eks. «Preken» som programledd), eller skal de fortsatt ha «helt borte»
   som gest (som i dag)?
