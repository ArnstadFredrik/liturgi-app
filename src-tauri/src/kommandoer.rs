//! Tauri-kommandoer (fase 1+2) — egen fil fordi kommandoer i lib.rs
//! kan ikke vre `pub` (dokumentert v2-begrensning: makro-glue genererer
//! `pub use __cmd__*` som kolliderer i samme modul — E0255).
//! Kontrakt: samme `{ ok, ... }`-former som Electron-IPC-handlerne.
use base64::Engine;
use serde_json::{json, Value};
use std::fs;
use std::path::PathBuf;
use tauri::menu::{MenuItem, PredefinedMenuItem};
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
    let forslag = services_dir()?
        .join(&default_name)
        .to_string_lossy()
        .to_string();
    let (sender, mottaker) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .set_title("Lagre liturgi")
        .set_file_name(&forslag)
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
    let dok = dokument_mappe()?;
    dialog = dialog.set_file_name(dok.join(&default_name).to_string_lossy().into_owned());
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
        .set_file_name(dok.to_string_lossy().into_owned())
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

/// app:meny-tilstand — bygg menylinjen p\u00e5 nytt fra tilstanden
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

// ---------- bibel-proxyen (kirke\u00e5rets tekster) ----------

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

// ---------- prekenforberedelse (forb:*) + dev-verkt\u00f8y (dev:*) ----------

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
