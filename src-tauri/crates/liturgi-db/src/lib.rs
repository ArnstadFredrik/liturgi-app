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
use serde_json::{json, Value};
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
    fn bib_sync_dedupe_counts_sig_search() {
        let _ls = TESTLS.lock().unwrap_or_else(|e| e.into_inner());
        frisk_db("bib");
        let e1 =
            serde_json::json!({"ledd": "Sanctus", "tekst": "Helig, helig", "seksjon": "Liturgi"});
        let e2 = serde_json::json!({"ledd": "Sanctus", "tekst": "Alternativ tekst", "seksjon": "Liturgi"});
        let e3 = serde_json::json!({"ledd": "Sanctus", "tekst": "Tredje", "seksjon": "Liturgi"});
        bib_sync("K", &[e1, e2, e3]).unwrap();
        // dedupe: alt_label -> '', 'Alternativ 2', 'Alternativ 3'
        let alle = bib_search("", 100).unwrap();
        assert_eq!(alle.len(), 3);
        let labels: Vec<&str> = alle
            .iter()
            .map(|r| r["alt_label"].as_str().unwrap())
            .collect();
        assert!(
            labels.contains(&"")
                && labels.contains(&"Alternativ 2")
                && labels.contains(&"Alternativ 3")
        );
        // counts + sig (n per kilde)
        let counts = bib_counts().unwrap();
        assert_eq!(counts, vec![("K".to_string(), 3)]);
        let sig = bib_sig().unwrap();
        assert_eq!(sig.len(), 1);
        assert_eq!(sig[0].1, 3);
        // samme innhold = samme hash (deterministisk)
        assert_eq!(bib_sig().unwrap()[0].2, sig[0].2);
        // endret tekst -> endret hash (innhold fanges, ikke bare antall)
        bib_sync(
            "K",
            &[serde_json::json!({"ledd": "Sanctus", "tekst": "ENDRET"})],
        )
        .unwrap();
        assert_ne!(bib_sig().unwrap()[0].2, sig[0].2);
        // sync erstatter kildeens rader (ikke dupliserer)
        assert_eq!(bib_counts().unwrap()[0].1, 1);
        // fuzzy-sk: ordrekkeflige ord + prefiks
        bib_sync(
            "K",
            &[
                serde_json::json!({"ledd": "Hellig sanctus", "tekst": "Helig", "seksjon": "Messe"}),
                serde_json::json!({"ledd": "Innledning", "tekst": "Noe annet", "seksjon": "Messe"}),
            ],
        )
        .unwrap();
        let treff = bib_search("hellig sanct", 100).unwrap();
        assert_eq!(treff.len(), 1);
        assert_eq!(treff[0]["ledd"], "Hellig sanctus");
    }

    #[test]
    fn bib_bruker_crud_og_mine_ledd_bonus() {
        let _ls = TESTLS.lock().unwrap_or_else(|e| e.into_inner());
        frisk_db("bib-bruker");
        let id = bib_user_add(&serde_json::json!({"mappe": "Bryllup", "ledd": "Ringene", "tekst": "Veksling av ringer", "tags": "bryllup"})).unwrap();
        assert!(id > 0);
        bib_user_update(id, &serde_json::json!({"mappe": "Bryllup", "ledd": "Ringene", "alt_label": "Alternativ", "tekst": "Ringer byttes", "tags": ""})).unwrap();
        let liste = bib_user_list().unwrap();
        assert_eq!(liste.len(), 1);
        assert_eq!(liste[0]["tekst"], "Ringer byttes");
        // egne ledd skorer hyere (0,5-bonus) i sket
        bib_sync("K", &[serde_json::json!({"ledd": "Ringene", "tekst": "Bibliotek-ringe-tekst", "seksjon": "Vigsel"})]).unwrap();
        let treff = bib_search("ringene", 100).unwrap();
        assert!(treff.len() >= 2);
        assert_eq!(
            treff[0]["kilde"].as_str().unwrap().starts_with("Mine ledd"),
            true
        );
        bib_user_delete(id).unwrap();
        assert_eq!(bib_user_list().unwrap().len(), 0);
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

// ---------- bibliotek: oppslagsregister (portert fra db.cjs) ----------

/// Antall rader per kilde.
pub fn bib_counts() -> Result<Vec<(String, i64)>, String> {
    with_conn(|c| {
        let mut stmt = c.prepare("SELECT kilde, COUNT(*) AS n FROM bibliotek GROUP BY kilde")?;
        let rader = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))?;
        Ok(rader.filter_map(|r| r.ok()).collect())
    })
}

/// djb2-hash over UTF-16-kodeenheter (samme som JS charCodeAt-lkke).
fn js_hash(s: &str) -> u32 {
    let mut h: u32 = 5381;
    for enhet in s.encode_utf16() {
        h = (h.wrapping_shl(5).wrapping_add(h)).wrapping_add(enhet as u32);
    }
    h
}

/// Signatur per kilde: antall + ordens-uavhengig innholdshash.
pub fn bib_sig() -> Result<Vec<(String, i64, u32)>, String> {
    with_conn(|c| {
        let mut stmt = c.prepare(
            "SELECT kilde, seksjon, ledd, ledd_id, alt_label, tekst, intro_tekst, avsl_tekst FROM bibliotek",
        )?;
        let rader = stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, Option<String>>(6)?.unwrap_or_default(),
                r.get::<_, Option<String>>(7)?.unwrap_or_default(),
            ))
        })?;
        let mut sig: Vec<(String, i64, u32)> = Vec::new();
        let mut indeks: std::collections::HashMap<String, usize> = std::collections::HashMap::new();
        for rad in rader {
            let (kilde, seksjon, ledd, ledd_id, alt, tekst, intro, avsl) = rad?;
            let s = format!(
                "{seksjon}\u{1}{ledd}\u{1}{ledd_id}\u{1}{alt}\u{1}{tekst}\u{1}{intro}\u{1}{avsl}"
            );
            let h = js_hash(&s);
            let e = indeks.entry(kilde.clone()).or_insert_with(|| {
                sig.push((kilde.clone(), 0, 0));
                sig.len() - 1
            });
            sig[*e].1 += 1;
            sig[*e].2 = sig[*e].2.wrapping_add(h);
        }
        Ok(sig)
    })
}

/// bibSync — erstatt kildeens rader, transaksjon, dedupe p (ledd, alt_label)
/// med 'Alternativ N'-generering (samme semantikk som db.cjs).
pub fn bib_sync(kilde: &str, entries: &[Value]) -> Result<(), String> {
    with_conn(|c| {
        let tx = c.unchecked_transaction()?;
        tx.execute("DELETE FROM bibliotek WHERE kilde = ?1", [kilde])?;
        let mut sett: std::collections::HashSet<String> = std::collections::HashSet::new();
        {
            let mut ins = tx
                .prepare(
                    "INSERT INTO bibliotek (kilde, seksjon, ledd, ledd_id, alt_label, tekst, intro_tekst, avsl_tekst)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                )?;
            for e in entries {
                let ledd = e
                    .get("ledd")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let base = e
                    .get("alt_label")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let mut l = base.clone();
                let mut n = if sett.contains(&format!("{ledd}|{l}")) {
                    1
                } else {
                    0
                };
                while sett.contains(&format!("{ledd}|{l}")) {
                    n += 1;
                    l = format!(
                        "{} {n}",
                        if base.is_empty() {
                            "Alternativ"
                        } else {
                            base.as_str()
                        }
                    );
                }
                sett.insert(format!("{ledd}|{l}"));
                let seksjon = e.get("seksjon").and_then(|v| v.as_str()).unwrap_or("");
                let ledd_id = e.get("ledd_id").and_then(|v| v.as_str()).unwrap_or("");
                let tekst = e.get("tekst").and_then(|v| v.as_str()).unwrap_or("");
                let intro = e.get("intro_tekst").and_then(|v| v.as_str()).unwrap_or("");
                let avsl = e.get("avsl_tekst").and_then(|v| v.as_str()).unwrap_or("");
                ins.execute(rusqlite::params![
                    kilde, seksjon, ledd, ledd_id, l, tekst, intro, avsl
                ])?;
            }
        }
        tx.commit().map(|_| ())
    })
}

pub fn bib_user_list() -> Result<Vec<Value>, String> {
    with_conn(|c| {
        let mut stmt = c.prepare(
            "SELECT id, mappe, ledd, alt_label, tekst, tags, opprettet FROM bibliotek_bruker ORDER BY mappe, ledd, id",
        )?;
        let rader = stmt.query_map([], |r| {
            Ok(json!({
                "id": r.get::<_, i64>(0)?,
                "mappe": r.get::<_, String>(1)?,
                "ledd": r.get::<_, String>(2)?,
                "alt_label": r.get::<_, String>(3)?,
                "tekst": r.get::<_, String>(4)?,
                "tags": r.get::<_, String>(5)?,
                "opprettet": r.get::<_, String>(6)?
            }))
        })?;
        Ok(rader.filter_map(|r| r.ok()).collect())
    })
}

pub fn bib_user_add(r: &Value) -> Result<i64, String> {
    let get = |k: &str| r.get(k).and_then(|v| v.as_str()).unwrap_or("").to_string();
    let naa = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    // opprettet = ISO-8601 (som new Date().toISOString() i db.cjs)
    let iso = iso_utc(naa);
    with_conn(|c| {
        c.execute(
            "INSERT INTO bibliotek_bruker (mappe, ledd, alt_label, tekst, tags, opprettet) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            rusqlite::params![get("mappe"), get("ledd"), get("alt_label"), get("tekst"), get("tags"), iso],
        )
        .map(|_| c.last_insert_rowid())
    })
}

pub fn bib_user_update(id: i64, r: &Value) -> Result<(), String> {
    let get = |k: &str| r.get(k).and_then(|v| v.as_str()).unwrap_or("").to_string();
    with_conn(|c| {
        c.execute(
            "UPDATE bibliotek_bruker SET mappe = ?1, ledd = ?2, alt_label = ?3, tekst = ?4, tags = ?5 WHERE id = ?6",
            rusqlite::params![get("mappe"), get("ledd"), get("alt_label"), get("tekst"), get("tags"), id],
        )
        .map(|_| ())
    })
}

pub fn bib_user_delete(id: i64) -> Result<(), String> {
    with_conn(|c| {
        c.execute("DELETE FROM bibliotek_bruker WHERE id = ?1", [id])
            .map(|_| ())
    })
}

/// millis-siden-epoch -> ISO-8601 UTC (uten eksterne crates).
fn iso_utc(ms: u64) -> String {
    let dager = ms / 86_400_000;
    let rest = ms % 86_400_000;
    let (t, m, s) = (rest / 3_600_000, (rest / 60_000) % 60, (rest / 1000) % 60);
    // sivile datoer fra epoch-dag (Howard Hinnants algoritme)
    let z = dager as i64 + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let mnd = if mp < 10 { mp + 3 } else { mp - 9 };
    let aar = if mnd <= 2 { y + 1 } else { y };
    format!("{aar:04}-{mnd:02}-{d:02}T{t:02}:{m:02}:{s:02}.000Z")
}

/// Enkel nb-aktig sortering (fold, som nb_nokkel i kommandoer.rs).
fn fold(s: &str) -> String {
    s.to_lowercase()
        .chars()
        .map(|c| match c {
            'æ' | 'Æ' => 'a',
            'ø' | 'Ø' => 'o',
            'å' | 'Å' => 'a',
            other => other,
        })
        .collect()
}

/// bibSearch — fuzzy: alle rader + egne 'Mine ledd', prefiks-score per ord,
/// ord i hva som helst rekkeflge, +0,5-bonus for egne ledd (som db.cjs).
pub fn bib_search(q: &str, limit: usize) -> Result<Vec<Value>, String> {
    with_conn(|c| {
        let mut alle: Vec<Value> = Vec::new();
        {
            let mut stmt = c.prepare(
                "SELECT kilde, seksjon, ledd, ledd_id, alt_label, tekst, intro_tekst, avsl_tekst FROM bibliotek",
            )?;
            let rader = stmt.query_map([], |r| {
                Ok(json!({
                    "kilde": r.get::<_, String>(0)?,
                    "seksjon": r.get::<_, String>(1)?,
                    "ledd": r.get::<_, String>(2)?,
                    "ledd_id": r.get::<_, String>(3)?,
                    "alt_label": r.get::<_, String>(4)?,
                    "tekst": r.get::<_, String>(5)?,
                    "intro_tekst": r.get::<_, Option<String>>(6)?,
                    "avsl_tekst": r.get::<_, Option<String>>(7)?
                }))
            })?;
            alle.extend(rader.filter_map(|r| r.ok()));
        }
        {
            let mut stmt =
                c.prepare("SELECT mappe, ledd, alt_label, tekst, tags FROM bibliotek_bruker")?;
            let rader = stmt.query_map([], |r| {
                let mappe = r.get::<_, String>(0)?;
                let ledd = r.get::<_, String>(1)?;
                Ok(json!({
                    "kilde": format!("Mine ledd{}", if mappe.is_empty() { String::new() } else { format!(" \u{b7} {mappe}") }),
                    "seksjon": if mappe.is_empty() { "Mine ledd".to_string() } else { mappe },
                    "ledd": ledd,
                    "alt_label": r.get::<_, String>(2)?,
                    "tekst": r.get::<_, String>(3)?,
                    "tags": r.get::<_, String>(4)?
                }))
            })?;
            alle.extend(rader.filter_map(|r| r.ok()));
        }
        alle.retain(|r| !r["tekst"].as_str().unwrap_or("").trim().is_empty());
        let ord: Vec<String> = q
            .to_lowercase()
            .split(|c: char| c.is_whitespace() || c == ',')
            .filter(|w| w.chars().count() >= 2)
            .map(|w| w.to_string())
            .collect();
        if ord.is_empty() {
            alle.sort_by(|a, b| {
                fold(a["seksjon"].as_str().unwrap_or(""))
                    .cmp(&fold(b["seksjon"].as_str().unwrap_or("")))
                    .then_with(|| {
                        fold(a["ledd"].as_str().unwrap_or(""))
                            .cmp(&fold(b["ledd"].as_str().unwrap_or("")))
                    })
            });
            alle.truncate(limit);
            return Ok(alle);
        }
        let mut scored: Vec<(f64, Value)> = Vec::new();
        for r in alle {
            let hay = format!(
                "{} {} {}",
                r["ledd"].as_str().unwrap_or(""),
                r["seksjon"].as_str().unwrap_or(""),
                r["tags"].as_str().unwrap_or("")
            )
            .to_lowercase();
            let mut score = 0.0;
            for w in &ord {
                if hay.contains(w.as_str()) {
                    score += 1.0;
                }
            }
            if score > 0.0 {
                if r["kilde"].as_str().unwrap_or("").starts_with("Mine ledd") {
                    score += 0.5;
                }
                scored.push((score, r));
            }
        }
        scored.sort_by(|a, b| {
            b.0.partial_cmp(&a.0)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| {
                    fold(a.1["seksjon"].as_str().unwrap_or(""))
                        .cmp(&fold(b.1["seksjon"].as_str().unwrap_or("")))
                })
                .then_with(|| {
                    fold(a.1["ledd"].as_str().unwrap_or(""))
                        .cmp(&fold(b.1["ledd"].as_str().unwrap_or("")))
                })
                .then_with(|| {
                    fold(a.1["alt_label"].as_str().unwrap_or(""))
                        .cmp(&fold(b.1["alt_label"].as_str().unwrap_or("")))
                })
        });
        scored.truncate(limit);
        Ok(scored.into_iter().map(|(_, r)| r).collect())
    })
}
