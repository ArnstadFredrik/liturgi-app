# Fase 9 — plan: ekte WYSIWYG-editor (standard) + Obsidian-hybrid (nov 2026)

## Mål

En trestegs visningsmodell for CM6-tekstredigering, drevet av én bryter i
appinnstillingene, med lit.js som visningsoverhøyhet (det som eksporten
leser, er det editoren viser):

| Modus | Visning | Merker (rolle/BIBELREF/@NOTAT/liste) | md-syntaks (**,*,^{} #, {{}}) | Redigering |
|---|---|---|---|---|
| WYSIWYG (standard) | rendret som litHtml, tags skjult | rendret (chips/farger) | aldri synlig | verktøylinje + snarveier + tastatur i rendret tekst |
| Hybrid (Obsidian) | rendret unntatt markørlinjen | rendret (line-preview) | synlig på markørlinjen (tog alle) | tastatur/vim, prefiksene vises når markøren er på linjen |
| Kilde | rå markdown med fargegiving | synlig synlighet | synlig | vim/kbd som i dag (Cm6Kilde) |

## Status i dag (utgangspunkt)

- fase 7/8: Cm6Tekst (visning = litHtml + click-to-edit), hybrid (litHybrid-
  Merker) skjuler **, *, ^{}, #, {{refreng}}} utenfor markørlinjen + prefikser
  (ML |, BIBELREF |, FOTNOTE |, @NOTAT, listepunkter) i WYSIWYG-flagget.
- Kjent avvik: v229-målinger på dev viste at valgt flagg-nivå manglet
  chip-renderet i '*' og at 'listepunktet' satses som 'lit-skjul'.
- Decoration.replace() renderte ikke; lit-skjul-mark ble løsningen. Derfor
  må fase 9.0 undersøke replace+widget på nytt.

## Delplan

| Steg | Beskrivelse | Test | Status |
|---|---|---|---|
| 9.0 | Undersøk Decoration.replace() (mange kodebaner): target kan være replace + tomt widget. Hvis ok: bytt lit-skjul til replace for bedre caret omgang. Ellers behold lit-skjul (dokumentert, testet). | CDP: ** utenfor markørlinjen må være usynlig, caret flytt m; enhetstest må står | |
| 9.1 | litWysiwygMerker(tekst) = litHybridMerker(tekst, -1, true) STILL rendredett: bytt mark-klassen til merkechip-styling ( parallell lit.js) test underveis; liste-prefiks rendres som 'chip' ('-' omgjort til – i rendret) | enhetstest: hver grep; CDP: prefiksene skjule i alle linjer med rendret chip | |
| 9.2 | Verktøylinje Cm6Verktoy.svelte over CM6-editoren (i Cm6Tekst): knapper: Fett, Kursiv, Hevet versnr., Sitat/refreng, Rolle-kortliste, BIBELREF-dialog, @NOTAT; jeder knapp kjører med view.dispatch (set/fjern md-rail rundt seleksjonen). Knappen skal ikke flytte caret. Verktøylinjen leveres ikke i Cm6Kilde (kildevisning beholder dagens verktøy). | CDP: klikk knapper og siderekendant hurtig rå md før/etter; sketcher på ulike valgt sottet | |
| 9.3 | Snarveier: mod+B/I/U + mod+s (lagre) filtrert over CM6 (fang i samme capture-lytter som ':'); conflicts med EditableTekst-mønsteret skal holdes | CDP: disse tastene i CM6-riktekst | |
| 9.4 | Bryter må rendre tre modi (WYSIWYG / Hybrid / Kilde) — storbgsikker vre '«CM6-hybrid»'-bryteren, «Kilde» henger på toggle 'Redigering av kilde'. Innstilling mangler ikke: hver type synes som type-chip i vim-linjen. | innstilling-test, type-chip CDP | |
| 9.5 | Eksport-paritet: lit.js render mot verktøylinjens md-raad, tekst inn = eksport ut (regressions-testen fr fase 2 utvetd) | npm test + eksportkken underveis | |
| 9.6 | Innstillinger: 'Dekt bar WYSIWYG/hybrid/kilde' primer (A/B), mot for bake til fase 8 'Av' | CDP: bryter alle tre oppsett | |

## Beslutningspunkter (foreløpig)

1. Fase 9.0 med ikke-enkelt løsning: «replace» gir bedre caret-omgang, men det
   trenger verifisering av at caret kan gå inn i *skjulte* gangene via ikke
   rekt.
2. Innstillinger: visningsbryter 'WYSIWYG (standard)' + 'Hybrid (Obsidian)' +
   'Kilde' rull ut før slamming.
3. Verktøylinjen skal Last inn få knapper (9.2) einst:min for å v\ u00e6re
   synlig i grunn-nodevel og følg brukeskriteriesty.

## Risiko

| Risiko | Tiltak |
|---|---|
| replace+widget-fixa fører caret til vers kan nå skjulte tegn | Fase 9.0 måler dette; hvis caretUnable, behold lit-skjul + verktøylinje-leverane fra fase 9.2 |
| Verktøylinjens md-imantipulering avbryter undo/vim-historikk | Vi måler per knapp; hvis avvik, å ferr stegne til en kompakt tagdialog med dialogen ('gjør alt gjennom innstilling) |
| lit.js-paritet når chips rendres | Regresjon 9.5 må står her |
| Eksport (lit.js) endrer seg av litEnd videre | lit.js holdes THE kilden; innstilling om intern bruk må ikke endre den |

## Fase 9.7 levert (8fdb130): alle liturgi-markører i WYSIWYG + autocomplete

- @COPYRIGHT/@c: linjemerke lit-copyright, prefiks skjult i WYSIWYG, ©-chip.
- @n-kortformen skjules i WYSIWYG (var bare @NOTAT).
- Sammensatte roller (L/ML, ML/L, L/M, KA/L, P, Prek): lit-rolle + skjul,
  regexen speiler lit.js (lengste alternativ først).
- Chips (9.1) levert: Bibelref/Notis/Instruks/©/Refreng ↓/Refreng slutt ↑ som
  Decoration.widget ved linjeslutt — aldri del av doc, uteblir på rå
  markørlinjen i hybrid.
- Plugin: @codemirror/autocomplete (offisiell suite). cm6-fulfor.js =
  CompletionSource (node-testbar): '@', '{{', BIB/FOT, stor bokstav → rolle.
  Eksterne WYSIWYG-pakker vurdert og avvist (React/vanilla-bundet, dupliserer
  in-house-dekorasjonsmønsteret): @latentic/live-markdown-core,
  @plannotator/atomic-editor, codemirror-markdown-canvas.
- Verktøylinje: ©-knapp; PREF-stripping dekker alle prefiksformer.
- Verifisering: 164/164 enhetstester, svelte-check 0 feil, bygg ok.
  Mac-runde: npm run app:mac + klikk-gjennom-kontroll av autocomplete/chips.
