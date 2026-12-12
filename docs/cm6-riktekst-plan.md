# Plan: liturgimerker for riktekst-redigering (alternativ A)

Status: **R1–R5 + §5 levert** (971eff7, e4d3760), **justert etter Fredriks 5 krav 13.12**
(a9434c6 og utover). Punktenes sluttilstand:
- §2 reveal-on-cursor: hører hjemme i **HYBRID** (seleksjon ± 1 tegn åpner
  konstruksjonen; dimmen dekker BARE merkene — teksten beholdes med sin
  formatering). **WYSIWYG skjuler merkene helt** (også ved cursor, vim-off
  ivaretas av atomicRanges + caret-snap) — redigering via verktøylinjen.
- §3 vim: ferdig (h/l-hop + snap; ingen auto-hybrid-bryter nødvendig nå).
- Verktøylinje: sticky under navigasjonen, flytende kort ved markert tekst,
  Ferdig-knappen flyttet opp i verktøylinjen (visFerdig-styrte).
- §4 hybrid-polering: lever med reveal-modellen — resten venter på brukeren.
- §5 ryddMerketeKst + knapp ✔ · §6 flerlinje — dokumentert begrensning.

## 1. Hva researchen viser ( CM6-dok, forum, GitHub)

Mønsteret alle seriøse CM6-riktekst-prosjekter bruker er **«hide-until-
selection-touches»** (reveal-on-cursor) — ikke full skjuling:

| Kilde | Mekanisme |
|---|---|
| [CM6-forum «Hide markdown syntax»](https://discuss.codemirror.net/t/hide-markdown-syntax/7602) | «Some systems like this show the marks as text again when the cursor is on/near them» — dekorasjoner filtreres vekk når seleksjonen overlapper dem |
| Obsidian live preview (reverse-engineered) | ViewPlugin som skjuler syntaks per «formatting group» **med mindre en seleksjon berører den**, pluss caret-snap ut av skjulte ranges |
| [silkdown](https://github.com/magarcia/silkdown/blob/main/docs/architecture.md) | «If the current selection overlaps or is adjacent to the relevant **parent** range — the whole Emphasis — skip the decoration. Let the source show through.» + samme sett registrert som både `decorations` og `atomicRanges` |
| [inkswell (Obsidian-plugin)](https://github.com/leethobbit/obsidian-inkswell-plugin/blob/main/src/views/scene-editor.ts) | Skjul/vis-logikk som **ren funksjon** (unit-testbar), dekorasjoner som adapter; skjulte merker atomic |
| [Kagami (ProseMirror-forum)](https://discuss.prosemirror.net/t/kagami-typora-style-live-markdown-editing-on-prosemirror/9126) | Typora-stil: syntaks vises når cursoren er inni, foldes bort når den forlater |
| [Atomic Editor](https://chore-update--yarnpkg.netlify.app/en/package/@atomic-editor/editor) | Advarsel: plugin-kildede replace-dekorer kan **ikke krysse linjeskift** — flerlinje-replaces må fra StateField |

Tofel-dekomposisjonen (fra Obsidian-researchen) er eksakt hva vår LitCm
allerede har rammeverk for:

1. **ViewPlugin** som skjuler/styler inline — vår `lagMerkePlugin` (bygger på
   nytt ved `docChanged || viewportChanged || selectionSet` — dette er
   forutsetningen for reveal-on-cursor, og den er allerede innfridd).
2. **atomicRanges** på det skjulte — vår `provide:`-registrering.
3. **Caret-snap** ut av skjulte ranges — vår `beskytt`-transactionFilter.

Det som MANGLER hos oss er punkt én i mønsteret: **reveal ved seleksjon**.
Vår WYSIWYG skjuler markørene på alle linjer alltid (`litHybridMerker(tekst,
-1, true)`), så cursoren havner mot skjulte grenser — og CM6 tegner
blokk-cursoren med det skjulte tegnet (`{`). Alle har dette problemet; alle
løser det med reveal. silkdown kaller tilstanden for at editoren «feels
haunted» — cursoren forsvinner inn i skjult tekst.

**Konklusjon: vår WYSIWYG må skjule markøren NAÅR seleksjonen er borte fra
den, og vise den (dimmet) når seleksjonen berører den.** Det er ikke en
avvik fra alternativ A — det er alternativ A slik økosystemet implementerer
det.

## 2. Hovedplan: reveal-on-cursor (fase R)

### R1 — reveal-sone inn i litHybridMerker

Utvid signaturen (bakoverkompatibelt):

```
litHybridMerker(tekst, aktivLinje = -1, wysiwyg = false, reveal = null)
```

`reveal` = [{from, to}] seleksjons-ranges (head/anchor ± 1 tegn). En
`lit-skjul`-dekorasjon utelates hvis dens **hela-konstruksjon** berører
reveal-sonen:

- `{{r}}…{{/r}}`-wrapper: hele wrapperen er enheten (ikke bare {{r}}-tokenet)
- `*…*` / `**…**` / `^{…}`: hele parret er enheten
- prefiks (`M | ` o.l.): linjen er enheten
- chips ({{refreng}} e.l.): konstruksjonen

Begrunnelse (silkdowns «parent range»-regel): viser vi bare tokenet cursoren
ligger mot, ser brukeren `{{r}}` uten å vite hva den avslutter. Hele
konstruksjonen rå + dimmet (`.cm-md-revealed { opacity: .45 }`) gir
sammenheng.

### R2 — bygg() sender seleksjonen videre

`LitCm.bygg(state, hybridModus)`:

```js
const sel = state.selection.main;
const reveal = wysiwyg ? [{ from: Math.max(0, sel.from - 1), to: sel.to + 1 }] : null;
const nm = litHybridMerker(tekst, aktivLinje, wysiwyg, reveal);
```

`lagMerkePlugin` bygger allerede på nytt ved `selectionSet` — ingen andre
endringer i LitCm. Cm6Tekst (via LitCm) arver.

### R3 — hva dette løser per i dag

- `{` under vim-blokk-cursoren: forsvinner som klasse — cursoren hviler
  ALLTID på synlig tekst (tokenet er revealed når den er der)
- «merker fremdeles synlige» fra klikk nær skjulte områder: blir *riktig*
  atferd (reveal) i stedet for feil
- vim h/l-skipet (55525c6) beholdes: h/l hopper over skjulte tokens —
  BEVIST brukeropplevelse uten reveal-støy under navigering. Reveal trer
  bare i kraft når h/l ikke kan hoppe (token mot linjestart → no-op →
  tokenet revealed i stedet for `{`)

### R4 — enhetstester

`litHybridMerker` er ren funksjon (allerede testbar):

- utvalg inntil {{r}} → ingen lit-skjul for wrapperens tokens, rolle-mark
  finnes fortsatt
- utvalg 2+ tegn unna → lit-skjul er tilbake
- utvalg inntil `*` i et par → BEGGE `*`-ene revealed (paret er enheten)
- prefiks-linje med cursor på linjen → prefiks revealed

### R5 — CDP-verifisering

Ekte editor: plasser cursor mot `{{r}}` → token revealed + dimmet; flytt bort
→ skjult igjen; vim h/l over rollelinje → ingen `{` i DOM når cursoren står
stille på synlig tekst.

## 3. Vim-modus (med og uten reveal)

- **h/l/w/e med skjulte tokens:** 55525c6-logikken består — hele tokenet
  hoppes over; bakover lander på tegnet foran; token mot linjestart = no-op.
- **Reveal-samspill:** når h/l no-op-er mot linjestart-token, revealed
  tokenet (R1) — brukeren ser hvorfor bevegelsen stoppet, uten `{` som
  usynlig bakgrunn.
- **w/e (vim-ordbevegelser):** går via beskytt-filteret — allerede løftet ut
  av skjulte. Med R1 kan filteret slippes til å hvile på token-GRENSEN (pos ==
  r.from blir synlig ved reveal) — ingen endring nødvendig.
- **Insert-modus:** reveal gjør at man skriver mot synlige markører i stedet
  for usynlige — fjerner hele «hvor ble det av tegnet jeg skrev»-klassen.

## 4. Hybrid-modus (senere punkt — plan)

Hybrid finnes allerede (`app.cm6Hybrid`, litHybridMerker(v, aktivLinje,
false)): aktiv linje rå, resten WYSIWYG. Planen når den tas frem:

1. **Beslutning om granularitet:** linjevis (nåværende) er Obsidians modus
   og målet. R1s reveal-soner gir dessuten «reveal-on-cursor» gratis i
   WYSIWYG — hybrid = linjevis reveal, WYSIWYG = konstruksjonsvis reveal.
2. **Vim-samspill:** valgfri bryter «automatisk hybrid i vim» (Innstillinger):
   `vimAktiv && autoHybrid → hybridRom.reconfigure(hybrid=true)`. Med R1 er
   nok dette unødvendig for de fleste — evaluere etter R.
3. **Puss:** vim-linjen (meldinger) og verktøylinjen skal ikke trigge
   linje-reveal; verifiser at `[Klikk for å skrive]`-placeholder ikke
   kolliderer med rå linje.
4. **Tester:** hybrid + vim + Rollelinje-matrisen (samme som R4/R5 med
   hybridModus = true).

## 5. Opprydding: enslige merker (kilden til «fremdeles synlige»)

Deler av rapportene skyldes **ødelagte rester** i dokumenter (enkelte
`*`-er fra tidligere feil — ikke gyldig md, vises rått, er vanlig tekst for
vim):

1. `ryddMerketeKst(tekst)` i lit-widgets.js: finner enslige `*`/`**`/`^{`
   som ikke inngår i et gyldig par + `{{r}}`-wrappers uten lukking (og
   omvendt). Returnerer liste av funn.
2. UI: «Rydd markører»-knapp i verktøylinjen når funn finnes (chip eller
   dialog med per-funn godkjenning) — aldri automatisk (regel: dato/innhold
   endres ikke uten spørsmål).
3. Byggtest: dokumenter med rene rester røyktestes eksplisitt.

## 6. Flerlinje-wrappers (notert fra Atomic Editor)

`{{refreng}} … {{/refreng}}` krysser linjeskift. Plugin-kildede
replace-dekorer kan ikke krysse linjeskift (CM6-krav) — i dag løser vi det
med chip-markører per linje. Hvis vi senere vil skjule flerlinje-område
fullt, må det fra en `StateField` (block decoration) — ikke i R, men
dokumentert som begrensning.

## Rekkefølge

1. R1–R2 (reveal-on-cursor) + R4-tester + R5-CDP — kjernefiks
2. ryddMerketeKst + knapp (punkt 5) — fjerner rapportkilden
3. Vim-evaluering etter R (punkt 3) — trolig «ferdig»; auto-hybrid som
   valgfri bryter om brukeren ønsker rå linje i vim
4. Hybrid-polering (punkt 4) når brukeren er klar
