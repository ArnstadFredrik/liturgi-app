# Animasjoner-plan — bevegelsesprinsipper fra ux.amish-reelen

Kilde: https://www.instagram.com/p/Dgqj0JIllbl/ («Stop saying "animate it"» — 8 motion words).

**Kjernen i kildematerialet:** bruk navngitte bevegelsesbegreper i stedet for «animér det». De 8 begrepene vurdert mot liturgi-appen:

| Begrep | Vurdering for liturgi-appen |
|---|---|
| Shared element (tappet element vokser inn i neste skjerm) | **Avslått** — SPA/Electron-vindu, ingen naturlige skjermoverganger; marginal verdi for en arbeids-app |
| Spring (fysikk for brytere, drag og sheets) | **Relevant** — .inn-bryter bruker i dag `transition: left` (hakkete, layout-thrash); chips/piller i eksportbåndet |
| Morph (en form blir neste tilstand) | **Delvis** — få naturlige tilfeller; av/på-piller kan morfe, ellers utsatt |
| Stagger (30–50 ms mellom listeelementer) | **Relevant** — kommandopalettens treffliste, bibliotek-kort ved modulåpning. KUN ved entry, aldri ved hver tastaturfiltrering |
| Layout animation (FLIP — ting glir på plass) | **Relevant** — sletting/omstokking i leddoversikten, eksport-slide-listen («Ny side over/under», «Fjern sliden»), sidebar X-fjerning |
| Rolling numbers (siffer ruller til ny verdi) | **Relevant** — tidsestimatet i DokInsp-endere (endres når ledd slås av/på) |
| Exit animation (ut også, raskere enn inn) | **Relevant** — deler-meny/dropdown har entry-keyframes men ingen exit; kontekstmeny, modal (Dialog), mobil-ark har exit men kan strammes |
| Reduced motion (store bevegelser → fades) | **Relevant** — i dag kun 2 JS-vakter for smooth scroll; ingen global CSS-fallback |

Grunnreglene fra kilden tas som tokens: ease-out ved inngang, 150–250 ms for det meste av UI-et, ut-animasjon ~30 % raskere enn inn.

## Ikke-mål

- Ingen animasjon i eksportveien (Word/PDF/PPTX) — skjerm og print røres ikke.
- Ingen stagger ved kontinuerlig oppdatering (søkefiltrering, live-tekstendringer) — bare ved visningsåpning/first mount.
- Ingen ny avhengighet; alt i app.css + små Svelte-hjelpere (svelte/transition + svelte/animate som allerede er i bruk i Cm6Tekst/Kirkeaar).

## Faser

### Fase 1 — Motion-tokens + global reduced-motion

- Tokens i app.css i begge tema: `--dur-in: 180ms`, `--dur-out: 130ms`, `--ease-out: cubic-bezier(0.22, 1, 0.36, 1)`, `--ease-spring: cubic-bezier(0.34, 1.4, 0.5, 1)`, `--ease-sheet: cubic-bezier(0.32, 0.72, 0, 1)`.
- Global `@media (prefers-reduced-motion: reduce)`: store transform-bevegelser (glid, flip, stagger, sheet) degrades til opasitet; dur tokens → 0.01ms for transforms, fades beholdes kort.
- Testlinje: svelte-check + `npm test` + `npm run build`; grep-build-verifisering av tokens; visuell CDP-sjekk (mac) med reduce slått på i OS.

### Fase 2 — Spring på brytere og piller

- `.inn-bryter-klump`: fra `transition: left` til `transform: translateX()` + `--ease-spring` (fjerner layout-thrash, får fjær-følelse).
- Eksportbåndets av/på-piller + «Hele teksten»/«Bibelref.»-knappene: kort scale/press-feedback ved veksling (`:active`-scale + bakgrunnsovergang på tokens).
- Testlinje: bygg + røyk (eksport-chips klikkes av røyken); CDP getComputedStyle-verifisering av transform (mac).

### Fase 3 — Exit-animasjoner (ut raskere enn inn)

- DelerTabell-menyene (`.deler-meny-opp/-in`): legg til exit-keyframes (`--dur-out`) via en `lukker`-klasse i den eksisterende lukkeflyten.
- Kontekstmeny (`openContextMenu`): fade+scale inn på `--dur-in`, ut på `--dur-out`.
- Kommandopalett og modaler (ui-sdk Dialog): exit i Dialogs onOpenChange-close-path (klasser, ikke remount).
- Mobil-ark: beholder eksisterende sheet-spring; harmoniser durations mot tokens.
- Testlinje: røyktestene klikker menyene — kjør etter endring; CDP-verifiser at lukking reelt animerer (mac).

### Fase 4 — Layout-animasjon (FLIP) på lister

- Leddoversikten (gudstjeneste og mal): `animate:flip` på `{#each}`-nøklene ved slett/flytt/lag-til (drag-slip allerede animerer; FLIP gjelder sletting og kontekstmeny-flytt).
- Eksport-slide-listen: FLIP ved «Ny side over/under» + «Fjern sliden».
- Sidebar «Sist brukt»-X: raden glir/toner ut (fly + flip) før splice.
- Testlinje: `npm test` + røyk; CDP-klikk på flytt/slett med nøkkel-kontroll av at DOM-nøkler ikke endres feilaktig (mac).

### Fase 5 — Stagger ved entry

- Liten hjelper `staggerIn(i, cap = 12)` → `fly`-transition med `delay: Math.min(i, cap) * 35`.
- Kommandopalett: KUN ved førstegangsåpning av paletten, ikke ved filtrering (filtrerings-rendring staggeres aldri).
- Bibliotek-kort ved modulåpning (første mount).
- Testlinje: npm test + bygg; CDP-verifiser at gjentatt søk ikke re-trigge staggers (mac).

### Fase 6 — Rolling numbers for tidsestimat

- Liten `RollTall.svelte`: siffer-kolonne med `transform: translateY` overgang per siffer (0–9-stabel), `--ease-spring`, reduced-motion → umiddelbar swap.
- Brukes i DokInsp-estimatet (minutter) og evt. ppt-slidetallet hvis det endres dynamisk.
- Testlinje: ny enhetstest for siffer-split-logikk; røyk + bygg.

## Åpne valg til brukeren

1. Omfang: alle 6 faser, eller kun 1+3+4 (tokens/exit/FLIP — den tydeligste hverdagsgevinsten)?
2. Stagger (fase 5) kan oppleves som «pynt» i en arbeids-app — ønsket?
3. Rollende tall (fase 6) kun på tidsestimatet, eller også andre tellere?

## Verifisering i container

Electron starter ikke her (libgtk) — gate per fase er `node --check`-nivå, svelte-check, `npm test` og `npm run build`. Visuell CDP-verifisering, røyk og `npm run app:mac` + install må mac-økten ta; faser merkes eksplisitt «ikke CDP-verifisert» i rapporten til da.
