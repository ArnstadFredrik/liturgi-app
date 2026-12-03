# Plan: Eksternt innhold (vedlegg) knyttet til et ledd

Mål: legg filer (PowerPoint/PDF/bilder/film fra talen, film av bibeltekst, osv.)
inn i et ledd i gudstjenesten, slik at de følger med til **skjerm** (PPTX) og
evt. **print** (Word/PDF). Ved hver vedleggsfil velges målet (skjerm / print /
begge), så profilutvelgelsen bestemmer hva som faktisk kommer med.

## 1. Datamodell

Hvert ledd kan ha en liste med vedlegg — nytt valgfritt felt på leddet:

```json
"vedlegg": [
  {
    "id": "v1",
    "navn": "Talen — bilder",
    "fil": "Bakke - Skolegudstjeneste.filer/talen-bilder.pdf",
    "type": "pdf",
    "sider": [1, 2, 5],
    "maal": "skjerm",
    "notat": "Pek på slide 3 før filmen starter",
    "bytes": 1840000
  }
]
```

| Felt | Betydning |
| --- | --- |
| `id` / `navn` | identifikasjon + visningsnavn (brukes også som bildetekst) |
| `fil` | **relativ sti** til filen i sidekatalogen (se § 2) — aldri absolutt sti |
| `type` | `pdf` / `pptx` / `bilde` (png/jpg/webp) / `video` (mp4/mov) / `lyd` / `lenke` |
| `sider` | utvalg av sider (pdf/pptx) — alle eksporteres når feltet er tomt |
| `maal` | `skjerm` (→ PPTX), `print` (→ Word/PDF), `begge` |
| `notat` | fritekst (vises i editoren, som notatfelt på slidene, og som bildetekst i print) |

**Aldri base64 i .liturgi-filen** — filene forblir i sidekatalogen; JSON-en
holder bare metadata. Da forblir .liturgi-filen lesbar, og 100 MB-video
kan ikke sprengre autosparingen.

## 2. Lagring

- **Sidekatalog:** `.liturgi`-fila og en mappe `<samme navn>.filer/` hører
  sammen (Word-mønsteret). Flyttes/deles begge — da følger vedleggene med.
- Nye IPC-kanaler (electron/main.cjs, mønsteret fra `forb:lagre-fil`):
  - `vedlegg:legg-inn` — dialog + **kopi** av brukerens fil inn i sidekatalogen
    (originalen røres aldri; sletting = `shell.trashItem`)
  - `vedlegg:les` — les filinnhold som base64 (til PptxGenJS/docx/jsPDF)
  - `vedlegg:apne` — «Vis mappen i Finder»
  - `vedlegg:slett` — flytt til papirkurven + rydd opp i tomme mapper
- Ved åpning av dokumentet valideres stiene: manglende filer gir et badge på
  leddet («Fil mangler») — dokumentet lagrer aldri totale filer.
- Utvidelse senere: maler kan ha vedlegg, og de kopires til den nye
  gudstjenesten ved oppretting (fase 2).

## 3. Editoren (Redigering/Oversikt)

- Merkelapp på leddkortet: binders-ikon (`paperclip`) + antall, samme
  merke-mønster som `optional`/`__lenket`.
- Kontekstmeny per ledd: «Eksternt innhold …» → liste med filene (navn, type,
  mål) + «Legg til fil …», «Bytt mål (skjerm/print/begge)», «Vis i Finder»,
  «Slett».
- Dra-og-slipp: slipp en fil på leddkortet = legg til (Electron drop-hendelse;
  samme no-drag-segment-teknikk som i tittelstripen om nødvendig).
- Notatfelt (EditableText) per vedlegg for regisseringsnotat.

## 4. Eksport — skjerm (PPTX)

Vedleggene glir inn som **vedleggsslides etter leddets egne slides**, med det
eksisterende «ekstra side»-ankersystemet (`valg.ekstra` / `emitEkstra`) som
gewöhnere — per profil, akkurat som dagens ekstra-sider:

- **Bilde:** PptxGenJS `addImage` (full ramme, 16:9-tilpasset, lagres som
  svart/lys etter profilens `lysBakgrunn`).
- **Film:** PptxGenJS `addMedia({ type: 'video' })` (mp4/mov). Fallback der
  spilleren svarer nei: første-bilde + klikkbar filsti. Notatfeltet vises på
  slidens notatside.
- **PDF/pptx-sider:** rastres til PNG per side og settes som bilder.
  Rastermotoren: `pdfjs-dist` + `@napi-rs/canvas` i hovedprosessen (npm
  -pakker, ingen systemkrav). Per-side utvalg ledes av `sider`.
- **PowerPoint-kilde (talen.pptx):** vennligst importer via «Lagre som
  PDF» i PowerPoint — import-dialogen godtar pdf. (Dokumentert i dialogen;
  konverteringshjelp er fase 3: AppleScript «Eksporter som PDF».)
- **Smart-modus:** et ledd med kun vedleggsslides (innhold valgt bort) slipper
  å gi en ekstra blank side; vedleggsslides teller som «viste» slides.
- **Forhåndsvisningen** viser vedleggs-slides med miniatyrbilde og navn —
  forhåndsvisningen er førende, som ellers.

## 5. Eksport — print (Word/PDF)

Typestyrt, med en profilbryter per utskriftsprofil:
`eksportInnst[profil].printVedlegg` ('av' som standard):

- **Bilde:** inn etter leddets tekst (full tekstbredde, bildetekst =
  navn + notat).
- **Video/pptx/pdf:** **vedleggskapittel** bakerst ('Vedlegg') med nummer
  (P1, P2 …) og kryssreferanse i leddet — en utskrift kan ikke vise film;
  henvisning som lederen kan slå opp på telefon/nettbrett. Alternativt: en placeholder-boks i leddet ('ramme med navn + notat').
- **Lenke-vedlegg:** hyperlenke i leddet; fase 3 legger til valgfri QR-kode.
- **Lysbildemanus:** vedleggsslides får lysbildenummer og margtall i manuset
  slik at taleren ser når bildene kommer. Manuset nevner filtypen
  ('[Bilder: talen-bilder.pdf]').
- Skjerm/utskrift er uavhengig: en film først og fremst 'skjerm', et
  bilde av en bibeltekst kan være 'begge'.

## 6. Sikkerhet og regler (jf. AGENTS.md)

- Originalfiler røres aldri — vedlegg lagres som kopier.
- Sletting av vedlegg = `shell.trashItem` (aldri `rm`).
- .liturgi-filen inneholder aldri filinnhold.
- Røyktest kan ikke bruke fil-dialog — i dev-bygg eksponeres
  `window.__vedleggDevLegg(sti)` (kun dev), slik CDP-røyktesten kan legge til
  en vedleggsfil og klike gjennom skjermeksporten.

## 7. Faser

| Fase | Innhold |
| --- | --- |
| F1 | Modell + sidekatalog + IPC + editor-UI (merkelapper, kontekstmeny, Dra-og-slipp) + skjerm: bilde/video/PDF-sider i PPTX + forhåndsvisning + Smart-respekt |
| F2 | print: bilder i leddet, vedleggskapittel, profilbryter `printVedlegg`, lysbildemanus-tall |
| F3 | PowerPoint→PDF-konverterhjelp (AppleScript «Eksporter som PDF» eller veiledet «Lagre som PDF»), QR-koder, maler med vedlegg, lyd |

## 8. Åpne valg (trenger svar fra deg)

1. Navn på sidekatalogen: `<filnavn>.filer/`? (alternativ: samle alle
   Gudstjeneste-filene i én `Vedlegg/`-mappe i servicesDir?)
2. Standard for print: vedleggskapittel bakerst (forslag) eller stille av?
3. Skal maler kunne bære vedlegg (kopieres ved oppretting — fase 2)?
4. Skjerm-forhåndsvisningen: miniatyrbilde per vedleggsslide (påkrevd for
   pdf-sideutvalget) — OK at PDF-pagineres ved import (lager PNG-cache)?
