//! SQLite-datalaget for Tauri-shell-en — portert fra `electron/db.cjs`
//! (samme schema, samme migreringer, samme db-fil, samme semantikk), men
//! UTEN tauri-avhengighet slik at hele modulen bygger og testes hvor som
//! helst med `cargo test` (rusqlite "bundled" trenger ingen systemlibs).
//!
//! Regler arvet fra db.cjs:
//! - `LITURGI_DB_DIR` overstyrer mappen (test-instanser rører aldri
//!   brukerens db).
//! - mac/linux: `~/.config/Liturgi` (identisk med Electron!) — samme
//!   liturgi.db kan leses av begge versjonene. Windows: `%APPDATA%\Liturgi`.
//! - WAL + busy_timeout 5000.
//! - dbGet/dbSet: JSON-roundtrip av value (nullverdier lagres som 'null').
use rusqlite::Connection;
use serde_json::Value;
use std::fs;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

/// DB-forbindelsen (lazily åpnet, som i db.cjs).
static CONN: OnceLock<Mutex<Option<Connection>>> = OnceLock::new();

/// db-mappen — portert fra db.cjs (LITURGI_DB_DIR > config-plassering).
fn db_dir() -> PathBuf {
    if let Ok(d) = std::env::var("LITURGI_DB_DIR") {
        return PathBuf::from(d);
    }
    if cfg!(windows) {
        let base = std::env::var("APPDATA").unwrap_or_else(|_| {
            let home = std::env::var("USERPROFILE").unwrap_or_default();
            format!("{home}\\AppData\\Roaming")
        });
        PathBuf::from(base).join("Liturgi")
    } else {
        let home = std::env::var("HOME").unwrap_or_default();
        PathBuf::from(home).join(".config").join("Liturgi")
    }
}

/// Åpne (eller returner) forbindelsen — schema + migreringer som db.cjs.
pub fn with_conn<T>(f: impl FnOnce(&Connection) -> rusqlite::Result<T>) -> Result<T, String> {
    let holder = CONN.get_or_init(|| Mutex::new(None));
    let mut guard = holder.lock().map_err(|e| e.to_string())?;
    if guard.is_none() {
        let dir = db_dir();
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let conn = Connection::open(dir.join("liturgi.db")).map_err(|e| e.to_string())?;
        conn.pragma_update(None, "journal_mode", "WAL")
            .map_err(|e| e.to_string())?;
        conn.busy_timeout(std::time::Duration::from_millis(5000))
            .map_err(|e| e.to_string())?;
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT
            );
            CREATE TABLE IF NOT EXISTS recent_services (
                path TEXT PRIMARY KEY,
                name TEXT NOT NULL DEFAULT '',
                date TEXT NOT NULL DEFAULT '',
                last_opened INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS bibliotek (
                kilde     TEXT NOT NULL,
                seksjon   TEXT NOT NULL DEFAULT '',
                ledd      TEXT NOT NULL,
                alt_label TEXT NOT NULL DEFAULT '',
                tekst     TEXT NOT NULL DEFAULT '',
                PRIMARY KEY (kilde, ledd, alt_label)
            );
            CREATE TABLE IF NOT EXISTS bibliotek_bruker (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                mappe TEXT NOT NULL DEFAULT '',
                ledd TEXT NOT NULL,
                alt_label TEXT NOT NULL DEFAULT '',
                tekst TEXT NOT NULL DEFAULT '',
                tags TEXT NOT NULL DEFAULT '',
                opprettet TEXT NOT NULL DEFAULT ''
            );",
        )
        .map_err(|e| e.to_string())?;
        // migreringer portert fra db.cjs (ledd_id, intro_tekst/avsl_tekst, kirkeaar)
        let kol_bib: Vec<String> = kolonner(&conn, "bibliotek");
        if !kol_bib.iter().any(|k| k == "ledd_id") {
            conn.execute_batch(
                "ALTER TABLE bibliotek ADD COLUMN ledd_id TEXT NOT NULL DEFAULT '';
                 UPDATE bibliotek SET ledd_id = ledd;",
            )
            .map_err(|e| e.to_string())?;
        }
        for kol in ["intro_tekst", "avsl_tekst"] {
            if !kol_bib.iter().any(|k| k == kol) {
                conn.execute_batch(&format!(
                    "ALTER TABLE bibliotek ADD COLUMN {kol} TEXT NOT NULL DEFAULT '';"
                ))
                .map_err(|e| e.to_string())?;
            }
        }
        let kol_rec: Vec<String> = kolonner(&conn, "recent_services");
        if !kol_rec.iter().any(|k| k == "kirkeaar") {
            conn.execute_batch(
                "ALTER TABLE recent_services ADD COLUMN kirkeaar TEXT NOT NULL DEFAULT '';",
            )
            .map_err(|e| e.to_string())?;
        }
        *guard = Some(conn);
    }
    let conn = guard.as_ref().unwrap();
    f(conn).map_err(|e| e.to_string())
}

fn kolonner(conn: &Connection, tabell: &str) -> Vec<String> {
    let mut stmt = conn
        .prepare(&format!("PRAGMA table_info({tabell})"))
        .expect("PRAGMA feilet");
    let rader = stmt
        .query_map([], |r| r.get::<_, String>(1))
        .expect("PRAGMA feilet");
    rader.filter_map(|r| r.ok()).collect()
}

/// dbGet — returnerer parsed JSON (null hvis nøkkelen mangler).
pub fn db_get(nokkel: &str) -> Result<Value, String> {
    with_conn(|c| {
        let mut stmt = c.prepare("SELECT value FROM settings WHERE key = ?1")?;
        let verdi: Option<String> =
            stmt.query_row([nokkel], |r| r.get(0))
                .map(Some)
                .or_else(|e| match e {
                    rusqlite::Error::QueryReturnedNoRows => Ok(None),
                    other => Err(other),
                })?;
        Ok(match verdi {
            Some(v) => serde_json::from_str(&v).unwrap_or(Value::Null),
            None => Value::Null,
        })
    })
}

/// dbSet — JSON.stringify-semantikk (Value::Null lagres som 'null').
pub fn db_set(nokkel: &str, verdi: &Value) -> Result<(), String> {
    let tekst = serde_json::to_string(verdi).map_err(|e| e.to_string())?;
    with_conn(|c| {
        c.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            rusqlite::params![nokkel, tekst],
        )
        .map(|_| ())
    })
}

pub fn rec_list(grense: usize) -> Result<Vec<Value>, String> {
    with_conn(|c| {
        let mut stmt = c.prepare(
            "SELECT path, name, date, kirkeaar, last_opened FROM recent_services
             ORDER BY last_opened DESC LIMIT ?1",
        )?;
        let rader = stmt.query_map([grense as i64], |r| {
            Ok(serde_json::json!({
                "path": r.get::<_, String>(0)?,
                "name": r.get::<_, String>(1)?,
                "date": r.get::<_, String>(2)?,
                "kirkeaar": r.get::<_, Option<String>>(3)?.unwrap_or_default(),
                "last_opened": r.get::<_, i64>(4)?,
            }))
        })?;
        Ok(rader.filter_map(|r| r.ok()).collect())
    })
}

pub fn rec_touch(sti: &str, navn: &str, dato: &str, kirkeaar: &str) -> Result<(), String> {
    let naa = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    with_conn(|c| {
        c.execute(
            "INSERT INTO recent_services (path, name, date, kirkeaar, last_opened) VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(path) DO UPDATE SET name = excluded.name, date = excluded.date,
             kirkeaar = excluded.kirkeaar, last_opened = excluded.last_opened",
            rusqlite::params![sti, navn, dato, kirkeaar, naa],
        )
        .map(|_| ())
    })
}

pub fn rec_remove(sti: &str) -> Result<(), String> {
    with_conn(|c| {
        c.execute("DELETE FROM recent_services WHERE path = ?1", [sti])
            .map(|_| ())
    })
}

#[cfg(test)]
mod tester {
    use super::*;
    use std::sync::Mutex as TestMutex;

    /// Testene deler prosess (og dermed CONN + LITURGI_DB_DIR) — serialiser.
    static TESTLS: TestMutex<()> = TestMutex::new(());

    fn frisk_db(navn: &str) {
        let dir = std::env::temp_dir().join(format!("liturgi-db-test-{navn}"));
        let _ = fs::remove_dir_all(&dir);
        std::env::set_var("LITURGI_DB_DIR", &dir);
        // nullstill den globale forbindelsen så neste åpning bruker ny dir
        if let Some(holder) = CONN.get() {
            if let Ok(mut guard) = holder.lock() {
                *guard = None;
            }
        }
    }

    #[test]
    fn get_set_roundtrip_og_null() {
        let _ls = TESTLS.lock().unwrap_or_else(|e| e.into_inner());
        frisk_db("get-set");
        assert_eq!(db_get("ingen").unwrap(), Value::Null);
        db_set(
            "k1",
            &serde_json::json!({"b": [1, 2, {"n": "Nils Nilsen"}]}),
        )
        .unwrap();
        assert_eq!(
            db_get("k1").unwrap(),
            serde_json::json!({"b": [1, 2, {"n": "Nils Nilsen"}]})
        );
        db_set("k1", &serde_json::json!("tekst")).unwrap();
        assert_eq!(db_get("k1").unwrap(), serde_json::json!("tekst"));
        db_set("k2", &Value::Null).unwrap();
        assert_eq!(db_get("k2").unwrap(), Value::Null);
    }

    #[test]
    fn nylig_sortert_upsert_fjern() {
        let _ls = TESTLS.lock().unwrap_or_else(|e| e.into_inner());
        frisk_db("nylig");
        // touch-tidspunktene i millisekunder kan kollidere — gi avstand
        use std::thread::sleep;
        use std::time::Duration;
        let pause = || sleep(Duration::from_millis(4));
        pause();
        rec_touch("/a.liturgi", "A", "2027-01-03", "").unwrap();
        pause();
        rec_touch("/b.liturgi", "B", "2027-01-10", "B").unwrap();
        pause();
        rec_touch("/c.liturgi", "C", "2027-02-01", "").unwrap();
        let liste = rec_list(8).unwrap();
        assert_eq!(liste[0]["name"], "C");
        assert_eq!(liste.len(), 3);
        pause();
        rec_touch("/a.liturgi", "A2", "2027-01-03", "kirkeaar").unwrap();
        let liste = rec_list(8).unwrap();
        assert_eq!(liste.len(), 3);
        assert_eq!(liste[0]["name"], "A2");
        assert_eq!(liste[0]["kirkeaar"], "kirkeaar");
        assert_eq!(rec_list(2).unwrap().len(), 2);
        rec_remove("/a.liturgi").unwrap();
        assert_eq!(rec_list(8).unwrap().len(), 2);
    }

    #[test]
    fn migrering_paa_gammelt_bibliotekskjema() {
        let _ls = TESTLS.lock().unwrap_or_else(|e| e.into_inner());
        frisk_db("migrering");
        {
            let dir = db_dir();
            fs::create_dir_all(&dir).unwrap();
            let conn = Connection::open(dir.join("liturgi.db")).unwrap();
            conn.execute_batch(
                "CREATE TABLE bibliotek (
                    kilde TEXT NOT NULL, seksjon TEXT NOT NULL DEFAULT '',
                    ledd TEXT NOT NULL, alt_label TEXT NOT NULL DEFAULT '',
                    tekst TEXT NOT NULL DEFAULT '',
                    PRIMARY KEY (kilde, ledd, alt_label));",
            )
            .unwrap();
            conn.execute(
                "INSERT INTO bibliotek (kilde, ledd, tekst) VALUES ('K', 'L1', 't')",
                [],
            )
            .unwrap();
        }
        assert_eq!(db_get("x").unwrap(), Value::Null);
        let ledd_id: Vec<String> = with_conn(|c| {
            let mut stmt = c.prepare("SELECT ledd_id FROM bibliotek WHERE ledd = 'L1'")?;
            let rader = stmt.query_map([], |r| r.get(0))?;
            Ok(rader.filter_map(|r| r.ok()).collect())
        })
        .unwrap();
        assert_eq!(ledd_id, vec!["L1".to_string()]);
        let k = with_conn(|c| Ok(kolonner(c, "bibliotek"))).unwrap();
        assert!(k.contains(&"intro_tekst".to_string()));
        assert!(k.contains(&"avsl_tekst".to_string()));
    }
}
