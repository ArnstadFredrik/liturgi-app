# Kommandosenteret — plan for utvidelse

Mål: «det meste» i appen skal kunne gjøres fra kommandosenteret (⌘K), inkludert
kommandoer som åpner undermenyer/underutvalg, og dynamiske lister som f.eks.
**sist brukte filer** man kan søke i.

## Levert (fc68246, 2026-12-02)

- **Fase 1:** «Åpne sist brukte …» (⇧⌘O, også i Fil-menyen) + «Sist brukte:
  fjern fra lista …»; søkbare rader fra `app.recentServices`; fallback til
  `app.åpneTjenester` uten Electron.
- **Fase 2:** Underutvalg-API (`under()` + nivå-stack, brødsmuler, Esc popper):
  «EksPort: innstillinger/profil/Eksporter til …» (samme eks-kommandoene, ✓/●-tilstand), «Gå til visning …», «Innstillinger: åpne fanen …».
- **Fase 3:** «Nytt dokument fra mal …» (favoritter først, Ny-gudtjeneste-
  modal forhåndsvalgt via preserve.tplId), «Gå til ledd …» (seksjon → ledd via
  `__gaaTilLedd`/`__gaaTilSec`).
- Ren logikk i `src/lib/kommandosenter.js` (søk/etiketter/stack) + 6
  enhetstester; røyktest 5b (⌘K → underutvalg → esc-pop × 2).

## Status i dag (per plan-tidspunktet)## Status i dag

`src/lib/Kommandopalett.svelte` (⌘K):

- **~33 flate kommandoer** speilet fra mac-menyen (`kjorMenyId` i
  `fileio.svelte.js`): Fil (ny/åpne/lagre/lukk/åpne-mappe), Gå til
  (hjem/maler/bibliotek/kirkeåret/innstillinger), Gudstjeneste
  (salmeoversikt/eksport/leddinnhold/koblet visning/hent bibeltekster/notat­vindu),
  Eksport-valgene (taller, format, kolonner, marger, avstand …), Visning
  (sidemeny, dokumentpanel, tema), Hjelp (brukerhåndbok).
- Søk = delstreng i «navn + kategori». Ingen dynamiske entries, ingen
  undermenyer, ingen kontekst (f.eks. «gå til ledd»).
- **Utnyttet hake:** `apenMed(forhand)` + `onapen-palett`-hendelsen finnes
  allerede — paletten kan åpnes forhåndsfylt (brukbar for underutvalg og
  vim-modusens «:»).

### Hva som IKKE kan gjøres fra paletten i dag

| Mulighet | Finnes i appen? | Paletten? |
| --- | --- | --- |
| Åpne sist brukte fil (søk i lista) | **Ja** — `app.recentServices`, IPC `listRecent`/`touchRecent`/`removeRecent` (SQLite) | Nei |
| Fjerne fil fra siste-brukt-lista | Ja (IPC `removeRecent`) | Nei |
| Gå til et ledd/seksjon i dokumentet | Ja (`gotoLedd`/`gotoSec` i `+page.svelte`, TOC) | Nei |
| Nytt dokument fra mal (søk blant malene) | Ja (BUILTIN_TEMPLATES, `malFavoritter`) | Nei |
| Kjøre en eksport (Word/PDF/PPTX/Skjerm) | Ja (`eksporterProfil`, `eksporterAlle` i `Eksport.svelte`) | Nei |
| Bytte eksport-profil (Prest/Menighet/Medarbeider/Skjerm) | Ja (`valgProfil`/`byttProfil`) | Bare skjulte `eks:*`-brytere |
| Visninger uten snarvei (Oversikt, Salmer, Maldeler, Eksoversikt) | Ja (`app.visning`) | Nei |
| Forberedelse-modul + mappe | Ja (`forb-modul`/`forb-apne-mappe`) | Nei |
| Innstillingenes underfaner direkte | Ja (`app.innFane`) | Nei |
| Salmeoversikt-kor/søk | Delvis | Nei |
| Redigeringsoperasjoner på ledd (flytt, valgfri tri-state) | Ja (kontekstmeny) | Nei (krever valgt ledd) |

## Arkitektur: tre nivåer

Utvid `kommandoer`-arrayet til en manifest med tre typesiter:

```
{ id, navn, kategori, taster?, enabled?, kjor? }              // som i dag
{ …, under: () => Liste }                                     // underutvalg (nested)
{ …, dynamisk: () => Liste }                                  // dynamiske entries
```

- `under`/`dynamisk` er Lazy — bare kalt når menyen åpnes/tastes på.
- Enter på et element med `under`/`dynamisk` **pusher et nivå** (stack): paletten
  viser ny søkeliste, overskrift = foreldrenes navn, Esc popper ett nivå
  (Esc på roten lukker). ⌘↩/Tab = «inn i underlisten» uten å kjøre.
- Søket (`q`) filteret innenfor gjeldende nivå. Ved endring av nivå nullstilles
  det første tekstens scope-prefix («Åpne sist brukte»asjon).
- Dynamiske entries får `kategori` = foreldrenavnet, så de kan åpnes flat
  også (nappe søk: bare flat «sist brukte»-referanser listen ved tom search).

## Fase 1 — Sist brukte (lever først)

1. **«Åpne sist brukte …»** (kategori Fil, snarvei `⇧⌘O`): dynamisk barnliste
   fra `app.recentServices` (allerede lastet i `store.svelte.js`; kall
   `refreshRecentServices()` ved åpning for ferskhet). Søk i filnavn.
   Enter åpner kopien av `.liturgi`-fila som vanlig (`åpneFraPath`-flyten i
   `fileio.svelte.js` — **test-instanser skal åpne kopier, aldri originalen**).
2. Kontekst-handlinger per rad: «Fjern fra lista» (`removeRecent`) via
   ⌫ eller en egen «Vedlikehold lista …»-undermeny.
3. `refreshRecentServices()` kalles allerede ved hjem-åpning; legg til kall
   når paletten åpnes.
4. Fallback uten Electron (`!isElectron`): vis `app.åpneTjenester` (denne
   øktens åpne gjenstander) i stedet, merket «denne økten».

Test: ny enhetstest for filteret + røyktestholder: ⌘K → skriv «gyland» →
Enter → fila åpnes i editor.

## Fase 2 — Underutvalg for eksisterende kommandofamilier

Konsolidér i dag flate Eksport-valg (13 entries) til ét underutvalg:

- **«Eksport: innstillinger …»** — under-nivå med format/kolonner/marger/
  avstand/justering/leddtitler/tittelslide/lys bakgrunn (samme `eks:*`-id-er,
  sjekkbokskassa-tilstand i radnavnet: «✓ A4», «A5»).
- **«Eksport: profil …»** — under-nivå: Prest / Medarbeider / Menighet / Skjerm
  (`byttProfil`) + «Eksporter til …» (under-nivå med Word/PDF/PPTX/Skjerm/
  alle-profiler → `eksporterProfil(p)`/`eksporterAlle` eksponert via
  `window.__eksRun`-hook i Eksport.svelte, samme mønster som `__eksMeny`).
- **«Innstillinger: åpne fanen …»** — under-nivå som setter `app.visning =
  'innstillinger'` + `app.innFane` til valgt undermodul.
- **«Gå til visning …»** — under-nivå med alle visning-verdier
  (oversikt/salmer/eksoversikt/maldeler/editor/eksport/hjem/handbok).

Snarveier beholdes på rotnivå (⌘E osv. som i dag).

## Fase 3 — Kontekstkommandoer (dokumentet)

- **«Gå til ledd …»**: dynamisk liste over seksjoner + ledd i det åpne
  dokumentet (samme `linjeTekst()`-label som TOC). Kjør = eksponér
  `window.__gaaTilLedd(si, it)` fra `+page.svelte` (mønsteret er likt
  `__eksTilLedd`). I eksportmodulen lander rullet i forhvisningen — som i dag.
- **«Gå til seksjon …»** — samme, per seksjon.
- **«Nytt dokument fra mal …»** — dynamisk: mal-favoritter først, så
  BUILTIN_TEMPLATES søkbare; Enter = åpne ny gudstjeneste fra malen direkte
  (samelogikk som mal-modulen klikker).
- **«Salme: søk i salmeoversikten …»** — dynamisk søk i salmelista ( feeder
  Salmer-modulen). Kommer i fase 3.5.
- Valegt ledd-sjø-meta: «kopier ledd», «flytt ledd opp/ned», «valgfri
  tri-state» — visible bare når ett ledd er aktivt (app.kontekstLedd exemple)
  — fas 4.

## Fase 4 — Menykonsolidering (valgfri, ambisiøøs)

I dag finnes samme menyhendelse i to kilder: `byggMeny` i `electron/main.cjs`
og `kommandoer` i paletten (neste `klikkMenyValg`). Alternativ: eneste
kilde-av-truth = manifest i renderer (`kommandoer.js`), med auto-sporing av
native menu-bygg (H-mm: main.cjs må også kjenne ids; ipcMain kan
ta imot manifest (rullerende dynamiske) ved åpens). Automatiserer
speilingen — kommando lagt til i paletten vises også i mac-menyn og
omvendt. Ikke blokerende; ta når fase 1–3 er stabile.

## Nettsaker/HMS

- Ingen passord-/login-operator i paletten (salme-profilen logges ut via
  Innstillinger, skriv aldri brukernavn/passord inn i palettfeltet).
- Alt som åpner filer skal respektere kopi-regelen (test-instanser åpner
  KOPI i /tmp, aldri originalen).

## Faseplan (fase 4 gjenstår — valgfri meny-konsolidering)

| Fase | Leveranse | Fil(er) | Test |
| --- | --- | --- | --- |
| 1 | Åpne sist brukte (+ fjern fra lista) | `Kommandopalett.svelte`, `fileio.svelte.js` | ny røyktestcase: ⌘K → sist brukte → Enter → fil åpnes |
| 2 | Underutvalg + dynamisk-liste-API | `Kommandopalett.svelte` | enhetstest: nesting + søke-scope |
| 3 | Gå til ledd/seksjon, nytt-fra-mal, eksport-profil | `Kommandopalett.svelte`, `+page.svelte`, `Eksport.svelte` | røyktest: ledd-jump + eksport-run |
| 4 | Manifest-konsolidering | `electron/main.cjs`, ny `kommandosenter.js` | oppstartstest: meny-id-er lik paletten |
