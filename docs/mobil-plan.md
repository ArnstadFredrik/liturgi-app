# Plan: full mobil støtte for liturgi-appen (med redigering)

Status: FORSLAG 21.12 (kanban t_ad51dc13 — Fredrik: «ja, lag en plan for full mobil støtte»).
Utgangspunkt: responsiv-planen fase A–D er levert (drawer, faner, deler-tabeller,
eksport-zoom); CM6 er i produksjonen (v0.0.10) og kan aktivere mobil-redigering.

## 1. Inventar — hva som skal inn under mobilformat

| Flate | Knapper/funksjoner i dag | Mobil-utfordring |
|---|---|---|
| Sidefelt/drawer | modul-navigasjon | ✓ løst i fase B (drawer + skrim) |
| Item-kort (ledd) | 19 knapper (rediger, salmer, flytt, dupliser …) | altfor mange samtidig på 375 px |
| Eksport-fanen | 26 knapper + profil + zoom + vedlegg | flat rad bryter layout < 640 |
| Modal (ny/kopier/kirkeårsdag) | 52 knapper totalt | label-rader ok, men bredde |
| Dok-inspektør | 11 knapper | rad-layout |
| CM6-verktøylinje | 14 knapper (rolle, fet, kursiv … rydd) | fast rad tar 2 linjer på mobil |
| Kirkeåret | 9 knapper | moderat |
| Mac-meny (74 labels) | web/electron-meny | ikke relevant på mobil (web) |

## 2. Prinsipper: hvordan samle mange knapper og funksjoner i mobilformat

Referanser: Kommandopalettens underutvalg-API (fase 2, levert) og
Kanban Empowered-dashbordets «needs you»-mønster viser begge at mobil klarer
mange funksjoner når de grupperes og rulles frem på behov.

1. **Kommandopaletten som mobil-hovedkontroll.** Paletten er allerede
   kontekstavhengig og har underutvalg — på mobil får den en flytende
   handlingsknapp (FAB) nede til høyre. Alle sjeldne handlinger (dupliser,
   mal, eksport-profiler) nåres via paletten i stedet for synlige knapper.
2. **Primær/sekundær-knapper.** Per kort beholder mobilvisningen høyst
   2 primære (Rediger, Eksport …); resten samles i «···»-bunndokk
   (bottom sheet — samme skrim-mekanisme som drawer i fase B).
3. **CM6-verktøylinje på mobil:** flytende modus (cm6VerktoyFlytende finnes)
   + to-rads ombryting med «mer»-overspilling. Ferdig-knappen forblir synlig.
4. **Eksport:** kontrollene i et uttrekkspanel fra bunnen (som TOC-drawer),
   forhåndsvisningen full bredde (fase D la grunnlaget).
5. **Editor-mobil (fase E):** klikk-til-rediger åpner fullscreen-felt med
   Cm6Tekst (vim/type-chips følger), inline-hode med Ferdig.

## 3. Faseplan

| Fase | Innhold | Verifikasjon |
|---|---|---|
| M1 | FAB + kommandopalett på mobil; sekundærknapper i bunndokk (Item-kort først) | pointer:coarse + ≤640: ingen knapper under 44×44; CDP-trykk |
| M2 | CM6-verktøylinje mobilmodus (flytende + «mer»); Ferdig synlig | pikseltest: verktøylinjen dekker aldri markøren |
| M3 | Eksport-kontroller i uttrekk; modal-rader tilpasset | 0 elementer utenfor viewport ≤ 390 |
| M4 | Editor fullscreen (fase E) med Cm6Tekst + Ferdig-hode | ekte mobil-sim: redigering, vim, Ferdig |

Status 16.12.2026: **M1 levert** (FAB som åpner kommandopaletten via
`apen-palett`; `···`-samleknapp per Item-kort som åpner SAMME kontekstmeny
som høyreklikk — ingen knapperad dupliseres) og **M4 levert** (fullscreen-
editor, se responsiv-planen fase E). M2/M3 gjenstår. Verifisert i
CDP-mobil-sim (390x844 + touch); ekte enhetsprøving på mac gjenstår for
tastatur/tastatur-løft.

M1–M3 kan bygges og verifiseres i web-bygget (pointer:coarse); M4 trenger
ekte enhetstesting på mac (tastatur/tastatur-løft) — CM6 er nå i prod.

## 4. Avhengigheter/risiko

- CM6 mobil: tastatur-oppførsel i fullscreen-feltet må reelt testes på
  iOS/Android-tastatur — planlagt i M4, ikke M1–M3.
- Drawer-skrim og z-nivåer gjenbrukes; ingen ny overleggskode.
- Ingen dato-/locale-avhengigheter (datoTekst fra 21.12 følger feltene).
