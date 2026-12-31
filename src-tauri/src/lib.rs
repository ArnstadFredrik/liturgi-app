//! Liturgi — Tauri-shell.
//!
//! Renderer-API-et (`window.liturgi.*`, 81 funksjoner i Electron-preloaden)
//! implementeres gradvis som `#[tauri::command]`-funksjoner her — se
//! `docs/tauri-api-matrise.md` og `docs/tauri-plan.md`. Før Fase 1-flippen
//! kjører appen som web-utgaven (localStorage-lagring).
//!
//! Kontrakt: alle kommandoer returnerer de samme `{ ok, … }`-formene som
//! Electron-IPC-handlerne (rendereren sjekker `r?.ok`) — aldri Result som
//! invoke-rejection (det ville kastet unntak midt i renderer-flytene).
//! Datalaget (settings/recent/bibliotek) bor i `crates/liturgi-db` og er
//! cargo-testet uavhengig av tauri.
use base64::Engine;
use liturgi_db;
use serde_json::{json, Value};
use std::fs;
use std::path::PathBuf;

type Res = Result<Value, String>;

fn feil(e: impl std::fmt::Display) -> String {
    format!("{e}")
}

/// { ok: true, …felter }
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

/// Gudstjenestemappen: ~/Documents/Liturgi (som servicesDir() i main.cjs).
fn services_dir() -> Result<PathBuf, String> {
    let doc = dirs::document_dir().map_err(feil)?;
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
    let dok = dirs::document_dir().map_err(feil)?;
    dialog = dialog.set_file_name(&dok.join(&default_name).to_string_lossy());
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
    let dok = dirs::document_dir().map_err(feil)?;
    app.dialog()
        .file()
        .set_title("Åpne liturgi")
        .add_filter("Liturgi-filer", &["liturgi", "limal", "json"])
        .set_file_name(&dok.to_string_lossy())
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
        None => dirs::document_dir().map_err(feil)?.join("Liturgi"),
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

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            svc_les,
            svc_skriv,
            svc_lagre_som,
            svc_slett,
            lagre_fil,
            aapne_fil,
            lagre_pdf,
            db_hent,
            db_sett,
            nylig_liste,
            nylig_beror,
            nylig_fjern,
            les_fil,
            skriv_fil,
            finnes,
            slett_til_papirkurv,
            vis_i_finder,
            plattform
        ])
        .run(tauri::generate_context!())
        .expect("feil under kjøring av Liturgi");
}
