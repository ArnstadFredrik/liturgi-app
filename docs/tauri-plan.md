# Tauri-plan for liturgi-appen

Forslag til flytting av liturgi-appen fra Electron til Tauri v2. Grunnlaget er
at renderer-en allerede er plattformuavhengig: web-utgaven (GitHub Pages,
adapter-static, `ssr: false`) kjører samme SvelteKit-kode uten Electron. Alt
plattformavhengig går gjennom `window.liturgi.*`-preload-API-et og `electron/`.

**Konklusjon oppsummert:** gjennomførbar og attraktiv — spesielt for
filstørrelse og minne — men kostnaden ligger ikke i flyttingen av UI-et, den
ligger i (1) db-porteringen, (2) menyer/quit-flow, og (3) at hele
CDP-baserte testverktøykjen må byttes ut på macOS. Anbefaler en parallell
Tauri-shell mot samme renderer, ikke big-bang.

## Hvorfor det faktisk er overkommelig

- **Alt går gjennom `window.liturgi.*`.** Renderer-koden kaller aldri Electron
  direkte. Et Tauri-shim som implementerer de samme funksjonene mot
  `invoke()` gjør at `src/` kan forbli nesten uendret.
- **Web-utgaven er beviset.** LoadStore uten Electron (BUILTIN_TEMPLATES +
  localStorage-normalisering) er allerede skrevet og testet.
- **Enhetstestene er rene node-tester** og rører verken Electron eller Rust.
- **Dataformatene (.liturgi/.limal) er JSON** — ingen db-avhengighet i
  dokumentlagringen.

## Styrker (sammenlignet med i dag)

1. **Filstørrelse**: Electron-DMG er ~100 MB (Chromium i hver app). Tauri
   binær er typisk 5–15 MB — DMG i samme størrelsesorden. Installasjon og
   oppdatering blir vesentlig lettere.
2. **Minne**: WKWebView deles med OS-et (Safari-motoren) — typisk 50–100 MB
   i stedet for 150–300 MB. Merker mest med flere dokumenter åpne.
3. **Ingen native node-moduler**: better-sqlite3 må rebuildes per
   Electron-versjon i dag. Til gjengjeld kommer Rust-verktøykjeden — se
   svakheter.
4. **Signert oppdateringsflyt**: tauri-plugin-updater gir delta-oppdateringer
   med signatursjekk — bedre enn dagens egen versjonssjekk
   (`__APP_VERSJON__`).
5. **Eksplisitt sikkerhetsmodell**: capabilities/allowlist per API i stedet
   for Electron-referanseverden (contextIsolation, sandbox-hull osv.).
6. **Mobil senere**: samme kodebase kan i prinsippet bygges for iOS/Android
   (ikke et mål nå, men døren står åpen).

## Svakheter og risiko (ærlige punkt — dette er kostnadene)

1. **Testverktøykjen branner ned på macOS (den største daglige kostnaden).**
   Røyktesten, CDP-simmene, skjermbildeworkflowen og `window.__app`-hookene
   er bygget på Chromium-CDP. WKWebView (macOS) har **ingen** CDP — bare
   Safaris visuelle inspektør. Alternativer:
   - `tauri-driver` (WebDriver): god støtte på Linux/Windows, **svak på
     macOS** (WKWebView mangler WebDriver).
   - Playwright med WebKit-builde: nær, men det er Playwrights WebKit, ikke
     system-WKWebView — finpusser du mot den, finpusser du ikke mot det du
     sender til brukere.
   - Konsekvens: behold Electron-versjonen som testreferanse i en
     overgangsperiode, og la `npm run test:web` (headless Chromium mot
     build/) stå som den løpende røyken for renderer-logikk. Visuell
     verifisering av Tauri-vinduet må i praksis skje manuelt hos brukeren
     i starten.
2. **WKWebView-avvik i redigeringen.** CM6, EditableText, caret/caret-cene,
   koblet rulling og utklippstavlen er finpusset mot Chromium. WKWebView har
   egne quirker (selection, fokus, scroll-momentum, font-metrikker i PDF-
   forhåndsvisningen). Vi får **dobbel testflate** (Chromium + WebKit) for
   alltid — ikke bare i migreringen.
3. **db-porteringen er det mest risikofylte enkeltstykket.** `electron/db.cjs`
   (better-sqlite3) må til SQLite via Tauri. To veier:
   - **(b) anbefalt først**: behold JS-logikken, kjør SQL over
     `tauri-plugin-sql` (`execute`/`select` med parametre). Transaksjoner
     via begin/commit. Minst drift, gjør alt db.cjs-logikken gjør i dag.
   - (a) senere: flytt datatilgangen til Rust-kommandoer (renere, men alt
     må skrives om og verifiseres).
   Kritiske hensyn: eksisterende db-filer skal åpnes **uendret** (migreringer
   = PRAGMA + ALTER, WAL-modus, krypterte `salmeLogin`-verdier, salmecache,
   bibliotek-synken). Verifiser med en db-diff-probe mot en ekte kopi av en
   bruker-db før vi kaller pariteten ferdig.
4. **Rust i hverdagen.** Hvert nytt API blir en Rust-kommando + capability.
   Den løpende endringsrytmen (mange små agent-runder, rask iterasjon) går
   tregere i Rust enn i JS/CJS. Med bare «plugin-sql fra JS»-valget over er
   Rust-flaten liten, men ikke null (filer, menyer, HTTP/WS, trash).
5. **myPresenter-veien.** «Send til myPresenter» bruker Node-WS fra
   Electron-main for å unngå Origin-avvisningen (403-by-design). I Tauri
   må den samme bevisste regelen løses med en Rust-side HTTP/WS-kommando
   (uten Origin-header) — ny kodebane, mock-verifisering som i dag.
6. **Mac-puss.** Vibrancy (window-vibrancy-crate), hiddenInset-traffic
   lights og nativeTheme-synk er mulig, men mindre polert enn Electron.
   Meny-API-et i Tauri v2 dekker mac-menyen (byggMeny, accelerators,
   checkbokser), men dynamisk tilstand (app:meny-tilstand) må hoppe
   event-basert inn i Rust-menyen.
7. **Quit-flow.** Dagens flyt (preventDefault → app:save-then-close →
   force-close → app.exit(0)) må gjenskapes med
   `CloseRequested`-hendelsen + prevent + renderer-lagring — allerede
   velprøvd i Electron, men må testes på nytt i Tauri.
8. **CI/release.** Rust-bygg av mac/win/linux er tregere og trenger
   systemdeps (WebKit/GTK-headere) på runners. Homebrew-tap og
   release-notes-flyten kan beholdes; oppdateringssjekken byttes til
   updater-pluginen. Container-tester svekkes ytterligere (Rust+WebKit-deps
   finnes ikke i agent-containeren — gate forblir enhet + test:web + CI).
9. **Konvertering (konverter.cjs)** bruker JS-pakker (docx/pdf-parsing) — kan
   sannsynligvis bundle i renderer-en (CJS→ESM-vending) eller som
   sidecar-binær. Må avklares i fase 0 (spike) før estimat låses.

## Fremgangsmåte: parallell shell, samme renderer

Prinsipp: **ingen big-bang**. Tauri-shell legges i `src-tauri/` i repoet på
en branch (`tauri-shell`), bygger mot samme SvelteKit-dist. Electron-appen
forblir produktiv og testreferanse til paritet er verifisert per modul.

### Fase 0 — avgrensning og spike (1 dag)

- Inventar: grep alle `ipcMain.handle`-navn og preload-funksjoner, lag
  matrisen «API → Tauri-ekvivalent (plugin/kommando/ikke relevant)».
- Spike: `tauri init` mot eksisterende build, vindu + tema + web-utgave-
  lastingen. Mål: appen viser hjem-skjermen i WKWebView på Mac.
- Avklar konverter.cjs-strategien (bundle vs sidecar).

### Fase 1 — fil-fundament (1–2 dager)

- Åpne/lagre .liturgi/.limal, dialoger, «Sist brukt», `shell.trashItem` →
  `trash`-crate-kommando, `apneMappe` → reveal-in-Finder-kommando.
- `window.liturgi`-shim implementeres funksjon for funksjon mot `invoke()`
  — renderer-koden forblir uendret.
- Testlinje: åpne en KOPI av en ekte tjeneste, rediger, lagre, gjenåpne,
  diff-filene.

### Fase 2 — db (2–3 dager, høyest risiko)

- tauri-plugin-sql + portert db.cjs (valg (b) over), migreringer, WAL,
  kryptering av salmeLogin uendret.
- Verifisering: schema-diff + innholds-diff mot Electron-versjonens db
  på samme fil, salme-henting, bibliotek-synk, historikk.

### Fase 3 — menyer, quit-flow, vindu (2–3 dager)

- mac-menyen (byggMeny) i Rust, accelerators, checkbokser,
  app:meny-tilstand som events.
- Quit-flyten (CloseRequested + lagre-dirty-dokumenter + force-close).
- Vibrancy + hiddenInset + tema-synk (window-vibrancy-crate).
- Testlinje: alle fire lukkeveiene (direkte, «Lukk uten å lagre», «Lagre»,
  kryss på ikke-aktiv) — samme krav som i dag.

### Fase 4 — nett-tjenester (1–2 dager)

- Salmedatabase-API, bibel-proxy (kirkeåret) og myPresenter-WS som
  Rust-kommandoer (ingen Origin-header), cookie-håndtering som i dag.
- Testlinje: registreringsflyt mot salmedb-mock, myPresenter mot mock
  (samme e2e-mønster som mypresenter-branchen).

### Fase 5 — konvertering + malverktøy (1–2 dager)

- konverter.cjs (bundle/sidecar etter fase 0-avklaring), limal-skillens
  validering mot Tauri-versjonen.

### Fase 6 — bygg, CI, release (1–2 dager)

- GitHub Actions matrix (mac/win/linux), usignert DMG som i dag,
  updater-pluginen bytter ut versjonssjekken, Homebrew-tap.
- Byggnr-mønsteret (YYYYMMDD.HHMM) beholdes — Rust-bygg kan lese samme
  env/file-rute.

### Fase 7 — paritetsmatrise og bytte (løpende)

- Per modul: «fungerer identisk i Tauri» ✗→✓ (tekstredigering/CM6, eksport
  Word/PDF/PPTX, forhåndsvisning, salmer, kirkeår, forberedelse,
  dynamiske felter, vim, kommandosenteret, mobilvisning).
- Første intern-versjon til deg: verifisering per modul i daglig bruk
  (samme mønster som i dag — du er testreferansen).
- Elektron-appen avvikles først når paritetsmatrisen er full og du har
  kjørt en hel gudstjenestesyklus (planlegging → eksport → skjerm) på
  Tauri-versjonen.

## Estimat

- Fundament + daglig brukbar (fase 0–3): ~1–2 uker agentarbeid + dine
  Mac-verifiseringer underveis.
- Full paritet inkl. nett-tjenester/konvertering/CI: ytterligere 1–2 uker.
- Den usikre posten er WKWebView-avvikene i redigeringsflaten — de oppdages
  først i ekte bruk og kan koste ekstra finpussrunder.

## Åpne valg til brukeren

1. **Stå i Electron og hopp over?** Filstørrelsen er den reelle gevinsten;
   minne og oppdatering er bonus. Hvis DMG-størrelsen ikke plage deg, er
   kostnaden (testverktøy + dobbel webview-flater + Rust) reell.
2. **Mål-plattformer**: mac først som i dag, eller mac+win+linux fra dag
   én i CI?
3. **db-strategi**: plugin-sql fra JS først (anbefalt), Rust-kommandoer
   senere — eller Rust med en gang?
4. **Repo-form**: Tauri-shell i samme repo (`src-tauri/` + branch) eller
   nytt repo som tar avhengighet til dette? Samme repo anbefales — delte
   filer (renderer, maler, docs) holdes i sync.
5. **Oppdateringssjekk**: beholde dagens «søk etter ny versjon»-flyt først
   og updater-plugin senere, eller direkte på updater?
