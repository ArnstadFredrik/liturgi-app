//! Liturgi — Tauri-shell (fase 1: fil-fundament).
//!
//! Renderer-API-et (`window.liturgi.*`, 81 funksjoner i Electron-preloaden)
//! implementeres gradvis som `#[tauri::command]`-funksjoner her — se
//! `docs/tauri-api-matrise.md` og `docs/tauri-plan.md`. Før Fase 1-flippen
//! kjører appen som web-utgaven (localStorage-lagring).

use std::fs;
use std::path::PathBuf;

type Res<T> = Result<T, String>;

fn feil(e: impl std::fmt::Display) -> String {
    format!("{e}")
}

/// Lest filinnhold som tekst (UTF-8).
#[tauri::command]
pub fn les_fil(sti: String) -> Res<String> {
    fs::read_to_string(&sti).map_err(feil)
}

/// Skriv filinnhold (tekst). Oppretter nødvendige mapper.
#[tauri::command]
pub fn skriv_fil(sti: String, innhold: String) -> Res<()> {
    if let Some(mappe) = PathBuf::from(&sti).parent() {
        let _ = fs::create_dir_all(mappe);
    }
    fs::write(&sti, innhold).map_err(feil)
}

/// Les binærfil (vedlegg, bilder) som base64.
#[tauri::command]
pub fn les_bin_fil(sti: String) -> Res<String> {
    use base64::Engine;
    let b = fs::read(&sti).map_err(feil)?;
    Ok(base64::engine::general_purpose::STANDARD.encode(b))
}

/// Eksistenssjekk av sti.
#[tauri::command]
pub fn finnes(sti: String) -> bool {
    fs::exists(&sti).unwrap_or(false)
}

/// Flytt fil til papirkurven (Aldri rm-regelen — samme kontrakt som
/// `shell.trashItem` i Electron).
#[tauri::command]
pub fn slett_til_papirkurv(sti: String) -> Res<()> {
    trash::delete(&sti).map_err(feil)
}

/// Vis filen i Finder/Explorer/Files.
#[tauri::command]
pub fn vis_i_finder(_app: tauri::AppHandle, sti: String) -> Res<()> {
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

/// Åpne fil-dialog (filer: .liturgi, .limal). Returnerer stien eller null.
#[tauri::command]
pub async fn velg_aapne_tjeneste(app: tauri::AppHandle) -> Res<Option<String>> {
    use tauri_plugin_dialog::DialogExt;
    let (sender, mottaker) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .add_filter("Liturgi", &["liturgi", "limal"])
        .pick_file(move |sti| {
            let _ = sender.send(sti.map(|s| s.to_string()));
        });
    mottaker.recv().map_err(feil)
}

/// Lagre som-dialog med forslag til navn. Returnerer stien eller null.
#[tauri::command]
pub async fn velg_lagre_tjeneste(app: tauri::AppHandle, forslag: String) -> Res<Option<String>> {
    use tauri_plugin_dialog::DialogExt;
    let (sender, mottaker) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .add_filter("Liturgi", &["liturgi", "limal"])
        .set_file_name(&forslag)
        .save_file(move |sti| {
            let _ = sender.send(sti.map(|s| s.to_string()));
        });
    mottaker.recv().map_err(feil)
}

/// Vlogg-mappen for test/feilsøk (appdata).
#[tauri::command]
pub fn plattform() -> String {
    std::env::consts::OS.to_string()
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            les_fil,
            skriv_fil,
            les_bin_fil,
            finnes,
            slett_til_papirkurv,
            vis_i_finder,
            velg_aapne_tjeneste,
            velg_lagre_tjeneste,
            plattform
        ])
        .run(tauri::generate_context!())
        .expect("feil under kjøring av Liturgi");
}
