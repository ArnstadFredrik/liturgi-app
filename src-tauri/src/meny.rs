//! mac-menylinjen for Tauri — portert fra `byggMeny` i electron/main.cjs.
//! Samme meny-id-er (rendererens kjorMenyId kjrer dem), samme
//! tilstands-bygging: hver `meny_tilstand(st)`-melding bygger menyen p
//! nytt (som Menu.setApplicationMenu i Electron — dedupe skjer i broen).
//!
//! Klikk sendes til renderer som `meny:handling`-event med id-en
//! (broens onMenyHandling-lyttere).
use serde_json::Value;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::AppHandle;
use tauri::Manager;

fn item(
    app: &AppHandle,
    id: &str,
    label: &str,
    enabled: bool,
    accelerator: Option<&str>,
) -> tauri::Result<MenuItem<tauri::Wry>> {
    MenuItem::with_id(app, id, label, enabled, accelerator)
}

fn check(
    app: &AppHandle,
    id: &str,
    label: &str,
    checked: bool,
    enabled: bool,
) -> tauri::Result<CheckMenuItem<tauri::Wry>> {
    CheckMenuItem::with_id(app, id, label, enabled, checked, None::<&str>)
}

fn sep(app: &AppHandle) -> tauri::Result<PredefinedMenuItem<tauri::Wry>> {
    PredefinedMenuItem::separator(app)
}

/// Eksportvalg-submenyen (eksMenyMal i main.cjs) — skjerm vs. word/pdf.
fn eks_meny(app: &AppHandle, st: &Value) -> tauri::Result<Submenu<tauri::Wry>> {
    let t = st.get("eks").cloned().unwrap_or(Value::Null);
    let hent = |k: &str| t.get(k).cloned().unwrap_or(Value::Null);
    let sub = Submenu::with_id(app, "eks-valg", "Eksportvalg", true)?;
    if hent("skjerm").as_bool().unwrap_or(false) {
        sub.append_items(&[
            &check(
                app,
                "eks:leddtitler",
                "Leddtitler",
                hent("leddtitler").as_bool().unwrap_or(false),
                true,
            )?,
            &check(
                app,
                "eks:blank",
                "Blank side mellom ledd",
                hent("blank").as_bool().unwrap_or(false),
                true,
            )?,
            &check(
                app,
                "eks:tittelslide",
                "Tittelslide",
                hent("tittelslide").as_bool().unwrap_or(false),
                true,
            )?,
            &check(
                app,
                "eks:instr",
                "Instruksjoner",
                hent("instr").as_bool().unwrap_or(false),
                true,
            )?,
            &check(
                app,
                "eks:salmeinfo",
                "Salmeinfo",
                hent("salmeinfo").as_bool().unwrap_or(false),
                true,
            )?,
            &check(
                app,
                "eks:lys",
                "Lys bakgrunn",
                hent("lys").as_bool().unwrap_or(false),
                true,
            )?,
            &sep(app)?,
        ])?;
        let just = Submenu::with_id(app, "eks-justering", "Justering", true)?;
        let j = hent("justering").as_str().unwrap_or("").to_string();
        just.append_items(&[
            &check(
                app,
                "eks:justering:left",
                "Venstrejustert",
                j == "left",
                true,
            )?,
            &check(
                app,
                "eks:justering:center",
                "Sentrert",
                j != "left" && j != "right",
                true,
            )?,
            &check(
                app,
                "eks:justering:right",
                "H\u{f8}rejustert",
                j == "right",
                true,
            )?,
        ])?;
        sub.append(&just)?;
    } else {
        sub.append_items(&[
            &check(
                app,
                "eks:tittel",
                "Vis navn",
                hent("tittel").as_bool().unwrap_or(true),
                true,
            )?,
            &check(
                app,
                "eks:avsnitt",
                "Hovedtitler",
                hent("avsnitt").as_bool().unwrap_or(true),
                true,
            )?,
            &check(
                app,
                "eks:instr",
                "Instruksjoner",
                hent("instr").as_bool().unwrap_or(false),
                true,
            )?,
            &check(
                app,
                "eks:salmeinfo",
                "Salmeinfo",
                hent("salmeinfo").as_bool().unwrap_or(false),
                true,
            )?,
            &sep(app)?,
        ])?;
        let fmt = Submenu::with_id(app, "eks-format", "Format", true)?;
        let f = hent("format").as_str().unwrap_or("").to_string();
        fmt.append_items(&[
            &check(app, "eks:format:A4", "A4", f == "A4", true)?,
            &check(app, "eks:format:A5", "A5", f != "A4", true)?,
        ])?;
        let kol = Submenu::with_id(app, "eks-kolonner", "Kolonner", true)?;
        let k = hent("kolonner").as_i64().unwrap_or(1);
        kol.append_items(&[
            &check(app, "eks:kolonner:1", "1 kolonne", k != 2, true)?,
            &check(app, "eks:kolonner:2", "2 kolonner", k == 2, true)?,
        ])?;
        let mar = Submenu::with_id(app, "eks-marger", "Marger", true)?;
        let m = hent("marger").as_str().unwrap_or("").to_string();
        mar.append_items(&[
            &check(app, "eks:marger:bred", "Bred", m == "bred", true)?,
            &check(
                app,
                "eks:marger:normal",
                "Normal",
                m != "bred" && m != "smal",
                true,
            )?,
            &check(app, "eks:marger:smal", "Smal", m == "smal", true)?,
        ])?;
        let avs = Submenu::with_id(app, "eks-avstand", "Avstand", true)?;
        let a = hent("avstand").as_str().unwrap_or("").to_string();
        avs.append_items(&[
            &check(app, "eks:avstand:tett", "Tett", a == "tett", true)?,
            &check(
                app,
                "eks:avstand:normal",
                "Normal",
                a != "tett" && a != "luft",
                true,
            )?,
            &check(app, "eks:avstand:luft", "Luftig", a == "luft", true)?,
        ])?;
        sub.append_items(&[&fmt, &kol, &mar, &avs])?;
    }
    Ok(sub)
}

/// Bygg menylinjen fra tilstanden (samme punkter/id-er som byggMeny).
pub fn bygg_meny(app: &AppHandle, st: &Value) -> tauri::Result<Menu<tauri::Wry>> {
    let get = |k: &str| st.get(k).cloned().unwrap_or(Value::Null);
    let dok = get("dokument\u{c5}pen").as_bool().unwrap_or(false);
    let er_tjeneste = get("kind").as_str() == Some("service");
    let visning = get("visning").as_str().unwrap_or("").to_string();
    let mal_kilde = get("malKilde").as_str().unwrap_or("").to_string();
    let tema = get("tema").as_str().unwrap_or("light").to_string();
    let forb = get("forbModul").as_bool().unwrap_or(false);
    let har_fil = get("harFil").as_bool().unwrap_or(false);
    let eks_aktiv = visning == "eksport" && er_tjeneste;

    // App-menyen
    let app_meny = Submenu::with_id(app, "m-app", "Liturgi", true)?;
    app_meny.append_items(&[
        &PredefinedMenuItem::about(app, Some("Om Liturgi"), None)?,
        &sep(app)?,
        &item(
            app,
            "innstillinger",
            "Innstillinger \u{2026}",
            true,
            Some("CmdOrCtrl+,"),
        )?,
        &sep(app)?,
        &PredefinedMenuItem::quit(app, Some("Avslutt Liturgi"))?,
    ])?;

    // Fil-menyen — Lagre-etiketten flger dokumenttypen
    let (lagre_label, lagre_id) = match mal_kilde.as_str() {
        "original" => ("Lagre som kopi", "lagre-som-kopi"),
        "dev" => ("Lagre til prosjektet", "lagre-til-prosjektet"),
        _ => ("Lagre", "lagre"),
    };
    let fil = Submenu::with_id(app, "m-fil", "Fil", true)?;
    fil.append_items(&[
        &item(
            app,
            "ny-gudstjeneste",
            "Ny gudstjeneste \u{2026}",
            true,
            Some("CmdOrCtrl+N"),
        )?,
        &item(
            app,
            "ny-gravferd",
            "Ny gravferd \u{2026}",
            true,
            Some("CmdOrCtrl+Shift+G"),
        )?,
        &item(
            app,
            "apne-fil",
            "\u{c5}pne fil \u{2026}",
            true,
            Some("CmdOrCtrl+O"),
        )?,
        &item(
            app,
            "apne-sist",
            "\u{c5}pne sist brukte \u{2026}",
            true,
            Some("Shift+CmdOrCtrl+O"),
        )?,
        &item(
            app,
            "fjern-sist",
            "Sist brukte: fjern fra lista \u{2026}",
            true,
            None,
        )?,
        &sep(app)?,
        &item(app, lagre_id, lagre_label, dok, Some("CmdOrCtrl+S"))?,
        &item(
            app,
            "lagre-som",
            "Lagre som \u{2026}",
            dok,
            Some("CmdOrCtrl+Shift+S"),
        )?,
        &item(app, "lagre-som-mal", "Lagre som mal", dok, None)?,
        &sep(app)?,
        &item(app, "lukk-dok", "Lukk dokument", dok, Some("CmdOrCtrl+W"))?,
    ])?;

    // Rediger (systemroller — CM6 binder egne ⌘Z/⇧⌘Z i redigering)
    let red = Submenu::with_id(app, "m-red", "Rediger", true)?;
    red.append_items(&[
        &PredefinedMenuItem::undo(app, Some("Angre"))?,
        &PredefinedMenuItem::redo(app, Some("Gj\u{f8}r om"))?,
        &sep(app)?,
        &PredefinedMenuItem::cut(app, Some("Klipp ut"))?,
        &PredefinedMenuItem::copy(app, Some("Kopier"))?,
        &PredefinedMenuItem::paste(app, Some("Lim inn"))?,
        &PredefinedMenuItem::select_all(app, Some("Velg alt"))?,
    ])?;

    // Vis
    let vis = Submenu::with_id(app, "m-vis", "Vis", true)?;
    vis.append_items(&[
        &item(
            app,
            "veksle-sidebar",
            "Sidemeny",
            true,
            Some("CmdOrCtrl+\\"),
        )?,
        &item(
            app,
            "veksle-toc",
            "Dokumentpanel (\u{2325}\u{2318}@)",
            true,
            None,
        )?,
        &sep(app)?,
        &item(app, "forb-modul", "Prekenforberedelse", forb, None)?,
        &sep(app)?,
        &item(app, "eks-tittel", "Vis navn (eksport)", eks_aktiv, None)?,
        &item(app, "eks-avsnitt", "Hovedtitler (eksport)", eks_aktiv, None)?,
        &eks_meny(app, st)?,
        &item(
            app,
            "forb-apne-mappe",
            "\u{c5}pne prekenforberedelse-mappe",
            forb,
            None,
        )?,
        &sep(app)?,
        &item(app, "hjem", "Hjem", true, Some("CmdOrCtrl+1"))?,
        &item(app, "maler", "Maler", true, Some("CmdOrCtrl+2"))?,
        &item(app, "bibliotek", "Bibliotek", true, Some("CmdOrCtrl+3"))?,
        &item(app, "kirkeaar", "Kirke\u{e5}ret", true, Some("CmdOrCtrl+4"))?,
        &sep(app)?,
        &item(
            app,
            "tema",
            if tema == "dark" {
                "Bytt til lyst utseende"
            } else {
                "Bytt til m\u{f8}rkt utseende"
            },
            true,
            None,
        )?,
    ])?;

    // Gudstjeneste
    let gt = Submenu::with_id(app, "m-gt", "Gudstjeneste", true)?;
    let gt_dok = dok && er_tjeneste;
    gt.append_items(&[
        &item(app, "salmeoversikt", "Salmeoversikt \u{2026}", gt_dok, None)?,
        &item(
            app,
            "eksport",
            "Eksport \u{2026}",
            gt_dok,
            Some("CmdOrCtrl+E"),
        )?,
        &check(
            app,
            "vis-leddinnhold",
            "Vis leddinnhold",
            get("visInnhold").as_bool().unwrap_or(false),
            gt_dok && eks_aktiv,
        )?,
        &check(
            app,
            "koblet-visning",
            "Koblet visning (liste + forh\u{e5}ndsvisning)",
            get("koblet").as_bool().unwrap_or(true),
            gt_dok && eks_aktiv,
        )?,
        &item(
            app,
            "notat-vindu",
            "Notater i eget vindu",
            gt_dok,
            Some("Shift+CmdOrCtrl+N"),
        )?,
        &item(
            app,
            "apne-mappe",
            "\u{c5}pne mappe",
            gt_dok && har_fil,
            Some("CmdOrCtrl+M"),
        )?,
    ])?;

    // Hjelp
    let hjelp = Submenu::with_id(app, "m-hjelp", "Hjelp", true)?;
    hjelp.append(&item(app, "handbok", "Brukerh\u{e5}ndbok", true, None)?)?;

    let meny = Menu::with_items(app, &[&app_meny, &fil, &red, &vis, &gt, &hjelp])?;
    Ok(meny)
}
