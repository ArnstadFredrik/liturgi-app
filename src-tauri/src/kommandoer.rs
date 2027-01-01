//! Tauri-kommandoer (fase 1+2) — egen fil fordi kommandoer i lib.rs
//! kan ikke vre `pub` (dokumentert v2-begrensning: makro-glue genererer
//! `pub use __cmd__*` som kolliderer i samme modul — E0255).
//! Kontrakt: samme `{ ok, ... }`-former som Electron-IPC-handlerne.
use base64::Engine;
use serde_json::{json, Value};
use std::fs;
use std::path::PathBuf;
use tauri::menu::{MenuItem, PredefinedMenuItem};
use tauri::Emitter;
use tauri::Manager;

type Res = Result<Value, String>;

fn feil(e: impl std::fmt::Display) -> String {
    format!("{e}")
}

/// { ok: true, ...felter }
fn ok_map(felter: Value) -> Value {
    let mut m = json!({"ok": true});
    if let (Value::Object(base), Value::Object(ekstra)) = (&mut m, felter) {
        for (k, v) in ekstra {
            base.insert(k, v);
        }
    }
    m
}

/// { ok: false, error }
fn ok_feil(e: impl std::fmt::Display) -> Value {
    json!({"ok": false, "error": format!("{e}")})
}

/// Dokumentmappen (dirs::document_dir() er Option — pakkes til feil).
fn dokument_mappe() -> Result<PathBuf, String> {
    dirs::document_dir().ok_or_else(|| "fant ikke Documents-mappen".to_string())
}

/// Gudstjenestemappen: ~/Documents/Liturgi (som servicesDir() i main.cjs).
fn services_dir() -> Result<PathBuf, String> {
    let doc = dokument_mappe()?;
    let m = doc.join("Liturgi");
    let _ = fs::create_dir_all(&m);
    Ok(m)
}

fn les_tekst(sti: &str) -> Res {
    match fs::read_to_string(sti) {
        Ok(json) => Ok(ok_map(json!({"json": json, "filePath": sti}))),
        Err(e) => Ok(ok_feil(e)),
    }
}

fn skriv_tekst(sti: &str, innhold: &str) -> Res {
    if let Some(mappe) = PathBuf::from(sti).parent() {
        let _ = fs::create_dir_all(mappe);
    }
    match fs::write(sti, innhold) {
        Ok(()) => Ok(ok_map(json!({"filePath": sti}))),
        Err(e) => Ok(ok_feil(e)),
    }
}

// ---------- gudtjenester som filer (svc:*) ----------

/// svc:read
#[tauri::command]
pub fn svc_les(sti: String) -> Res {
    les_tekst(&sti)
}

/// svc:write — skriver + oppretter mapper.
#[tauri::command]
pub fn svc_skriv(sti: String, json: String) -> Res {
    skriv_tekst(&sti, &json)
}

/// svc:save-as — lagre som-dialog med forslag (Documents/Liturgi/…).
#[tauri::command]
pub async fn svc_lagre_som(app: tauri::AppHandle, default_name: String, json: String) -> Res {
    use tauri_plugin_dialog::DialogExt;
    let mappe = services_dir()?;
    let (sender, mottaker) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .set_title("Lagre liturgi")
        .set_directory(&mappe)
        .set_file_name(&default_name)
        .save_file(move |sti| {
            let _ = sender.send(sti.map(|s| s.to_string()));
        });
    match mottaker.recv().map_err(feil)? {
        None => Ok(json!({"ok": false, "canceled": true})),
        Some(sti) => skriv_tekst(&sti, &json),
    }
}

/// svc:delete — flytt til papirkurven (aldri rm).
#[tauri::command]
pub fn svc_slett(sti: String) -> Res {
    match trash::delete(&sti) {
        Ok(()) => Ok(json!({"ok": true})),
        Err(e) => Ok(ok_feil(e)),
    }
}

// ---------- lagre fil (liturgi:save-file — Word/PDF/JSON-eksport m.fl.) ----------

/// liturgi:save-file — payload { defaultName, json, testPath?, filters? }.
#[tauri::command]
pub async fn lagre_fil(app: tauri::AppHandle, payload: Value) -> Res {
    use tauri_plugin_dialog::DialogExt;
    let default_name = payload
        .get("defaultName")
        .and_then(|v| v.as_str())
        .unwrap_or("gudtjeneste.liturgi")
        .to_string();
    let json = payload
        .get("json")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if let Some(test_sti) = payload.get("testPath").and_then(|v| v.as_str()) {
        // direkte-skriv (automatisert testing) — ingen dialog
        return skriv_tekst(test_sti, &json);
    }
    let (sender, mottaker) = std::sync::mpsc::channel();
    let mut dialog = app.dialog().file().set_title("Lagre liturgi");
    if default_name.ends_with(".json") {
        dialog = dialog.add_filter("JSON", &["json"]);
    } else {
        dialog = dialog
            .add_filter("Liturgi-filer", &["liturgi", "limal"])
            .add_filter("JSON", &["json"]);
    }
    dialog = dialog.set_directory(dokument_mappe()?);
    dialog = dialog.set_file_name(&default_name);
    dialog.save_file(move |sti| {
        let _ = sender.send(sti.map(|s| s.to_string()));
    });
    match mottaker.recv().map_err(feil)? {
        None => Ok(json!({"ok": false, "canceled": true})),
        Some(sti) => skriv_tekst(&sti, &json),
    }
}

/// liturgi:open-file — åpne-dialog (liturgi/limal/json), { json, filePath }.
#[tauri::command]
pub async fn aapne_fil(app: tauri::AppHandle) -> Res {
    use tauri_plugin_dialog::DialogExt;
    let (sender, mottaker) = std::sync::mpsc::channel();
    let dok = dokument_mappe()?;
    app.dialog()
        .file()
        .set_title("Åpne liturgi")
        .add_filter("Liturgi-filer", &["liturgi", "limal", "json"])
        .set_directory(dok)
        .pick_file(move |sti| {
            let _ = sender.send(sti.map(|s| s.to_string()));
        });
    match mottaker.recv().map_err(feil)? {
        None => Ok(json!({"ok": false, "canceled": true})),
        Some(sti) => les_tekst(&sti),
    }
}

/// eksport:lagre-pdf — { base64, filnavn, sti? } → skriv binær ved siden av
/// tjenesten (eller i Documents/Liturgi som i Electron).
#[tauri::command]
pub fn lagre_pdf(base64_data: String, filnavn: String, sti: Option<String>) -> Res {
    let dir = match sti {
        Some(s) => PathBuf::from(&s)
            .parent()
            .map(|p| p.to_path_buf())
            .unwrap_or_else(|| PathBuf::from(&s)),
        None => dokument_mappe()?.join("Liturgi"),
    };
    fs::create_dir_all(&dir).map_err(feil)?;
    let m = dir.join(&filnavn);
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(&base64_data)
        .map_err(feil)?;
    fs::write(&m, bytes).map_err(feil)?;
    Ok(ok_map(json!({"filePath": m.to_string_lossy()})))
}

// ---------- db + «sist brukt» (liturgi-db-crate) ----------

/// db:get — parsed JSON-verdi (null hvis nøkkelen mangler).
#[tauri::command]
pub fn db_hent(nokkel: String) -> Res {
    match liturgi_db::db_get(&nokkel) {
        Ok(verdi) => Ok(ok_map(json!({ "value": verdi }))),
        Err(e) => Ok(ok_feil(e)),
    }
}

/// db:set
#[tauri::command]
pub fn db_sett(nokkel: String, verdi: Value) -> Res {
    match liturgi_db::db_set(&nokkel, &verdi) {
        Ok(()) => Ok(json!({ "ok": true })),
        Err(e) => Ok(ok_feil(e)),
    }
}

/// rec:list
#[tauri::command]
pub fn nylig_liste() -> Res {
    match liturgi_db::rec_list(8) {
        Ok(list) => Ok(ok_map(json!({ "list": list }))),
        Err(e) => Ok(ok_feil(e)),
    }
}

/// rec:touch
#[tauri::command]
pub fn nylig_beror(sti: String, navn: String, dato: String, kirkeaar: String) -> Res {
    match liturgi_db::rec_touch(&sti, &navn, &dato, &kirkeaar) {
        Ok(()) => Ok(json!({ "ok": true })),
        Err(e) => Ok(ok_feil(e)),
    }
}

/// rec:remove
#[tauri::command]
pub fn nylig_fjern(sti: String) -> Res {
    match liturgi_db::rec_remove(&sti) {
        Ok(()) => Ok(json!({ "ok": true })),
        Err(e) => Ok(ok_feil(e)),
    }
}

// ---------- generiske fil-hjelpere ----------

/// Les filinnhold som tekst, { json, filePath }.
#[tauri::command]
pub fn les_fil(sti: String) -> Res {
    les_tekst(&sti)
}

/// Skriv filinnhold (tekst). Oppretter nødvendige mapper.
#[tauri::command]
pub fn skriv_fil(sti: String, innhold: String) -> Res {
    skriv_tekst(&sti, &innhold)
}

/// Eksistenssjekk av sti.
#[tauri::command]
pub fn finnes(sti: String) -> bool {
    fs::exists(&sti).unwrap_or(false)
}

/// Flytt fil til papirkurven (Aldri rm-regelen — samme kontrakt som
/// `shell.trashItem` i Electron).
#[tauri::command]
pub fn slett_til_papirkurv(sti: String) -> Res {
    match trash::delete(&sti) {
        Ok(()) => Ok(json!({ "ok": true })),
        Err(e) => Ok(ok_feil(e)),
    }
}

/// Vis filen i Finder/Explorer/Files.
#[tauri::command]
pub fn vis_i_finder(_app: tauri::AppHandle, sti: String) -> Result<(), String> {
    let p = PathBuf::from(&sti);
    #[cfg(target_os = "macos")]
    {
        tauri_plugin_opener::reveal_item_in_dir(&p).map_err(feil)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = _app;
        let _ = p;
        Ok(())
    }
}

/// Plattformnavn ('macos' | 'windows' | 'linux').
#[tauri::command]
pub fn plattform() -> String {
    std::env::consts::OS.to_string()
}

// ---------- diagnostikk: webview-feiler pipet til terminalen ----------

/// JS-feil fra webview (console.error/window.onerror/unhandledrejection)
/// — skrives til stderr slik at `npm run tauri:dev` viser dem.
#[tauri::command]
pub fn js_feil(melding: String) -> Res {
    eprintln!("[liturgi-webview] {melding}");
    Ok(json!({"ok": true}))
}

/// app:info — versjon + byggnummer (samme form som Electron-handleren,
/// uten ok-wrap: { versjon, bygg }). byggnr.txt skrives foreløpig bare av
/// Electron-bygget; Tauri-bygg viser versjonsnummeret alene.
#[tauri::command]
pub fn app_info(app: tauri::AppHandle) -> Value {
    json!({
        "versjon": app.package_info().version.to_string(),
        "bygg": ""
    })
}

// ---------- maler (tpl:* — lokal maler-mappe, samme regler som main.cjs) ----------

/// Maler-mappen: mac/linux ~/.config/Liturgi/maler/<sub>; windows
/// %APPDATA%\Liturgi\maler\<sub> (identisk med Electron).
fn templates_dir(sub: &str) -> Result<PathBuf, String> {
    let base = if cfg!(windows) {
        let appdata = std::env::var("APPDATA").map_err(feil)?;
        PathBuf::from(appdata)
    } else {
        let home = std::env::var("HOME").map_err(feil)?;
        PathBuf::from(home).join(".config")
    };
    Ok(base.join("Liturgi").join("maler").join(sub))
}

/// readTplMeta: { path, name, mtime } — null for filer som ikke parserer.
fn tpl_meta(sti: &std::path::Path) -> Option<Value> {
    let json = fs::read_to_string(sti).ok()?;
    let d: Value = serde_json::from_str(&json).ok()?;
    let data = if d.get("liturgiFormat").is_some() {
        d.get("data")?.clone()
    } else {
        d
    };
    if data.get("sections").is_none() {
        return None;
    }
    let name = data
        .get("name")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .unwrap_or_else(|| {
            sti.file_stem()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_default()
        });
    let mtime = fs::metadata(sti)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    Some(json!({
        "path": sti.to_string_lossy(),
        "name": name,
        "mtime": mtime
    }))
}

/// Enkel nb-aktig sortering: fold store/små bokstaver og diakritiske tegn
/// (localeCompare('nb') er ikke tilgjengelig i Rust uten full ICU).
fn nb_nokkel(s: &str) -> String {
    s.to_lowercase()
        .chars()
        .map(|c| match c {
            'æ' => 'a',
            'ø' => 'o',
            'å' => 'a',
            'Æ' => 'a',
            'Ø' => 'o',
            'Å' => 'a',
            other => other,
        })
        .collect()
}

/// tpl:list — { ok, dirs, originaler, brukermaler }
#[tauri::command]
pub fn tpl_list() -> Res {
    let les_mappe = |sub: &str| -> Result<Vec<Value>, String> {
        let dir = templates_dir(sub)?;
        fs::create_dir_all(&dir).map_err(feil)?;
        let mut rader: Vec<Value> = fs::read_dir(&dir)
            .map_err(feil)?
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| {
                matches!(
                    p.extension()
                        .and_then(|x| x.to_str())
                        .map(|x| x.to_lowercase())
                        .as_deref(),
                    Some("liturgi") | Some("limal")
                )
            })
            .filter_map(|p| tpl_meta(&p))
            .collect();
        rader.sort_by(|a, b| {
            let ka = nb_nokkel(a["name"].as_str().unwrap_or(""));
            let kb = nb_nokkel(b["name"].as_str().unwrap_or(""));
            ka.cmp(&kb)
        });
        Ok(rader)
    };
    match (les_mappe("originaler"), les_mappe("brukermaler")) {
        (Ok(originaler), Ok(brukermaler)) => {
            let dirs = json!({
                "originaler": templates_dir("originaler").map(|p| p.to_string_lossy().into_owned()).unwrap_or_default(),
                "brukermaler": templates_dir("brukermaler").map(|p| p.to_string_lossy().into_owned()).unwrap_or_default()
            });
            Ok(ok_map(
                json!({ "dirs": dirs, "originaler": originaler, "brukermaler": brukermaler }),
            ))
        }
        (Err(e), _) | (_, Err(e)) => Ok(ok_feil(e)),
    }
}

/// tpl:read — { ok, json, filePath }
#[tauri::command]
pub fn tpl_les(sti: String) -> Res {
    les_tekst(&sti)
}

/// tpl:write — skriver og oppretter mappen.
#[tauri::command]
pub fn tpl_skriv(sti: String, json: String) -> Res {
    skriv_tekst(&sti, &json)
}

/// tpl:delete — flytt til papirkurven (aldri rm).
#[tauri::command]
pub fn tpl_slett(sti: String) -> Res {
    match trash::delete(&sti) {
        Ok(()) => Ok(json!({"ok": true})),
        Err(e) => Ok(ok_feil(e)),
    }
}

// ---------- bibliotek (bib:* — liturgi-db, cargo-testet) ----------

/// bib:sync
#[tauri::command]
pub fn bib_sync(kilde: String, entries: Vec<serde_json::Value>) -> Res {
    match liturgi_db::bib_sync(&kilde, &entries) {
        Ok(()) => Ok(json!({"ok": true})),
        Err(e) => Ok(ok_feil(e)),
    }
}

/// bib:counts — counts + sig i én (som Electron-handleren).
#[tauri::command]
pub fn bib_counts() -> Res {
    match (liturgi_db::bib_counts(), liturgi_db::bib_sig()) {
        (Ok(c), Ok(sig)) => {
            let counts = json!(c
                .iter()
                .map(|(k, n)| (k.clone(), json!(n)))
                .collect::<serde_json::Map<String, Value>>());
            let mut sigm = serde_json::Map::new();
            for (k, n, h) in sig {
                sigm.insert(k, json!({"n": n, "hash": h}));
            }
            Ok(ok_map(
                json!({"counts": counts, "sig": Value::Object(sigm)}),
            ))
        }
        (Err(e), _) | (_, Err(e)) => Ok(ok_feil(e)),
    }
}

/// bib:user:list — nøkkelen er `rows` (samme som Electron-handleren;
/// renderer leser r.rows — 'list' ga tomt bibliotek i Tauri).
#[tauri::command]
pub fn bib_user_list() -> Res {
    match liturgi_db::bib_user_list() {
        Ok(rows) => Ok(ok_map(json!({"rows": rows}))),
        Err(e) => Ok(ok_feil(e)),
    }
}

/// bib:user:add — returnerer ny id (som db.cjs lastInsertRowid).
#[tauri::command]
pub fn bib_user_add(r: serde_json::Value) -> Res {
    match liturgi_db::bib_user_add(&r) {
        Ok(id) => Ok(ok_map(json!({"id": id}))),
        Err(e) => Ok(ok_feil(e)),
    }
}

/// bib:user:update
#[tauri::command]
pub fn bib_user_update(id: i64, r: serde_json::Value) -> Res {
    match liturgi_db::bib_user_update(id, &r) {
        Ok(()) => Ok(json!({"ok": true})),
        Err(e) => Ok(ok_feil(e)),
    }
}

/// bib:user:delete
#[tauri::command]
pub fn bib_user_delete(id: i64) -> Res {
    match liturgi_db::bib_user_delete(id) {
        Ok(()) => Ok(json!({"ok": true})),
        Err(e) => Ok(ok_feil(e)),
    }
}

/// bib:search — nøkkelen er `rows` (som Electron-handleren).
#[tauri::command]
pub fn bib_search(q: String) -> Res {
    match liturgi_db::bib_search(&q, 500) {
        Ok(rows) => Ok(ok_map(json!({"rows": rows}))),
        Err(e) => Ok(ok_feil(e)),
    }
}

// ---------- meny + vindusliv (fase 3) ----------

/// Tilstand for quit-flow og meny (delt via app-state).
pub struct VinduTilstand {
    pub dirty: std::sync::atomic::AtomicBool,
    pub force_lukk: std::sync::atomic::AtomicBool,
    pub sist_meny_json: std::sync::Mutex<String>,
}

/// app:dirty — renderer melder ulagrede endringer (quit-flow-gaten).
#[tauri::command]
pub fn sett_dirty(tilstand: tauri::State<VinduTilstand>, v: bool) -> Res {
    tilstand.dirty.store(v, std::sync::atomic::Ordering::SeqCst);
    Ok(json!({"ok": true}))
}

/// app:meny-tilstand — bygg menylinjen på nytt fra tilstanden
/// (dedupe: identisk JSON = ingen rebuild, som Electron).
#[tauri::command]
pub fn meny_tilstand(
    app: tauri::AppHandle,
    tilstand: tauri::State<VinduTilstand>,
    st: serde_json::Value,
) -> Res {
    let json = serde_json::to_string(&st).unwrap_or_default();
    let mut sist = tilstand.sist_meny_json.lock().map_err(feil)?;
    if *sist == json {
        return Ok(json!({"ok": true}));
    }
    *sist = json;
    drop(sist);
    let meny = crate::meny::bygg_meny(&app, &st).map_err(feil)?;
    app.set_menu(meny).map_err(feil)?;
    Ok(json!({"ok": true}))
}

/// app:force-close — renderer har lagret og ber om avslutning.
#[tauri::command]
pub fn force_close(app: tauri::AppHandle, tilstand: tauri::State<VinduTilstand>) -> Res {
    tilstand
        .force_lukk
        .store(true, std::sync::atomic::Ordering::SeqCst);
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.close();
    }
    Ok(json!({"ok": true}))
}

/// tema:naativ — synk macOS-utseendet med appens tema.
#[tauri::command]
pub fn sett_tema(app: tauri::AppHandle, t: String) -> Res {
    if let Some(win) = app.get_webview_window("main") {
        let tema = if t == "dark" {
            tauri::Theme::Dark
        } else {
            tauri::Theme::Light
        };
        let _ = win.set_theme(Some(tema));
    }
    Ok(json!({"ok": true}))
}

/// ctx:nativ — nativ kontekstmeny av punktene [{id,label,enabled}]/'sep';
/// klikk sendes tilbake som meny:handling (samme rute som menylinjen).
#[tauri::command]
pub fn vis_nat_meny(app: tauri::AppHandle, punkter: Vec<serde_json::Value>) -> Res {
    let meny = tauri::menu::Menu::new(&app).map_err(feil)?;
    for p in &punkter {
        if p.as_str() == Some("sep") {
            meny.append(&PredefinedMenuItem::separator(&app).map_err(feil)?)
                .map_err(feil)?;
            continue;
        }
        let id = p
            .get("id")
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .to_string();
        let label = p
            .get("label")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let enabled = p.get("enabled").and_then(|v| v.as_bool()).unwrap_or(true);
        meny.append(&MenuItem::with_id(&app, id, label, enabled, None::<&str>).map_err(feil)?)
            .map_err(feil)?;
    }
    if let Some(win) = app.get_webview_window("main") {
        win.popup_menu(&meny).map_err(feil)?;
    }
    Ok(json!({"ok": true}))
}

// ---------- bibel-proxyen (kirkeårets tekster) ----------

/// /api/bibel/* i Electron er en lokal HTTP-proxy til bibel.no. I Tauri
/// henter Rust-kommandoen direkte (uten Origin-header, som Node-fetch):
/// GET https://bibel.no/nettbibelen/<sti>.
#[tauri::command]
pub async fn bibel_hent(sti: String) -> Res {
    // sti er allerede renset av kalleren (kirkeaar.js bygger den)
    if sti.contains("..") || !sti.starts_with("kirkearets-tekster/") {
        return Ok(ok_feil("ugyldig sti"));
    }
    let url = format!("https://bibel.no/nettbibelen/{sti}");
    let klient = reqwest::Client::new();
    match klient
        .get(&url)
        .header("user-agent", "Mozilla/5.0 (liturgi-app)")
        .send()
        .await
    {
        Ok(r) => match r.text().await {
            Ok(html) => Ok(ok_map(json!({"html": html}))),
            Err(e) => Ok(ok_feil(e)),
        },
        Err(e) => Ok(ok_feil(e)),
    }
}

// ---------- prekenforberedelse (forb:*) + dev-verktøy (dev:*) ----------

/// forb:velg-mappe — mappe-dialog.
#[tauri::command]
pub async fn forb_velg_mappe(app: tauri::AppHandle) -> Res {
    use tauri_plugin_dialog::DialogExt;
    let (sender, mottaker) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .set_title("Velg prekenforberedelse-mappe")
        .pick_folder(move |sti| {
            let _ = sender.send(sti.map(|s| s.to_string()));
        });
    Ok(ok_map(json!({"sti": mottaker.recv().map_err(feil)?})))
}

/// forb:mappe — liste mappeinnhold (mapper + filer) for mappe-treet.
#[tauri::command]
pub fn forb_mappe(sti: String) -> Res {
    let les = || -> Result<Vec<Value>, String> {
        let mut rader: Vec<Value> = Vec::new();
        for e in fs::read_dir(&sti).map_err(feil)? {
            let e = e.map_err(feil)?;
            let p = e.path();
            let navn = p
                .file_name()
                .map(|x| x.to_string_lossy().to_string())
                .unwrap_or_default();
            if navn.starts_with('.') {
                continue;
            }
            if p.is_dir() {
                rader.push(json!({"navn": navn, "sti": p.to_string_lossy(), "mappe": true}));
            } else if matches!(
                p.extension()
                    .and_then(|x| x.to_str())
                    .map(|x| x.to_lowercase())
                    .as_deref(),
                Some("md") | Some("txt") | Some("docx")
            ) {
                rader.push(json!({"navn": navn, "sti": p.to_string_lossy(), "mappe": false}));
            }
        }
        rader.sort_by(|a, b| {
            a["navn"]
                .as_str()
                .unwrap_or("")
                .to_lowercase()
                .cmp(&b["navn"].as_str().unwrap_or("").to_lowercase())
        });
        Ok(rader)
    };
    match les() {
        Ok(list) => Ok(ok_map(json!({"list": list}))),
        Err(e) => Ok(ok_feil(e)),
    }
}

/// forb:les-fil
#[tauri::command]
pub fn forb_les_fil(sti: String) -> Res {
    les_tekst(&sti)
}

/// forb:lagre-fil
#[tauri::command]
pub fn forb_lagre_fil(sti: String, tekst: String) -> Res {
    skriv_tekst(&sti, &tekst)
}

/// dev:tilstand — samme nøkkel som Electron ({ devModus }): dev-verktøyene
/// er skrudd av i pakkede bygg (cfg!(debug_assertions) = isPackaged-ekvivalent).
#[tauri::command]
pub fn dev_tilstand() -> Res {
    Ok(ok_map(json!({"devModus": cfg!(debug_assertions)})))
}

// ---------- salmedatabasen (salme:* — liturgi-salme, fase 4) ----------

use std::sync::OnceLock;

/// Delen sesjonsklienten (cookies + innlogget-tid) mellom kommandoene.
use liturgi_salme::urlskjerm;

static SALME_KLIENT: OnceLock<liturgi_salme::SalmeKlient> = OnceLock::new();

fn salme_klient() -> &'static liturgi_salme::SalmeKlient {
    SALME_KLIENT.get_or_init(liturgi_salme::SalmeKlient::ny)
}

async fn sikre_sesjon(klient: &liturgi_salme::SalmeKlient) -> Result<(), String> {
    let naa = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    let utløpt = {
        let t = klient.innlogget_tid.lock().map_err(feil)?;
        naa - *t > 10 * 60 * 1000
    };
    let login = liturgi_salme::hent_login()?;
    let (user, pass) = match login {
        Some((u, p)) => (u, p),
        None => return Err("Ikke konfigurert".to_string()),
    };
    if utløpt || pass.is_empty() && std::env::var("LITURGI_SALME_PASS").is_err() {
        // re-login (oppfrisker sesjonen)
    }
    klient.logg_inn(&user, &pass).await
}

/// salme:hent — { nr, tittel, dato, navn } -> salmetekst (cache-frst).
#[tauri::command]
pub async fn salme_hent(payload: serde_json::Value) -> Res {
    let nr = liturgi_salme::normaliser_nr(payload.get("nr").and_then(|v| v.as_str()).unwrap_or(""));
    let tittel = payload
        .get("tittel")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let dato = payload
        .get("dato")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let navn = payload
        .get("navn")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if nr.is_empty() && tittel.is_empty() {
        return Ok(ok_feil("Fyll inn salmenummer eller tittel"));
    }
    let login = liturgi_salme::hent_login();
    if matches!(login, Ok(None)) || matches!(login, Ok(Some((u, _))) if u.is_empty()) {
        return Ok(ok_feil("Innlogging til salmedatabasen kreves"));
    }
    let q = json!({"nr": nr, "tittel": tittel});
    // 1) cache: gyldig treff leveres umiddelbart (TONO-registreres i bakgrunnen)
    let cachet = liturgi_salme::cache_treff(&q);
    if liturgi_salme::gyldig_treff(&q, cachet.as_ref()) {
        let c = cachet.unwrap();
        liturgi_salme::registrer_bruk(&q, &dato);
        liturgi_salme::legg_i_ko(
            &[c.get("mediaid")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string()],
            &dato,
            &navn,
        );
        let nr_ut =
            liturgi_salme::nos13_nr(c.get("productno").and_then(|v| v.as_str()).unwrap_or(""));
        return Ok(ok_map(json!({
            "cachet": true,
            "tittel": c.get("tittel").cloned().unwrap_or(Value::Null),
            "tittel2": c.get("tittel2").cloned().unwrap_or(Value::Null),
            "nr": if nr_ut.is_empty() { c.get("nr").cloned().unwrap_or(json!("")) } else { json!(nr_ut) },
            "tekst": c.get("tekst").cloned().unwrap_or(Value::Null),
            "tekstForfatter": c.get("tekstForfatter").cloned().unwrap_or(Value::Null),
            "melodi": c.get("melodi").cloned().unwrap_or(Value::Null),
            "rettighet": c.get("rettighet").cloned().unwrap_or(Value::Null),
            "mediaid": c.get("mediaid").cloned().unwrap_or(Value::Null)
        })));
    }
    // 2) vanlig vei: sesjon + sk + registrering + tekst
    let klient = salme_klient();
    if let Err(e) = sikre_sesjon(klient).await {
        return Ok(ok_feil(e));
    }
    // sk: nummer frst, filtrer p eksakt nummer, tittel-fallback
    let mut treff = match klient.soek(&nr, "").await {
        Ok(t) => liturgi_salme::filtrer_paa_nummer(&t, &nr),
        Err(e) => return Ok(ok_feil(e)),
    };
    if treff.is_empty() && !tittel.is_empty() {
        treff = match klient.soek("", &tittel).await {
            Ok(t) => t,
            Err(e) => return Ok(ok_feil(e)),
        };
    }
    if treff.is_empty() {
        return Ok(ok_feil(if !nr.is_empty() && tittel.is_empty() {
            format!("Ingen salme med nummer {nr} i salmedatabasen")
        } else {
            "Ingen treff i salmedatabasen".to_string()
        }));
    }
    let valgt = liturgi_salme::velg_treff(&treff, &q).unwrap();
    let mediaid = valgt
        .get("mediaid")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    // registrering: kurv + skjema + tekstfil
    let reg = registrer_og_hent(klient, &[mediaid.clone()], &dato, &navn).await;
    let tekst = match reg {
        Ok(t) => t,
        Err(e) => return Ok(ok_feil(e)),
    };
    liturgi_salme::registrer_bruk(&q, &dato);
    liturgi_salme::cache_tekst(&q, &valgt, &tekst);
    let nr_ut = liturgi_salme::nos13_nr(
        valgt
            .get("productno")
            .and_then(|v| v.as_str())
            .unwrap_or(""),
    );
    Ok(ok_map(json!({
        "tittel": valgt.get("title").cloned().unwrap_or(Value::Null),
        "tittel2": valgt.get("tittel2").cloned().unwrap_or(Value::Null),
        "nr": if nr_ut.is_empty() { json!(nr) } else { json!(nr_ut) },
        "tekst": tekst,
        "tekstForfatter": valgt.get("tekst").cloned().unwrap_or(Value::Null),
        "melodi": valgt.get("melodi").cloned().unwrap_or(Value::Null),
        "rettighet": valgt.get("rettighet").cloned().unwrap_or(Value::Null),
        "mediaid": valgt.get("mediaid").cloned().unwrap_or(Value::Null)
    })))
}

/// Kurv + registrering + generert tekstfil (registrerOgHentTekst).
async fn registrer_og_hent(
    klient: &liturgi_salme::SalmeKlient,
    mediaids: &[String],
    dato: &str,
    navn: &str,
) -> Result<String, String> {
    // 1-2) legg i kurv (3 forsøk, som registrerValgte) + verifiser skjemaet
    let mut skjema_side = String::new();
    for _ in 0..3 {
        for m in mediaids {
            let _ = post_form(
                klient,
                "index.cfm/medialib/doAddItemListToCart/",
                &format!("cbMediaId={m}&LanguageList=1&forAjax=true&MusicSheetTypeId=0"),
            )
            .await?;
        }
        skjema_side = klient
            .hent_tekst("index.cfm/medialib/doPurchaseItems")
            .await?;
        if mediaids
            .iter()
            .all(|m| skjema_side.contains(&format!("cbMedia{m}")))
        {
            break;
        }
    }
    if !mediaids
        .iter()
        .all(|m| skjema_side.contains(&format!("cbMedia{m}")))
    {
        return Err("Registreringsskjemaet mangler verkene".to_string());
    }
    // registreringsskjemaet
    let mut felt = format!(
        "church={}&period=on&dateFrom={}&dateTo=&numUses=1",
        urlskjerm(if navn.is_empty() {
            "Gudstjeneste"
        } else {
            navn
        }),
        urlskjerm(&liturgi_salme::til_skjema_dato(dato))
    );
    for m in mediaids {
        felt.push_str(&format!(
            "&MusicSheetTypeId_{m}=0&cbMedia{m}=-1&cbsheetmusic{m}=on&screen{m}=portrait&lang{m}=B"
        ));
    }
    let reg = klient
        .hent("index.cfm/medialib/doRegisterItems")
        .await?
        .text()
        .await
        .map_err(|e| e.to_string())?;
    if !liturgi_salme::er_innlogget_side(&reg) {
        return Err("Sesjonen utløpt under registrering".to_string());
    }
    // finn denne verkets tekstfil
    let sti = mediaids.iter().find_map(|m| {
        reg.match_indices("data/generated/media/")
            .find_map(|(i, _)| {
                let slutt = reg[i..].find(|c: char| c == '"' || c == '\'')? + i;
                let fil = &reg[i..slutt];
                (fil.contains(&format!("/{m}.txt"))).then(|| fil.to_string())
            })
    });
    let sti = sti.ok_or("Fant ikke generert tekstfil")?;
    let innhold = klient
        .hent_tekst(&sti)
        .await?
        .replace("\\r\\n", "\\n")
        .trim()
        .to_string();
    if innhold.is_empty() {
        return Err("Tekstfilen var tom".to_string());
    }
    Ok(format!("{innhold}\\n"))
}

/// POST-form via klientens cookie-header.
async fn post_form(
    klient: &liturgi_salme::SalmeKlient,
    sti: &str,
    body: &str,
) -> Result<String, String> {
    // NB: hent() er GET — POST bygges her med samme cookie-header
    let url = format!("{}{}", liturgi_salme::BASE, sti.trim_start_matches('/'));
    let res = reqwest::Client::new()
        .post(&url)
        .header("cookie", klient.cookie_header())
        .header(
            "referer",
            format!("{}index.cfm/medialib/", liturgi_salme::BASE),
        )
        .header("Content-Type", "application/x-www-form-urlencoded")
        .header("User-Agent", "Liturgi-app/1.0")
        .body(body.to_string())
        .send()
        .await
        .map_err(|e| e.to_string())?;
    res.text().await.map_err(|e| e.to_string())
}

/// salme:hent-flere — { dato, navn, salmer: [{key, nr, tittel}] }.
#[tauri::command]
pub async fn salme_hent_flere(payload: serde_json::Value) -> Res {
    // Forenklet paritet: kjrer salme_hent per salme (cache + enkelt-registrering).
    // n-registrering for alle verkene i n skjema er fase 5-forbedring.
    let dato = payload
        .get("dato")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let navn = payload
        .get("navn")
        .and_then(|v| v.as_str())
        .unwrap_or("Gudstjeneste")
        .to_string();
    let salmer = payload
        .get("salmer")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let mut resultater = Vec::new();
    for s in salmer {
        let key = s.get("key").cloned().unwrap_or(Value::Null);
        let enkelt = json!({
            "nr": s.get("nr").cloned().unwrap_or(Value::Null),
            "tittel": s.get("tittel").cloned().unwrap_or(Value::Null),
            "dato": dato,
            "navn": navn
        });
        let r = salme_hent(enkelt).await;
        let mut rad = json!({"key": key});
        match r {
            Ok(v) => {
                rad["ok"] = v.get("ok").cloned().unwrap_or(json!(false));
                for f in [
                    "tekst",
                    "tittel",
                    "tittel2",
                    "nr",
                    "tekstForfatter",
                    "melodi",
                    "mediaid",
                    "error",
                ] {
                    if let Some(x) = v.get(f) {
                        rad[f] = x.clone();
                    }
                }
            }
            Err(e) => {
                rad["ok"] = json!(false);
                rad["error"] = json!(e);
            }
        }
        resultater.push(rad);
    }
    Ok(ok_map(json!({"resultater": resultater})))
}

/// salme:lagre-login — mac: Keychain; ellers {ok:false} (som safeStorage-meldingen).
#[tauri::command]
pub fn salme_lagre_login(user: String, pass: String) -> Res {
    match liturgi_salme::lagre_login(&user, &pass) {
        Ok(()) => Ok(json!({"ok": true})),
        Err(e) => Ok(ok_feil(e)),
    }
}

/// salme:status
#[tauri::command]
pub fn salme_status() -> Res {
    let login = liturgi_salme::hent_login().unwrap_or(None);
    Ok(
        json!({"ok": true, "konfigurert": login.is_some(), "bruker": login.map(|(u, _)| u).unwrap_or_default()}),
    )
}

/// salme:logg-ut
#[tauri::command]
pub fn salme_logg_ut() -> Res {
    match liturgi_salme::logg_ut() {
        Ok(()) => Ok(json!({"ok": true})),
        Err(e) => Ok(ok_feil(e)),
    }
}

/// salme:test-login
#[tauri::command]
pub async fn salme_test_login() -> Res {
    let login = liturgi_salme::hent_login();
    let (user, pass) = match login {
        Ok(Some((u, p))) => (u, p),
        Ok(None) => return Ok(ok_feil("Ikke konfigurert")),
        Err(e) => return Ok(ok_feil(e)),
    };
    match salme_klient().logg_inn(&user, &pass).await {
        Ok(()) => Ok(json!({"ok": true})),
        Err(e) => Ok(ok_feil(e)),
    }
}

/// salme:ko-flush — kr registreringskken (renderer kaller ved window-online).
#[tauri::command]
pub async fn salme_ko_flush(app: tauri::AppHandle) -> Res {
    let ko = liturgi_salme::ko_liste();
    if ko.is_empty() {
        return Ok(ok_map(json!({"registrert": 0, "gjenvrende": 0})));
    }
    let klient = salme_klient();
    if let Err(e) = sikre_sesjon(klient).await {
        return Ok(ok_feil(e));
    }
    let mut registrert = 0;
    let mut gjen = Vec::new();
    for k in ko {
        let mediaids: Vec<String> = k["mediaids"]
            .as_array()
            .map(|a| {
                a.iter()
                    .filter_map(|x| x.as_str().map(String::from))
                    .collect()
            })
            .unwrap_or_default();
        let dato = k["dato"].as_str().unwrap_or("").to_string();
        let navn = k["navn"].as_str().unwrap_or("").to_string();
        match registrer_og_hent_flere(klient, &mediaids, &dato, &navn).await {
            Ok(n) => registrert += n,
            Err(_) => gjen.push(k),
        }
    }
    liturgi_salme::ko_lagre(&gjen);
    if gjen.is_empty() {
        let _ = app.emit("salme:ko-flushet", json!({"registrert": registrert}));
    }
    Ok(ok_map(
        json!({"registrert": registrert, "gjenvrende": gjen.len()}),
    ))
}

async fn registrer_og_hent_flere(
    klient: &liturgi_salme::SalmeKlient,
    mediaids: &[String],
    dato: &str,
    navn: &str,
) -> Result<usize, String> {
    for m in mediaids {
        let _ = post_form(
            klient,
            "index.cfm/medialib/doAddItemListToCart/",
            &format!("cbMediaId={m}&LanguageList=1&forAjax=true&MusicSheetTypeId=0"),
        )
        .await?;
    }
    let skjema = klient
        .hent_tekst("index.cfm/medialib/doPurchaseItems")
        .await?;
    let mut felt = format!(
        "church={}&period=on&dateFrom={}&dateTo=&numUses=1",
        urlskjerm(if navn.is_empty() {
            "Gudstjeneste"
        } else {
            navn
        }),
        urlskjerm(&liturgi_salme::til_skjema_dato(dato))
    );
    for m in mediaids {
        felt.push_str(&format!(
            "&MusicSheetTypeId_{m}=0&cbMedia{m}=-1&cbsheetmusic{m}=on&screen{m}=portrait&lang{m}=B"
        ));
    }
    let reg = klient
        .hent("index.cfm/medialib/doRegisterItems")
        .await?
        .text()
        .await
        .map_err(|e| e.to_string())?;
    if !liturgi_salme::er_innlogget_side(&reg) {
        return Err("Sesjonen utløpt under registrering".to_string());
    }
    let mut antall = 0;
    for m in mediaids {
        let fil = reg
            .match_indices("data/generated/media/")
            .find_map(|(i, _)| {
                let slutt = reg[i..].find(|c: char| c == '"' || c == '\'')? + i;
                let f = &reg[i..slutt];
                (f.contains(&format!("/{m}.txt"))).then(|| f.to_string())
            });
        if let Some(f) = fil {
            let innhold = klient
                .hent_tekst(&f)
                .await?
                .replace("\\r\\n", "\\n")
                .trim()
                .to_string();
            if !innhold.is_empty() {
                antall += 1;
            }
        }
    }
    Ok(antall)
}

/// salme:ko-status
#[tauri::command]
pub fn salme_ko_status() -> Res {
    Ok(ok_map(json!({"antall": liturgi_salme::ko_status()})))
}

// ---------- notatvinduet (fase 3-resten) ----------

/// notat:aapne — hent/opprett det lille alwaysOnTop-vinduet mot
/// index.html?notat=1 og lever innholdet som notat:innhold-event.
#[tauri::command]
pub async fn notat_aapne(app: tauri::AppHandle, payload: serde_json::Value) -> Res {
    use tauri::Emitter;
    if let Some(win) = app.get_webview_window("notat") {
        let _ = win.show();
        let _ = win.set_focus();
    } else {
        let url = "index.html?notat=1";
        let notat =
            tauri::WebviewWindowBuilder::new(&app, "notat", tauri::WebviewUrl::App(url.into()))
                .title("Notater")
                .inner_size(380.0, 460.0)
                .min_inner_size(300.0, 300.0)
                .always_on_top(true)
                .resizable(true)
                .build()
                .map_err(feil)?;
        let _ = notat.set_focus();
    }
    // innholdet leveres nr notatvinduet melder seg klar (notat_klar)
    let _ = app.emit("notat:innhold-ventende", payload);
    Ok(json!({"ok": true}))
}

/// notat:klar — notatvinduet melder seg klar; lever ventende innhold.
#[tauri::command]
pub fn notat_klar(app: tauri::AppHandle) -> Res {
    // hovedvinduets notatTil(sendNotatTil)-kall trgger via notat_til;
    // her ber vi hovedvinduet om  levere (renderer-hndterer via event)
    use tauri::Emitter;
    let _ = app.emit("notat:klar-beskjed", ());
    Ok(json!({"ok": true}))
}

/// notat:tekst — notatvinduet har endret teksten -> hovedvinduet.
#[tauri::command]
pub fn notat_send(app: tauri::AppHandle, tekst: String) -> Res {
    use tauri::Emitter;
    let _ = app.emit("notat:oppdater", tekst);
    Ok(json!({"ok": true}))
}

/// notat:til-notat — hovedvinduet sender innholdet til notatvinduet.
#[tauri::command]
pub fn notat_til(app: tauri::AppHandle, payload: serde_json::Value) -> Res {
    use tauri::Emitter;
    let _ = app.emit("notat:innhold", payload);
    Ok(json!({"ok": true}))
}

// ---------- mal-konvertering (mal:* — node + konverter.cjs som ressurs) ----------

/// konverter.cjs inlines fra repoet (electron/konverter.cjs) og skrives til
/// temp ved behov — ingen node-avhengighet i selve appen, bare at systemet
/// har node (Fredriks mac har; Web-tastatur-git planen noterte det).
const KONVERTER_JS: &str = include_str!("../../electron/konverter.cjs");
const DRIVER_JS: &str = r#"
const { konverterLiturgi } = require(process.argv[2]);
const res = konverterLiturgi(process.argv[3], {});
process.stdout.write(JSON.stringify(res));
"#;

fn temp_sti(navn: &str) -> PathBuf {
    std::env::temp_dir().join(format!("liturgi-konverter-{}", navn))
}

/// Kj\u00f8r konverter.cjs mot en fil -> { mal, advarsler } (JSON).
async fn konverter_via_node(fil: &str) -> Result<Value, String> {
    let js = temp_sti("konverter.cjs");
    let driver = temp_sti("driver.cjs");
    fs::write(&js, KONVERTER_JS).map_err(feil)?;
    fs::write(&driver, DRIVER_JS).map_err(feil)?;
    let ut = tokio::process::Command::new("node")
        .arg(&driver)
        .arg(&js)
        .arg(fil)
        .output()
        .await
        .map_err(|e| format!("node ikke funnet: {e}"))?;
    if !ut.status.success() {
        return Err(format!(
            "Konvertering feilet: {}",
            String::from_utf8_lossy(&ut.stderr).trim()
        ));
    }
    serde_json::from_slice(&ut.stdout).map_err(|e| e.to_string())
}

/// mal:konverter — dialog (docx/pdf) -> konverter + lagre som brukermal.
#[tauri::command]
pub async fn mal_konverter(app: tauri::AppHandle) -> Res {
    use tauri_plugin_dialog::DialogExt;
    let (sender, mottaker) = std::sync::mpsc::channel();
    let dok = dokument_mappe()?;
    app.dialog()
        .file()
        .set_title("Konverter liturgi til mal")
        .set_directory(dok)
        .add_filter("Word eller PDF", &["docx", "pdf"])
        .pick_file(move |sti| {
            let _ = sender.send(sti.map(|s| s.to_string()));
        });
    match mottaker.recv().map_err(feil)? {
        None => Ok(json!({"ok": false, "canceled": true})),
        Some(sti) => mal_konverter_fri(sti).await,
    }
}

/// mal:konverter-fil — konverter en gitt filsti (drag-and-drop/velger).
#[tauri::command]
pub async fn mal_konverter_fri(sti: String) -> Res {
    let res = konverter_via_node(&sti).await?;
    let mal = res.get("mal").ok_or("Uventet svar fra konverteren")?;
    let advarsler = res.get("advarsler").cloned().unwrap_or(json!([]));
    let navn = mal
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("mal")
        .to_string();
    let safe: String = navn
        .chars()
        .filter(|c| !matches!(c, '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
        .collect::<String>()
        .trim()
        .to_string();
    let safe = if safe.is_empty() {
        "mal".to_string()
    } else {
        safe
    };
    let dir = templates_dir("brukermaler")?;
    fs::create_dir_all(&dir).map_err(feil)?;
    let mut navn_fil = format!("{safe}.limal");
    let mut n = 2;
    while fs::exists(dir.join(&navn_fil)).unwrap_or(false) {
        navn_fil = format!("{safe} ({n}).limal");
        n += 1;
    }
    let sti_ut = dir.join(&navn_fil);
    let json_ut = json!({"liturgiFormat": 1, "kind": "template", "data": mal});
    fs::write(
        &sti_ut,
        serde_json::to_string_pretty(&json_ut).map_err(feil)?,
    )
    .map_err(feil)?;
    let seksjoner = mal
        .get("sections")
        .and_then(|v| v.as_array())
        .map(|a| a.len())
        .unwrap_or(0);
    let ledd: usize = mal
        .get("sections")
        .and_then(|v| v.as_array())
        .map(|a| {
            a.iter()
                .filter_map(|x| x.get("items").and_then(|i| i.as_array()))
                .map(|i| i.len())
                .sum()
        })
        .unwrap_or(0);
    Ok(ok_map(json!({
        "path": sti_ut.to_string_lossy(),
        "name": navn,
        "seksjoner": seksjoner,
        "ledd": ledd,
        "advarsler": advarsler
    })))
}
