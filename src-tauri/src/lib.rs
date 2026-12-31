//! Liturgi — Tauri-shell.
//!
//! Renderer-API-et (`window.liturgi.*`, 81 funksjoner i Electron-preloaden)
//! implementeres gradvis som `#[tauri::command]`-funksjoner i
//! `kommandoer.rs` — se `docs/tauri-api-matrise.md` og `docs/tauri-plan.md`.
//! Før Fase 1-flippen kjører appen som web-utgaven (localStorage-lagring).
//!
//! Kommandoene bor i undermodulen `kommandoer` (pub-kommandoer i lib.rs
//! gir E0255 i makro-glue — dokumentert v2-begrensning). Datalaget
//! (settings/recent/bibliotek) bor i `crates/liturgi-db` og er
//! cargo-testet uavhengig av tauri.
mod kommandoer;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            kommandoer::svc_les,
            kommandoer::svc_skriv,
            kommandoer::svc_lagre_som,
            kommandoer::svc_slett,
            kommandoer::lagre_fil,
            kommandoer::aapne_fil,
            kommandoer::lagre_pdf,
            kommandoer::db_hent,
            kommandoer::db_sett,
            kommandoer::nylig_liste,
            kommandoer::nylig_beror,
            kommandoer::nylig_fjern,
            kommandoer::les_fil,
            kommandoer::skriv_fil,
            kommandoer::finnes,
            kommandoer::slett_til_papirkurv,
            kommandoer::vis_i_finder,
            kommandoer::plattform
        ])
        .run(tauri::generate_context!())
        .expect("feil under kjøring av Liturgi");
}
