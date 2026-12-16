# Responsiv-plan: appen i ulike skjermstørrelser (nov 2026)

## Testmetode
Nett-bygget (npm run build) servert lokalt, åpnet i Chromium (Playwright)
med fire viewporter: Mobil 390x844, Electron-minstevindu 620x600, Nettbrett 834x1112, Desktop 1440x900. Skudd + JS-audit (elementer utenfor viewport
registrert automatisk). Testenes skriptfiler er flyttet til papirkurven.

## Fungerer allerede (beholdes)

- @media (max-width: 1080px): ikon-sidebar + stablede moduler + bibliotek master-over-detalj.
- @media (max-width: 1000px): sidebar 64 px ikonmodus.
- @media (max-width: 840px): venstre sidebar og høyre detaljpanel/toc-side blir uttrekk
  (fixed drawers), eksportverktøylinjen stables, salmerader stables.
- Modaler (Ny gudstjeneste) fungerer godt på alle størrelser.
- Kirkeåret og Malbiblioteket har egne småregler.

## Funn per størrelse (nov 2026)

### Mobil 390 - de konkrete manglene
1. INNHOLD UTE å KANTEN: i hjem-visningen står tekst og skillelinjer
   fra kant til kant (fullbleed) - ingen gutters.
2. DEL-SEC (slett-knappen i leddlinjen) stikker 33 px ut av skjermen
   (385-423 av 390) i Redigering.
3. OVERSIKTS-TABELLEN stikker ut: m-deler-bryter-celle 347-411 - tabellen
   er ikke mobile-såfe.
4. EKSPORTENS FORHåNDSVISNING (eks-side, PPT/PDF-layout) 36-411 - fast
   bredde, skalerer ikke.
5. TOC-SIDE (høyre uttrekk) mangler skrim/trykk-utenfor-lukk; fanene i
   menylinjen (Redigering/Oversikt/Salmer/Eksport) klippes når panelet er
   åpent og i smal visning.
6. SMÅ TRYKKFLATER: sidebar-toggle (~24 px, anbefalt 44 px), dra-håndtak.
7. DATO-FELTET viser US-format (11/29/2026) i enkelte miljøer
   (Chromium-locale med en-US) i stedet for nb-NO.

### Liten (Electron-minstevindu 620x600)
- Toc-side dekker ca 40 pct av bredden OVER redigeringsfeltet (drawer-
  regelen under 840 treffer), og innholdet bak er uleselig til panelet
  lukkes - ingen skrim/lukk-indikasjon.
- fanetekster avkortes; dato-feltets kalenderikon står i klem.

### Nettbrett 834
Samme sykdom som Liten: 834 ligger akkurat under 840-grensen mens
teknikken er aktiv; faneknapper og tittel avkortes.

### Desktop 1440
Ingen funn i denne runden.

## Planen - faser

### Fase A - Gjerder og fundament (høyest ROI, lav risiko)
- KANTAVSTAND: modul-topper og modul-hovedinnhold får
  padding-inline 14-16 px under 840 px (hjem, kirkeåret, maler, bibliotek,
  innstillinger). Skillelinjer stopper ved padding.
- #main { overflow-x: hidden } beholdes; sikre at ingenting går brutt ved
  320 px (squish-test).
- MIN TRYKKFLATE 44x44 på sidebar-toggle, ikonknapper og chevron
  (padding/min-height i de småreglene).
- DATO-LOKAL: sørg for input type=date med nb-NO-attributt og
  dokument-lang nb (på nett) slik at format blir 29.11.2026.

### Fase B - Drawers skal DEKKE, ikke klippe
- SKRIM bak toc-side og sidebar (og eksportpanelet) når de er åpent
  under 840; trykk på skrimen lukker panelet.
- MENYLINJEN-FANENE: under 700 px -> ikon+pilletag eller scrollbar pill-
  rad; ingen avkortede tekster.
- TITTELFELT: ellipsis i stedet for midt-i-ordet-klipping.
- MINWIDTH: vurder å senke main.cjs minWidth 620 -> 560 etter fase B
  (drawer gjør det trygt; vurdering krever faktisk testing).

### Fase C - Tabeller på mobil
- OVERSIKTEN (m-deler-tabell): under 640 px - kort/rad-layout (navn +
  badge + chevron i en linje; barn innrykk); dra-håndtak i kort-layout.
- Malbibliotek-tabellen: såmme mønster (rader til kort under 640).
- Verifiser salmeradene og ka-liste på 390 (har allerede stack-regler).

### Fase D - Eksport-forhåndsvisning
- PPT/PDF-preview under 700 px: skaler med transform scale, zoom-knapper
  (og pinch i nett), aldri fast bredde.
- Eksport-verktøylinjen: fullskjerm-ark under 700 px, profil-chips
  horisontal scrollbar.

### Fase E - Editor-mobil (utsettes; vurderes når A–C er levert)
- Vurder om klikk-til-rediger på mobil skal åpne fullscreen-felt med
  tastatur-opplegg; avgjøres sammen med reell brukerprøving.

## Aksept
1. Alle moduler på 390: ingen DOM-element utenfor view (audit-script
   teller 0 utenfor for hjem/redigering/oversikt/salmer/eksport).
2. Liten 620x600: redigeringsfelt lesbart, panelet har skrim + lukk.
3. Skudd-regresjon: fire viewporter x seks visninger lagres i
   docs/bilder/responsiv når fasene leveres.
4. Trykkflate 44 px på ikonknapper.
5. Electron beholder førsteklasses 1280+; nett-versjonen skal være
   brukbar fra 390 og opp.

## Status etter overnattingen (nov 2026)

Levert og verifisert (4 commits, playwright-audit paa 390 + 620 hver fase):

| Fase | Innhold | Verifikasjon |
|---|---|---|
| A | #main padding-inline 14 px < 840 (10 px < 480); .ikon-btn 40x40, toggler 44x44; app.html lang="nb" | mainPl=10px, lang=nb kjoert |
| B | drawer-skrim (tap utenfor lukker, z 55, ikke paa desktop); faner hor. rullbar < 700; modul-tittel ellipsis | skrim vis/lukk/deskt none testet |
| C | Delene-tabellene - flex-wrapp-kort < 640 med Valgfri/Standard-etiketter; malbiblioteket kortlayout med data-etiketter | 0 elementer utenfor viewport |
| D | Eksport-zoom starter 0,7 (i stedet for 1,5) < 700; inner + verktoylinje full bredde | 0 utenfor, slides 283 av 390 |

## Fase E - Editor-mobil (levert 16.12.2026, sammen med mobil-planen M4)

Levert: klikk-til-rediger på mobil (≤ 640 px, `mobil.er` fra
`src/lib/mobil.svelte.js`) åpner et fullscreen-redigeringsfelt i Cm6Tekst:
boksen fastsettes `position: fixed; inset: 0` (z 70, over FAB og drawers),
med sticky inline-hode («Redigerer ledd/instruks/etikett») og Ferdig-knapp
(44 px trykkflate). Flytende verktøylinje tvinges av (fast sticky under
hodet, min-top 72 px), `app.fullskjermRedigering` skjuler FAB og låser
bakgrunnsscrollen, Escape lukker. startKlikk nullstilles i fullscreen
(inline-koordinater treffer ikke fullscreen-layout) — cursoren lander ved
tekstens start. Ferdig + auto-lagring følger Cm6Tekst som ellers.

Verifisert i Chromium (CDP-mobil-emulering 390x844 + touch): fullscreen
åpnes/lukkes (Ferdig og Escape), hode + Ferdig 77x44, CM6-mount og fokus
(-> tastaturet løfter på reell enhet), FAB skjules og kommer tilbake,
body-overflow låses/frigjøres, skriving i feltet lander i leddet og vises
i visningen etter Ferdig.
Desktop (1440) uendret: inline redigering, fast sone, ingen fullscreen.
Gjenstår: reell enhetsprøving på mac/iOS-tastatur (mobil-planen M4).

## Uavklart / til brukeren
- minWidth 620 -> 560 i main.cjs: krever realvisning av drawers paa 560;
  ikke endret (sic: resolutionsregel i fase B krever manuell bekreftelse).
- Dato-locale i Chromium viser mm/dd - Electron paa mac (nb_NO) viser
  lokal;态势 avklart for web electron første gang man tester til felts.


- Fase A + B små, trygge CSS/web-endringer - anbefales først.
- Fase C/D større (komponent-logikk) - en commit per fase med skudd-
  regresjon (Samme tech som denne planen).
- Fase E: venter på erfaring fra reell mobil-testing.

## Etterpå-funn (12.02.2026): halvskjerm + notatvindu — sidemenyen

Når vinduet er så smått at mediesperringen (≤1000 px) har krympet
sidebaren til 64 px, ga skjul-regelen `margin-left:-250px` et NEGATIVT
flex-fotavtrykk (−186 px) — hele innholdet ble skjøvet ut av venstre
kant, og åpning så ut som en halvåpen 64 px-meny.

Fikset («halvskjerm-runden»):
- Sidebarbredden er nå variabelen `--sb-w`, og skjul-regelen bruker
  `margin-left: calc(-1 * var(--sb-w))` — fotavtrykket er aldri negativt.
- Hele uttrekket (overlay, `position: fixed`, full label) er flyttet fra
  840 px opptil **1000 px**: sidemenyen skyver aldri innholdet, og åpner
  seg alltid «hele veien». Fra 1001 px er sidebaren 250 px i flyten.

Verifisert med geometri-målinger i Chromium (fleks-replika): main.x = 0 i
alle tilstander (>1000 skjult, ≤1000 skjult/åpen) — før fixen var
main.x = −186 px ved ≤1000 px skjult.
