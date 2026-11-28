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

## Rekkefølge
- Fase A + B små, trygge CSS/web-endringer - anbefales først.
- Fase C/D større (komponent-logikk) - en commit per fase med skudd-
  regresjon (Samme tech som denne planen).
- Fase E: venter på erfaring fra reell mobil-testing.
