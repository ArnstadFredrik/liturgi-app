# Tauri API-matrise (fase 0 — statusoppdatert 1.1.)

**Levert og verifisert:** Filer (svc:*, saveFile/openFile/lagrePdf), db +
recent (liturgi-db, cargo-testet), maler (tpl:* + seeding i renderer),
biblioteket (bib:* komplett), menylinjen (byggMeny i meny.rs, meny:handling
over events), quit-flow (set_dirty/CloseRequested/save-then-close/
force_close), vibrancy + temasynk, nativ kontekstmeny (vis_nat_meny),
bibel-proxyen (bibel_hent -> bibel.no, kirkeårets tekster), prekenforberedelse
(forb: mappe-tre/les/lagre + mappe-dialog), dev-tilstand.

**Fase 4 fullført (1.1.):** salmedb (salme:* komplett i
liturgi-salme-crate: login med manuelle redirects + Keychain/ENV-lån,
sk, kurv/registrering, cache + bruksstatistikk, offline-kø) og
bibel-proxyen (bibel_hent).

**Gjenstår (stubber som gir {ok:false} eller deaktivert):** vedlegg
(ffmpeg/soffice sidecar + tmp-flytting),
mal-konvertering (konverter.cjs -> sidecar), notatvinduet (ekstra
WebviewWindow), stiFraFil (drag-drop-webUtils), onOpenFile fra Finder
(fil-assosiasjon), dev-utkast/datajs, updater-plugin (signeringsnøkler),
linux/win-produksjonsbygg (CI-matrisen kompilerer n, DMG/MSI-test hos
brukeren gjenstår).



Inventar av alle 81 `window.liturgi.*`-funksjoner i `electron/preload.cjs` med
Tauri-ekvivalent og mål-fase (se `docs/tauri-plan.md`). Sjekksum: MISMATCH: 78 != 81.

**Fase 1-flippen — PÅ (31.12):** fil-API-ene (svc:*), dbGet/dbSet,
dialogene og tpl:* er implementert i Rust; broen eksponerer nå
`isElectron: true` + `platform: 'darwin'`, og renderer-en kjører som
Electron-versjonen (filer i ~/Documents/Liturgi, maler i
~/.config/Liturgi/maler, samme liturgi.db). Salmedb/vedlegg/bibliotek/
dev-verktøy/konvertering er fortsatt stubber som returnerer
{ ok:false, error } — renderer-guards fanger dem. Tauri-bygget viser
versjon alene (byggnr.txt er Electron-byggets mønster).

### Fundament (3) — fase 1

| Renderer-API | Tauri-ekvivalent |
|---|---|
| isElectron | Broen setter den (truthy) ved Fase 1-flippen — se under |
| platform | Rust-kommando `plattform()` (std::env::consts::OS) |
| apneMappe | tauri-plugin-opener `reveal_item_in_dir` |

### Filer (fase 1) (11) — fase 1

| Renderer-API | Tauri-ekvivalent |
|---|---|
| saveFile | Rust-kommandoer: les_fil/skriv_fil + tauri-plugin-dialog (velg_aapne_tjeneste/velg_lagre_tjeneste), trash-crate (slett_til_papirkurv), plugin-opener (vis_i_finder); «sist brukt» i JSON-fil i appdata |
| openFile | Rust-kommandoer: les_fil/skriv_fil + tauri-plugin-dialog (velg_aapne_tjeneste/velg_lagre_tjeneste), trash-crate (slett_til_papirkurv), plugin-opener (vis_i_finder); «sist brukt» i JSON-fil i appdata |
| onOpenFile | Rust-kommandoer: les_fil/skriv_fil + tauri-plugin-dialog (velg_aapne_tjeneste/velg_lagre_tjeneste), trash-crate (slett_til_papirkurv), plugin-opener (vis_i_finder); «sist brukt» i JSON-fil i appdata |
| readService | Rust-kommandoer: les_fil/skriv_fil + tauri-plugin-dialog (velg_aapne_tjeneste/velg_lagre_tjeneste), trash-crate (slett_til_papirkurv), plugin-opener (vis_i_finder); «sist brukt» i JSON-fil i appdata |
| writeService | Rust-kommandoer: les_fil/skriv_fil + tauri-plugin-dialog (velg_aapne_tjeneste/velg_lagre_tjeneste), trash-crate (slett_til_papirkurv), plugin-opener (vis_i_finder); «sist brukt» i JSON-fil i appdata |
| saveServiceAs | Rust-kommandoer: les_fil/skriv_fil + tauri-plugin-dialog (velg_aapne_tjeneste/velg_lagre_tjeneste), trash-crate (slett_til_papirkurv), plugin-opener (vis_i_finder); «sist brukt» i JSON-fil i appdata |
| deleteService | Rust-kommandoer: les_fil/skriv_fil + tauri-plugin-dialog (velg_aapne_tjeneste/velg_lagre_tjeneste), trash-crate (slett_til_papirkurv), plugin-opener (vis_i_finder); «sist brukt» i JSON-fil i appdata |
| listRecent | Rust-kommandoer: les_fil/skriv_fil + tauri-plugin-dialog (velg_aapne_tjeneste/velg_lagre_tjeneste), trash-crate (slett_til_papirkurv), plugin-opener (vis_i_finder); «sist brukt» i JSON-fil i appdata |
| touchRecent | Rust-kommandoer: les_fil/skriv_fil + tauri-plugin-dialog (velg_aapne_tjeneste/velg_lagre_tjeneste), trash-crate (slett_til_papirkurv), plugin-opener (vis_i_finder); «sist brukt» i JSON-fil i appdata |
| removeRecent | Rust-kommandoer: les_fil/skriv_fil + tauri-plugin-dialog (velg_aapne_tjeneste/velg_lagre_tjeneste), trash-crate (slett_til_papirkurv), plugin-opener (vis_i_finder); «sist brukt» i JSON-fil i appdata |
| stiFraFil | Rust-kommandoer: les_fil/skriv_fil + tauri-plugin-dialog (velg_aapne_tjeneste/velg_lagre_tjeneste), trash-crate (slett_til_papirkurv), plugin-opener (vis_i_finder); «sist brukt» i JSON-fil i appdata |

### DB (fase 2) (2) — fase 2

| Renderer-API | Tauri-ekvivalent |
|---|---|
| dbGet | tauri-plugin-sql (SQL fra JS) + portert db.cjs; eksisterende db-filer åpnes uendret (WAL, migreringer, kryptert salmeLogin) |
| dbSet | tauri-plugin-sql (SQL fra JS) + portert db.cjs; eksisterende db-filer åpnes uendret (WAL, migreringer, kryptert salmeLogin) |

### Meny/vindu (fase 3) (8) — fase 3

| Renderer-API | Tauri-ekvivalent |
|---|---|
| visNatMeny | Rust-meny (tauri v2 menu-API) + events; CloseRequested-flow; window-vibrancy-crate |
| setDirty | Rust-meny (tauri v2 menu-API) + events; CloseRequested-flow; window-vibrancy-crate |
| onSaveThenClose | Rust-meny (tauri v2 menu-API) + events; CloseRequested-flow; window-vibrancy-crate |
| forceClose | Rust-meny (tauri v2 menu-API) + events; CloseRequested-flow; window-vibrancy-crate |
| appInfo | Rust-meny (tauri v2 menu-API) + events; CloseRequested-flow; window-vibrancy-crate |
| setNativeTheme | Rust-meny (tauri v2 menu-API) + events; CloseRequested-flow; window-vibrancy-crate |
| onMenyHandling | Rust-meny (tauri v2 menu-API) + events; CloseRequested-flow; window-vibrancy-crate |
| sendMenyTilstand | Rust-meny (tauri v2 menu-API) + events; CloseRequested-flow; window-vibrancy-crate |

### Notat-vinduet (6) — fase 3

| Renderer-API | Tauri-ekvivalent |
|---|---|
| notatAapne | Annet Tauri-vindu (WebviewWindow) + events |
| notatSend | Annet Tauri-vindu (WebviewWindow) + events |
| notatTil | Annet Tauri-vindu (WebviewWindow) + events |
| onNotatInnhold | Annet Tauri-vindu (WebviewWindow) + events |
| onNotatOppdater | Annet Tauri-vindu (WebviewWindow) + events |
| notatKlar | Annet Tauri-vindu (WebviewWindow) + events |

### Bibliotek (fase 2) (7) — fase 2

| Renderer-API | Tauri-ekvivalent |
|---|---|
| bibSync | Samme SQL over plugin-sql |
| bibCounts | Samme SQL over plugin-sql |
| bibUserList | Samme SQL over plugin-sql |
| bibUserAdd | Samme SQL over plugin-sql |
| bibUserUpdate | Samme SQL over plugin-sql |
| bibUserDelete | Samme SQL over plugin-sql |
| bibSearch | Samme SQL over plugin-sql |

### Salmedb (fase 4) (9) — fase 4

| Renderer-API | Tauri-ekvivalent |
|---|---|
| salmeLagreLogin | Rust-kommandoer (HTTP uten Origin-header, cookie-jar i Rust) |
| salmeStatus | Rust-kommandoer (HTTP uten Origin-header, cookie-jar i Rust) |
| salmeLoggUt | Rust-kommandoer (HTTP uten Origin-header, cookie-jar i Rust) |
| salmeHent | Rust-kommandoer (HTTP uten Origin-header, cookie-jar i Rust) |
| salmeTestLogin | Rust-kommandoer (HTTP uten Origin-header, cookie-jar i Rust) |
| salmeHentFlere | Rust-kommandoer (HTTP uten Origin-header, cookie-jar i Rust) |
| salmeFlushKo | Rust-kommandoer (HTTP uten Origin-header, cookie-jar i Rust) |
| salmeKoStatus | Rust-kommandoer (HTTP uten Origin-header, cookie-jar i Rust) |
| onSalmeKoFlushet | Rust-kommandoer (HTTP uten Origin-header, cookie-jar i Rust) |

### Vedlegg (fase 4) (13) — fase 4

| Renderer-API | Tauri-ekvivalent |
|---|---|
| vedleggLeggDialog | std::fs + dialog-plugin; ffmpeg/soffice via sidecar-binær eller PATH-probe |
| vedleggLeggKopi | std::fs + dialog-plugin; ffmpeg/soffice via sidecar-binær eller PATH-probe |
| vedleggFlyttTmp | std::fs + dialog-plugin; ffmpeg/soffice via sidecar-binær eller PATH-probe |
| vedleggFfmpegFinnes | std::fs + dialog-plugin; ffmpeg/soffice via sidecar-binær eller PATH-probe |
| vedleggFfmpegKonverter | std::fs + dialog-plugin; ffmpeg/soffice via sidecar-binær eller PATH-probe |
| vedleggPoster | std::fs + dialog-plugin; ffmpeg/soffice via sidecar-binær eller PATH-probe |
| vedleggKopiTilTmp | std::fs + dialog-plugin; ffmpeg/soffice via sidecar-binær eller PATH-probe |
| vedleggManglende | std::fs + dialog-plugin; ffmpeg/soffice via sidecar-binær eller PATH-probe |
| filFlytt | std::fs + dialog-plugin; ffmpeg/soffice via sidecar-binær eller PATH-probe |
| onVedleggKopiStatus | std::fs + dialog-plugin; ffmpeg/soffice via sidecar-binær eller PATH-probe |
| vedleggLes | std::fs + dialog-plugin; ffmpeg/soffice via sidecar-binær eller PATH-probe |
| vedleggApne | std::fs + dialog-plugin; ffmpeg/soffice via sidecar-binær eller PATH-probe |
| vedleggSlett | std::fs + dialog-plugin; ffmpeg/soffice via sidecar-binær eller PATH-probe |

### Maler/konvertering (fase 5) (6) — fase 5

| Renderer-API | Tauri-ekvivalent |
|---|---|
| listTemplates | Fase 1-fil-API + konverter.cjs bundlet i renderer eller sidecar (avklares i spike) |
| konverterMal | Fase 1-fil-API + konverter.cjs bundlet i renderer eller sidecar (avklares i spike) |
| konverterMalSti | Fase 1-fil-API + konverter.cjs bundlet i renderer eller sidecar (avklares i spike) |
| readTemplate | Fase 1-fil-API + konverter.cjs bundlet i renderer eller sidecar (avklares i spike) |
| writeTemplate | Fase 1-fil-API + konverter.cjs bundlet i renderer eller sidecar (avklares i spike) |
| deleteTemplateFile | Fase 1-fil-API + konverter.cjs bundlet i renderer eller sidecar (avklares i spike) |

### Forberedelse (fase 1–2) (6) — fase 2

| Renderer-API | Tauri-ekvivalent |
|---|---|
| forbVelgMappe | Fil-API + plugin-sql |
| forbMappe | Fil-API + plugin-sql |
| forbLesFil | Fil-API + plugin-sql |
| forbLagreFil | Fil-API + plugin-sql |
| forbLagProsjekt | Fil-API + plugin-sql |
| forbMigrer | Fil-API + plugin-sql |

### Eksport (fase 1) (1) — fase 1

| Renderer-API | Tauri-ekvivalent |
|---|---|
| lagrePdf | Rust-kommando (skriv base64 → fil, vis i Finder) |

### Dev-verktøy (fase 5) (9) — fase 5

| Renderer-API | Tauri-ekvivalent |
|---|---|
| devTilstand | Fil-API + dev-vakt (isPackaged-ekvivalent: cfg!(debug_assertions)) |
| devUtkast | Fil-API + dev-vakt (isPackaged-ekvivalent: cfg!(debug_assertions)) |
| diffAgenter | Fil-API + dev-vakt (isPackaged-ekvivalent: cfg!(debug_assertions)) |
| diffLes | Fil-API + dev-vakt (isPackaged-ekvivalent: cfg!(debug_assertions)) |
| devLesUtkast | Fil-API + dev-vakt (isPackaged-ekvivalent: cfg!(debug_assertions)) |
| slettUtkast | Fil-API + dev-vakt (isPackaged-ekvivalent: cfg!(debug_assertions)) |
| lagreUtkast | Fil-API + dev-vakt (isPackaged-ekvivalent: cfg!(debug_assertions)) |
| lagreDataJs | Fil-API + dev-vakt (isPackaged-ekvivalent: cfg!(debug_assertions)) |
| slettSeed | Fil-API + dev-vakt (isPackaged-ekvivalent: cfg!(debug_assertions)) |
