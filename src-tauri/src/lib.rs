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
mod meny;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::Emitter;
use tauri::Manager;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        // Pipe webview-feiler til terminalen: konsollen er ufiltrert på
        // WKWebView, så renderer-feiler ved oppstart feiler ellers stille
        // (blankt vindu). Se kommandoer::js_feil.
        .on_page_load(|webview, payload| {
            if matches!(payload.event(), tauri::webview::PageLoadEvent::Finished) {
                let _ = webview.eval(
                    r#"
                    (function () {
                        var send = function (t, m) {
                            try { window.__TAURI_INTERNALS__.invoke('js_feil', { melding: t + ': ' + m }); } catch (e) {}
                        };
                        window.addEventListener('error', function (e) {
                            send('feil', (e.message || '') + ' @ ' + (e.filename || '') + ':' + (e.lineno || ''));
                        });
                        window.addEventListener('unhandledrejection', function (e) {
                            send('avvis', (e.reason && (e.reason.stack || e.reason.message)) || String(e.reason));
                        });
                        var oe = console.error;
                        console.error = function () {
                            send('console.error', Array.prototype.map.call(arguments, String).join(' '));
                            oe.apply(console, arguments);
                        };
                    })();
                    "#,
                );
            }
        })
        .manage(kommandoer::VinduTilstand {
            dirty: AtomicBool::new(false),
            force_lukk: AtomicBool::new(false),
            sist_meny_json: Mutex::new(String::new()),
        })
        .setup(|app| {
            // macOS: vibrancy bak webviewen (som Electron-vibrancy)
            #[cfg(target_os = "macos")]
            {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = window_vibrancy::apply_vibrancy(
                        &win,
                        window_vibrancy::NSVisualEffectMaterial::Sidebar,
                        None,
                        None,
                    );
                }
            }
            Ok(())
        })
        .on_menu_event(|app, hendelse| {
            // menyklikk -> rendererens kjorMenyId (samme rute som Electron)
            let _ = app.emit("meny:handling", hendelse.id().0.clone());
        })
        .on_window_event(|win, hendelse| {
            // quit-flowen: CloseRequested med ulagrede endringer -> be renderer
            // lagre (app:save-then-close); renderer kaller force_close etterpå
            if let tauri::WindowEvent::CloseRequested { api, .. } = hendelse {
                let tilstand = win.app_handle().state::<kommandoer::VinduTilstand>();
                let force = tilstand.force_lukk.load(Ordering::SeqCst);
                let dirty = tilstand.dirty.load(Ordering::SeqCst);
                if !force && dirty {
                    api.prevent_close();
                    let _ = win.app_handle().emit("app:save-then-close", ());
                }
            }
        })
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
            kommandoer::plattform,
            kommandoer::js_feil,
            kommandoer::app_info,
            kommandoer::tpl_list,
            kommandoer::tpl_les,
            kommandoer::tpl_skriv,
            kommandoer::tpl_slett,
            kommandoer::bib_sync,
            kommandoer::bib_counts,
            kommandoer::bib_user_list,
            kommandoer::bib_user_add,
            kommandoer::bib_user_update,
            kommandoer::bib_user_delete,
            kommandoer::bib_search,
            kommandoer::sett_dirty,
            kommandoer::meny_tilstand,
            kommandoer::force_close,
            kommandoer::sett_tema,
            kommandoer::vis_nat_meny,
            kommandoer::bibel_hent,
            kommandoer::forb_velg_mappe,
            kommandoer::forb_mappe,
            kommandoer::forb_les_fil,
            kommandoer::forb_lagre_fil,
            kommandoer::dev_tilstand,
            kommandoer::salme_hent,
            kommandoer::salme_hent_flere,
            kommandoer::salme_lagre_login,
            kommandoer::salme_status,
            kommandoer::salme_logg_ut,
            kommandoer::salme_test_login,
            kommandoer::salme_ko_flush,
            kommandoer::salme_ko_status,
            kommandoer::notat_aapne,
            kommandoer::notat_klar,
            kommandoer::notat_send,
            kommandoer::notat_til,
            kommandoer::mal_konverter,
            kommandoer::mal_konverter_fri
        ])
        .run(tauri::generate_context!())
        .expect("feil under kjøring av Liturgi");
}
