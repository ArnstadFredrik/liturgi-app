## Fase 7 — Riktekst-migrering til CM6 + hybrid i CM6 (periode nov 2026)

Mål: CM6 erstatter EditableText for riktekstfeltene (ledd, alt, intro,
avslutning, etiketter) når «CM6-tekstredigering» er på (dev-modus). Bryteren av
holder gammel kodelinje bak en egen fil (EditableTekst.svelte). Hybrid i CM6 gir CM6-tekst-
linjer med liturgimerker (med unntak av markørlinjen, som viser rå tekst) — lignende
forberedelsens gamle hybrid, men rett CM6 (ingen contenteditable-shim).

| Steg | Leveranse | Test/verifiser | Status |
|---|---|---|---|
| 7.1 (LEVERT 6200eea) | Cm6Tekst.svelte: visning (litHtml fra lit.js) + klikk til redigering (LitCm-kjernen) + Ferdig-knapp + auto-ferdig (window.__cmTekstAktiv-mønsteret) + startRedigering; kind = lit/instr/etikett | CDP: klikk felt → CM6 + badge + vim; skriv; Ferdig → visning viser ny tekst; value-binding synker (bindings-test) | |
| 7.2 (LEVERT 6200eea) | Dispatcher: EditableText.svelte blir en tynn bryter — app.cm6Modus på → Cm6Tekst, av → EditableTekst (gammel fil flyttet via git mv); cm6Modus-flagg i store.svelte.js + dev-rad i Innstillinger (skjules i release); Import-stier oppdateres i Item/Modal/Bibliotek/Forberedelse | CDP: bryter ON: leddtekst, alt-tekst, intro, avslutning + etikettfelt redigeres i CM6; bryter AV: gammel EditableTekst like før; malredigering (Bibliotek + Modal) verifisert begge veier | |
| 7.3 (LEVERT cb2569c) | Hybrid i CM6: litHybridMerker(tekst, aktivLinje) i lit-widgets.js — Decoration.replace skjuler md-syntaks (**, *, {{refreng}}) på ALLE linjer unntatt markørlinjen; fet/kursiv-styling fra lit-mark-analysen står inne; Prop hybrid på LitCm/Cm6Tekst + utviklerbryter app.cm6Hybrid | Enhetstest: spans/klasser mot kjente eksempler (inkl. fl erlinje-dokument); CDP: markør på annen linje → ** skjules der, synlig på markørlinjen | |
| 7.4 (LEVERT: reg. kørt, dev-bryter verifisert begge veier) | Full-regresjon: alle felter (10 i Item, Modal, Bibliotek, Forberedelse-notat), eksport.likhet (tekst inn = tekst ut), røyk 13, bygg + push | npm test + svelte-check + test:royk + CDP-feltturnering | |

Avhengigheter: fase 5 (vim i kilde) og fase 3 (LitCm) — levert.
Avbrutt kontrakt: litCmInstr beholder instr-feltets CM6-sti; cm6Modus tar
resten. litCmInstr og cm6Modus kan kombineres; instr-feltet følger litCmInstr i første omgang.

## Beslutningspunkter (ny)

- L157-verifisering: bake i fase 7.4: Cm6Tekst med auto-ferdig kjører i gudstjenesten;
  instr-feltet følger fortsatt litCmInstr-flagget; alt-/intro-/avslutningsfeltene
  går via samme dispatcher som leddfeltet.
- 7.4: Modal- og Bibliotek…-bruk trenger brukertesting på ekte tastatur (dev-bryter
  cm6Modus) før fase 8 (pensjonering av gammel kodelinje).

7.2: Bryteren skal bare være synlig i dev («CM6-tekstredigering (eksperimentell)»);
default AV — release får aldri CM6-riktekst før brukeren ber om det.
# Migreringsplan: CodeMirror 6 med liturgi-widgets

Mål: erstatte EditableText (egen contenteditable + lit.js-render) med CM6
som editor over hele appen, og bygge alle liturgiske markeringer som
CM6-decorations/widgets slik at WYSIWYG-prinsippet bevares: visning = eksport.

## Utgangspunkt (nov 2026, oppdatert)

- EditableText.svelte er dagens WYSIWYG-komponent: visning = eksport
  (samme lit.js-motor), klikk-til-rediger via contenteditable.
- Egen vim.js og alle vim-valg er fjernet fra main (commit 2712849):
  appen har i dag INGEN vim. CM6-vim (@replit/codemirror-vim) er
  dermed den eneste vim-motoren videre.
- Prekenforberedelse-redigeringsmodulen er nå dev-modul
  (app.devModus + __DEV_MODE__ lazy-import i +page.svelte): koden
  (med Cm6Kilde/CM6) lastes aldri i pakkede utgaver. Alt CM6 ligger i
  dev-modus videre.

# Status (nov 2026, overnattingen)

| Fase | Status | Commit |
|---|---|---|
| 1 | LEVERT: lit-widgets.js (9 merketyper, 12 tester) + Cm6Kilde/ml-tab poten | abae033 |
| 2 | LEVERT (dev-only): EditableText sin 'Vis kildekode' bruker Cm6Kilde med cmApi-adapter; riktekst/etikett urr't; release bygger uten CM6 (__DEV_MODE__) | 1581de2 |
| 3 | PROTOTYP levert (dev-only): LitCm.svelte for it.instr + 'Redigeringsmotor (CM6)'-bryter i Innstillinger (kun dev) | 93457c6 |
| 4 | LEVERT: eksport-regresjonstester (read-only kontrakt: dekorasjoner endrer aldri teksten); røyk + bygg grønt | denne |
| 0 (ekte tastatur) | UENDET: bruker skal teste 'w-rundtør, motiver, dekorasjoner på flatene | — |
| 5 (del) | LEVERT: vim CM6 i kilde-modus: Esc = normal-modus (lukker ikke); :w lagrer, :wq/:x lagrer+lukker, :q lukker (CDP-verifisert) | 8c7b6e8 |
| Statuslinje/badges + Ex-bro + click-to-edit instr | LEVERT 5a449d1: delt cm6-ex.js (Ex-kroker + vimModus), kompakte badge [N]/[I]/[V] i Cm6Kilde + LitCm, LitCm kun aktivt felt (litCmAktiv/via click-to-edit), :w markDirty, :q/:wq avslutt |

| 5–6 | VENTER: samling av vim-motoren + felt-for-felt-utrulling av LitCm krever bruker-judgement etter fase 0 | — |

## Widget-katalog (markering for markering)

| Merke | Render i dag | CM6-mekanisme |
|---|---|---|
| Rolle L -pipe, ML -pipe, A -pipe | rød fet inline | Decoration.mark (klassen lit-rolle) |
| at-NOTAT / at-n | hele linjen rød kursiv, skjult i eksport | Line-decor + replace-widget: prefiks rendres som badge |
| BIBELREF-pipe Matt 25,31-46 | inline blå | Decoration.mark (blå) + hover-tooltip |
| FOTNOTE-pipe | dempet referanse inline | Decoration.mark + footnote-tooltip |
| nummer-skilt overskrift (#, ##) | større skrift | Line-decor med skriftskala |
| bindestrek punkt | punktliste | Line-decor + innrykk |
| dobbelstjerne fet / enkelt kursiv | inline | Decoration.mark med font-weight/style |
| krll-1 hevet versnummer (vers-merket med sirkumfleks) | sup | Decoration.mark (vertikal, mindre skrift) |
| dobbel-krll refreng-blokk | kursiv blokk | Line-decor over blokken |
| Salmeinfo (nummer/tittel) | inline-felt i salmeleddet | Block-widget over innholdet |

Fem CM6-mekanismer: mark (inline-farge/font), line-decor (hele linjer),
replace-widget (skjule koder og vise rendret utgave), tooltip-widget og
block-widget.

## Fasene

### Fase 0 - Beslutningsbase
- Ekte-tastaturtest av cm6-eksperiment (:w, motiver, dekorasjoner).
  Rapport: gaa videre eller rull tilbake.
- Måling: ytelse med store dokumenter (300+ ledd).

### Fase 1 - Felles widget-bibliotek (ny fil src/lib/lit-widgets.js)
- Flytt finnMerker fra Cm6Kilde inn i den felles modulen.
- Implementer alle ti rader i widget-katalogen som
  litDekorasjoner(text) -> DecorationSet (RangeSetBuilder,
  viewport-begrenset for store dokumenter).
- Enhetstester med samme kontrakt som cm6-merker.test.mjs (fra, til,
  klasse), + nye for FOTNOTE/overskrift/punktliste/refreng/fet/kursiv.
- Ingen visning endres ennå - ren infrastruktur.

### Fase 2 - CM6 i kilde-modus overalt
- Kilde-modus i alle felter til Cm6Kilde: prekenforberedelse +
  Vis-kildekode-bryteren i EditableText.
- Prism-overlay og egne linjenumre går ut (CM6 tar dem).
- Vim: replit-vim i kilde, vim.js fortsatt i riktekst; samme
  statusfarge (en CSS-klasse for norm/ins/vis).
- Ex :w og :e mappes til modulens lagre/åpning (som i Cm6Kilde);
  andre kommandoer rutes til Kommandopalett.apenMed().

### Fase 3 - Riktekst: CM6 som WYSIWYG-editor (den store fasen)
- Ny komponent LitCm.svelte (CM6 som riktekst-editor).
- Hovedregelen: dekorasjonsreglene bygger på den samme
  roleSegments-kjøden som lit.js bruker - da er visning = eksport
  per konstruksjon, ikke per konvensjon.
- Enhetstest: litDekorasjoner(tekst) skal gi samme visuelle resultat
  som litHtml(tekst) (farge, fet, sup, blokk) - regresjonsskjold.
- Feltene konverteres én ad gangen: it.text først, så it.instr,
  alternativer, innledning/avslutning, salmeinfo,
  bibliotekforhåndsvisning (10+ felter).
- Endring av interaksjon: CM6 er alltid editor (ikke velge
  visning/redigering); A/B-bryter i Innstillinger (riktekst-motor)
  slik at du kan vende tilbake til EditableText en periode.

### Fase 4 - Eksport og linjer
- Regresjonstest: eksportens output fra lit.js skal ikke endre seg
  ved CM6-redigering (tekst inn = tekst ut).
- Merker skal ikke lekke ut i eksporten (profilvalgene: instruksjoner
  skjules i Menighet, med-kolonne i Skjerm osv.).

### Fase 5 - Vim: ferdig i komponenten (CM6-vim)
- @replit/codemirror-vim er nå den eneste vim-motoren (vim.js er pensjonert på main).
- Statusfarge/blokkmårk harmoniseres: ån CSS-klasse for norm/ins/vis.
- ':' i normal-modus åpner Kommandopalett.apenMed(":") (1c-designet).

### Fase 6 - Avslutning
- EditableText pensjoneres.
- Oppdater håndbokskjermbilder og AGENTS.md.

## Risiko og tiltak

| Risiko | Avbøting |
|---|---|
| Widgets avviker fra lit.js (eksporten må være lik) | Fase 1/3-enhetstest: dekorasjons-output = litHtml-output |
| 10+ redigeringsfelter i Item.svelte | A/B-bryter + felt-for-felt-rullering (Fase 3) |
| Vim-paritet (blokkmarkør, instr-felt) | vim.js er pensjonert; blokkmarkør re-lages som CM6-tillegg når LitCm kommer |
| Opplevelse: redigeringsatferd endres | A/B-bryter (Fase 3) + kan rulles tilbake til EditableText |
| Ytelse i store dokumenter | Viewport-begrensede dekorasjoner; måling i Fase 0 |

Parallelt arbeid: gudstjenesteredigering (brukerkrav nov 2026)

- Gudstjenesteredigering med CM6 bygges som en PARALLELL modul
  (LitCm.svelte), aldri ved å bytte ut EditableText i feltene.
- Tilgjengeliggjøres som ENTEN et alternativ i Innstillinger
  (dev-modul: skjules i pakkede utgaver med samme .skjult-teknikk)
  ELLER en egen dev-modul i sidemenyen (som Malverktøy).
- Skifte skjer først når LitCm har paritet med EditableText
  (alle merker, alle 10 felter, eksport-likhet) og er tatt i bruk.

## Beslutningspunkter for brukeren

1. Fase 0 godkjennes etter ekte-tastaturtesten av cm6-eksperiment.
2. Fase 3: valget Innstillinger-alternativ vs. egen dev-modul for
   LitCm (gudstjenesteredigering) foretas først når omfanget er
   synbart; ingenting fjernes fra EditableText før paritet.


## Docs-audit + WYSIWYG-replace (2026-11-30, bygg 20261130.1152)
- Docs-funn (@codemirror/view/index.d.ts): `Decoration.replace({})` uten widget
  skjuler rekkevidden helt (uavhengig av CSS), `Decoration.set(arr, true)` å
dichter overlappende mark; replace↔replace må være uoverlappende.
- Avvik rettet i LitCm.svelte bygg(): `lit-skjul` → `Decoration.replace({})`
  (var `Decoration.mark`+CSS display:none — sårbar ved manglende CSS).
- Avvik rettet i lit-widgets.js: hevet vers `Å{N}` → `Å{[^}]+}` (visningens
  mdInline i lit.js aksepterer alle tegn — bidrag 6d046e0).
- CDP-verifisert mot brukerfilen (/tmp-ui-bruker, samlingsbønn 1) v260:
  {{r}}/{{/r}}, **, *, #, BIBELREF |, FOTNOTE |, @NOTAT, `- `;
  ^{...}, {{refreng}} ALLT skjult, farge-mark beholdt — analysen går fram
dover ved full match med visningen.
