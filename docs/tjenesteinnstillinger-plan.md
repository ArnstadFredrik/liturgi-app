# Plan: Valg og innstillinger i åpne dokumenter

**Status:** utkast til drøfting — design er uavklart, brukeren velger hovedretning før implementering.
**Bakgrunn:** ønske 29.12 — gudstjenestevalg (varianter/alternativer fra malen), dynamiske felt og andre
innstillinger har ingen naturlig, oversiktlig plassering i en åpen gudstjeneste. I Maler-modulen er det
ryddigere (egen «Innstillinger»-fane); i åpne dokumenter blir det uryddig.

## 1. Situasjonen i dag

Ved **oppretting** («Ny gudstjeneste»-modalen, Modal.svelte) samles alt valg i én dialog:

| Valg | Lagres som |
|---|---|
| Type (gudstjeneste/gravferd/vigsel) | `o.type` |
| Dato + kirkeårsdag (auto + manuell) | `o.date`, `o.kirkeaar` |
| Målform (velger mal) | via `templateId` |
| Mal | `o.templateId` |
| Navnemåte (navn / kirke + avdøde) | navn + `o.dynamiske.{kirke,avdøde}` |
| Alternativer (dåp, nattverd …) | seksjoner tas med / utelates |
| Variasjon (Bakke/Gyland, Gravferd/Bisettelse) | `delGruppe`-seksjoner + ledd |
| Valgfrie ledd | `enabled=false` (valgt bort, ikke slettet) |
| Bibeltekster (kirkeårsdag) | `o.kirkeaar` + tekstcache |

I en **åpen gudstjeneste** er samme valgene spredt på tre steder:

1. **Oversikt.svelte verktøyrad** — tre separate nedfallsmenyer («Gudstjenestevalg», «Dynamiske felt»,
   «Valgfrie ledd») + «Hent …»-knapp. Hver meny er skjult bak en chevron; sammen legger de tre knapper
   + tre menyer oppå hverandre i en trang verktøyrad. Gjev-logikken (varianter, alternativer,
   `byttDelGruppe`-kallet, `settInnSeksjon`, `settValgLedd`) står stort sett som lokal kode i komponenten.
2. **DokInsp.svelte (sidepanelet)** — dato, kirkeårsdag (endre/velg manuelt), tidsestimat,
   kopiert-fra-indikator. Del-grupper-statistikken vises bare når `app.kind === 'template'`.
3. **Eksport-modulen** — eksportvalg per profil (eksport-valg.js, `o.eksportValg`/`o.eksportInnst`),
   allerede ryddig organisert i eget ribbon.

Maler-modulen har motstykket på plass: egen «Innstillinger»-fane (visning `maldeler`) med DelerTabell
og under-fanene Hoveddeler / Innstillinger / Bibeltekster / Informasjon. Problemet er altså ikke
logikken — den finnes og er testet — men at åpne dokumenter mangler et *samlende sted*.

## 2. Mål og gitte rammer

- Alle valg som finnes ved oppretting må kunne endres i ettertid på én naturlig, oversiktlig plass.
- Ingen funksjonalitet går tapt eller dupliseres: kirurgisk variantbytte (`byttDelGruppe`), deaktiverte
  varianter ligger i filen og kan hentes frem, valgfrie ledd hentes ferskt fra malen, dynamiske felter
  fylles i alle eksportstier via `klonMedValg`.
- **Ingen datamodell-/lagringsendringer**: alt lagres allerede i .liturgi-filen
  (`sections[].enabled/delGruppe/alternativer`, `items[].enabled/optional/tplId`, `o.dynamiske`,
  `o.kirkeaar`, `o.date`, `o.templateId`). Planen er ren omgruppering av UI + uttrekk av logikk.
- Visning = toppnivåfaner i modul-headeren (fb-visning-velger); service har i dag Redigering /
  Oversikt / Salmer / Eksport / Eksportoversikt.

## 3. Designalternativer

### A. «Innstillinger»-fane per åpent dokument *(anbefalt)*

Ny visning `tjenesteinnstillinger` i fanerekken for service-kind:

`Redigering | Innstillinger | Oversikt | Salmer | Eksport | Eksportoversikt`

Innholdet bygges etter Maler-modulens mønster (mac System Settings-stil: seksjonstitler over kort med
rader), gjenbruk gjerne DelerTabell der den passer:

- **Valg** — alternativer (av/på-rader med bekreftelse ved fjerning, som i dag) og varianter som
  pill-segment per hoveddel (samme makro-stil som i Opprett-dialogen).
- **Valgfrie ledd** — liste med av/på per ledd (hoveddel · navn), teller med.
- **Dynamiske felt** — input-rader per feltnavn (`samleFeltNavn` over dokumentet).
- **Dokument** — navn, dato, kirkeårsdag (manuell/velg), evt. mal-lenke («Basert på mal: X»).

*Fordeler:* paritet med Maler-modulen (samle-valg-skjermen brukeren allerede kjenner); alt er synlig
på én flate uten nedfallsmenyer; plass nok til å vise tilstand (hva er på, hvilken variant er aktiv);
logikken kan trekkes ut i én delt modul som både Oversikt og fanen bruker.
*Kostnad:* ny visning i +page.svelte (if-kjederekkefølgen! greinen må inn **før** editor-grenen),
Kommandopalett-INN_FANER, meny/palett-paritet, røyktest.

### B. Samle-valg-panel i Oversikten

Én knapp «Valg og innstillinger» i verktøyraden som åpner ett panel (ikke tre separate) med de samme
seksjonene som A.
*Fordeler:* minst endring, valgene forblir der arbeidsflyten ofte starter.
*Kostnad:* fortsatt skjult bak ett klikk; panel over tabellen dekker innhold; verktøyraden forblir
trang; løser ikke «naturlig plassering»-ønsket fullt ut — det er fortsatt en meny, ikke et sted.

### C. Faner i selve dokumentvisningen (Valg / Innhold)

Splitte editor/oversikt i Valg- og Innhold-faner.
*Ulemper:* dobbel navigasjon i konflikt med modul-fanemodellen (visning er allerede toppnivå); man må ut
av innholdet for å bytte valg; dyrest å bygge, størst regresjonsflate (mobil, sticky-header, DnD).

### D. Alt inn i DokInsp-sidepanelet

Naturlig for dato/kirkeår/mal-lenke, men for trangt til variantbytter og valgfrie-ledd-lister;
panelet er kontekstuelt, ikke et skjemafelt. Kan fungere som *supplement* i alternativ A
(se åpne valg punkt 2), ikke som hovedplass.

## 4. Eksportvalg og profiler — holdes utenfor

Eksportvalg-eierskapet er forankret i references/eksport-arkitektur.md: formatvalg globale,
alt annet per profil, lest/skrevet av både Eksport-modulen og Eksportoversikten. Å flytte profil-
innstillingene inn i et felles valgpanel ville skape to skrivesteder for samme data. **Anbefaling:**
eksportvalg forblir i Eksport-modulen; Innstillinger-fanen kan få en passiv rad «Eksportinnstillinger
…» som bare *navigerer* til eksportvisningen (samme mønster som andre snarveier).

## 5. Faser (etter at hovedretning er valgt)

**Fase 1 — del logikk og ny visning (alternativ A)**
- Trekk gjev-/valgfrie-ledd-logikken ut av Oversikt.svelte i en ren modul (f.eks. `tjeneste-valg.js`,
  samme mønster som deler-logikk.js: ingen Svelte-runer, node-testbar). Oversikt og den nye fanen
  deler samme motor — ingen skyggekopi.
- Ny visning `tjenesteinnstillinger`: if-grein i +page.svelte **før** editor-grenen, fanelistene i
  +page.svelte OG Kommandopalett.svelte, oppførsel ved oppretting (createService lander fortsatt på
  Redigering — evt. lande på Innstillinger første gang? → åpent valg 5).
- Testlinje: nye enhetstester for den uttrekte modulen; eksisterende deler-bytt/deler-logikk-tester
  består; `npm test` + svelte-check + `npm run build` før commit; kernel-skrivefelle-sjekk etter
  alle filskriv.

**Fase 2 — rydd Oversikten**
- Fjern de tre nedfallsmenylene fra verktøyraden; «Gudstjenestevalg»-knappen blir enten borte eller en
  snarvei til Innstillinger-fanen (åpent valg 3). «Hent …»-plassering (åpent valg 4).
- Deaktivert-merket i tabellen består (peker frem til valgfanen).
- Testlinje: røyktest oppdateres i samme endring (knapper flytter — royktest.mjs må matche), CDP-sjekk
  at verktøyraden nå er én linje også på smale vinduer.

**Fase 3 — DokInsp-paritet (valgfri)**
- Vurder å flytte/samle dato, kirkeårsdag og tidsestimat mellom DokInsp og Innstillinger-fanen slik at
  de bare finnes ett sted (åpent valg 2). Del-grupper-statistikken kan gjenbrukes i fanen.

**Fase 4 — utvidelser (valgfrie, egen vurdering)**
- Bytte mal i ettertid (i dag: kopi med `kopiertFra`)? Stor endring — først etter brukerdialog.
- Målform-bytte i ettertid — sannsynligvis ut av scope (målform velger mal).

## 6. Åpne valg til brukeren

1. **Hovedretning:** A (Innstillinger-fane) / B (panel i Oversikt) / C (faner i dokumentet) / D (sidepanel)?
2. **Dato, kirkeårsdag og navn:** forbli i DokInsp som i dag, eller flyttes inn i Innstillinger-fanen
   (ett dokument-sted)? Kan gjøres i fase 3 uavhengig av 1.
3. **«Gudstjenestevalg» i Oversikten:** fjernes helt, eller bli snarvei som hopper til Innstillinger?
4. **«Hent …»-knappen:** bli i Oversikten, eller inn under Innstillinger?
5. **Landing ved oppretting:** ny gudstjeneste lander på Redigering (som i dag) eller på Innstillinger?
6. **Eksportvalg/profiler:** forbli i Eksport-modulen med passiv snarvei (anbefaling), eller synlige i
   valgpanelet også?

## 7. Risikoer og kjente feller

- **If-kjederekkefølgen i +page.svelte:** en visningsgrein etter `{:else if app.current}` (editor-grenen)
  er utilgjengelig — den nye greinen må ligge foran, som handbok/dev-verktøy-grenene.
- **Kernel-skrivefellen:** alle filer med «gudstjeneste» og andre s-ord sjekkes etter skriving
  (`grep 'gudtjenest'` uten s, CJK-blokker, `\u00`-rester); commit-meldinger bygges med python-fil.
- **Røyktestene klikker faktisk UI-et:** knapper som flytter (valgknappene ut av Oversikten) må
  oppdateres i royktest.mjs i samme endring.
- **Mobil (≤640 px):** ny fane må inn i pill-nav/bunnark-flyten; sjekk responsiv-prosedyren.
- **Motstridende eksisterende CSS:** nye seksjoner i Innstillinger-fanen må ikke arve gammel
  Oversikt-verktøyrad-stil — grep app.css for `.ovr-*`-regler før gjenbruk.
- **Svelte 5:** pil-segmenter og av/på-rader er `$state`-drevne; aldri mutere `$state` i `$derived.by`
  (variant-sammenslåingen i `gjevVarianter` bygger allerede lokalt — behold det mønsteret).
