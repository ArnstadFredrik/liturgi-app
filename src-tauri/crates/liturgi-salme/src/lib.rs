//! Salmedatabasen (gudstjeneste.no) — portert fra `electron/salmer.cjs` +
//! `salme-cache.cjs`. Ren logikk er testbar (`cargo test` overalt); HTTP-
//! klienten (reqwest med cookie-jar) brukes av Tauri-kommandoene.
//!
//! Flyt: login (POST doLogin, manuelle redirects for CFID/CFTOKEN-cookies)
//! -> abonnement (doSetSubscription) -> sk (doAdvSearchMediatJson) ->
//! kurv (doAddItemListToCart) -> registrering (doRegisterItems) ->
//! generert tekstfil. Tekster caches i db ('salmeCache'), bruksstatistikk
//! i 'salmeBruk', offline-registreringer i 'salmeRegistrerKo'.
//!
//! Passord: mac lagres i Keychain (keyring); env-lan
//! LITURGI_SALME_USER/LITURGI_SALME_PASS brukes hvis db mangler login
//! (aldri logget).

use liturgi_db::{db_get, db_set};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::sync::Mutex;

pub const BASE: &str = "https://gudstjeneste.no/";
const DAG_MS: i64 = 24 * 60 * 60 * 1000;
const OFTE_GRENS: usize = 3;

// ---------- ren logikk (testbar) ----------

/// normaliserNr: ledende nuller stttes ('048' -> '48', '000' -> uendret).
pub fn normaliser_nr(nr: &str) -> String {
    let s = nr.trim();
    let ren = s.trim_start_matches('0');
    if ren.is_empty() {
        s.to_string()
    } else {
        ren.to_string()
    }
}

/// cacheN\u{f8}kkel: 'nr:<nummer>' eller 't:<tittel>' (mellomrom kollapset).
pub fn cache_noekkel(q: &Value) -> String {
    let nr = q.get("nr").and_then(|v| v.as_str()).unwrap_or("");
    if !nr.is_empty() {
        let n = nr.to_lowercase().split_whitespace().collect::<String>();
        let ren = n.trim_start_matches('0');
        return format!("nr:{}", if ren.is_empty() { n.as_str() } else { ren });
    }
    let tittel = q.get("tittel").and_then(|v| v.as_str()).unwrap_or("");
    format!(
        "t:{}",
        tittel
            .to_lowercase()
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ")
    )
}

/// NOS13-nummer fra productno: '70048' -> '48', '70948.1N' -> '948.1'.
pub fn nos13_nr(productno: &str) -> String {
    // eksakt JS-regex: /^70\s*0*(\d{1,4}(?:\.\d+)?)/ — '70'-prefiks kreves,
    // deretter nuller som skjres, s 1-4 siffer + evt. .desimaler
    let s = productno.trim();
    let rest = match s.strip_prefix("70") {
        Some(r) => r,
        None => return String::new(),
    };
    let ren = rest.trim_start_matches('0');
    let mut tall = String::new();
    let mut siffer = 0;
    for c in ren.chars() {
        if c.is_ascii_digit() && siffer < 4 {
            tall.push(c);
            siffer += 1;
        } else {
            break;
        }
    }
    if siffer == 0 {
        return String::new();
    }
    // evt. desimaler (.N)
    let rest2 = &ren[tall.len()..];
    if let Some(etter) = rest2.strip_prefix('.') {
        let des: String = etter.chars().take_while(|c| c.is_ascii_digit()).collect();
        if !des.is_empty() {
            tall.push('.');
            tall.push_str(&des);
        }
    }
    tall
}

/// Er et cache-treff gyldig for sprringen? Nummersk krever EKSAKT
/// NOS13-nummer (gammelt prefix-sk ga feil-cachede entrer).
pub fn gyldig_treff(q: &Value, cachet: Option<&Value>) -> bool {
    let cachet = match cachet {
        Some(c) => c,
        None => return false,
    };
    let nr = normaliser_nr(q.get("nr").and_then(|v| v.as_str()).unwrap_or(""));
    if nr.is_empty() {
        return true;
    }
    let cachet_nr = cachet
        .get("productno")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if cachet_nr.is_empty() {
        return false;
    }
    nos13_nr(&cachet_nr).trim_start_matches('0').to_lowercase() == nr.to_lowercase()
}

/// Filtrer treff p EKSAKT NOS13-nummer (serverens nummersk er prefix-basert).
pub fn filtrer_paa_nummer(treff: &[Value], nr: &str) -> Vec<Value> {
    let n = normaliser_nr(nr).to_lowercase();
    if n.is_empty() {
        return treff.to_vec();
    }
    treff
        .iter()
        .filter(|t| {
            nos13_nr(t.get("productno").and_then(|v| v.as_str()).unwrap_or(""))
                .trim_start_matches('0')
                .to_lowercase()
                == n
        })
        .cloned()
        .collect()
}

/// ISO-dato -> dd.mm.\u{e5}\u{e5}\u{e5}\u{e5} (skjemadata).
pub fn til_skjema_dato(iso: &str) -> String {
    let b: Vec<&str> = iso.split('-').collect();
    if b.len() == 3 {
        format!("{}.{}.{}", b[2], b[1], b[0])
    } else {
        iso.to_string()
    }
}

/// erInnloggetSide: feil innlogging redirecter til dspLogin / viser
/// 'Glemt passord?' / 'du m\u{e5} f\u{f8}rst logg inn'.
pub fn er_innlogget_side(html: &str) -> bool {
    let s = html.to_lowercase();
    !s.contains("dsplogin")
        && !s.contains("glemt passord")
        && !s.contains("du m\u{e5} f\u{f8}rst logg inn")
}

/// velgTreff: nummersk -> hovedarrangementet (productno 70xxx) frst;
/// tittelsk -> flest tittel-ord-treff.
pub fn velg_treff(treff: &[Value], q: &Value) -> Option<Value> {
    if treff.is_empty() {
        return None;
    }
    let nr = q.get("nr").and_then(|v| v.as_str()).unwrap_or("");
    if !nr.is_empty() {
        let hoved = treff.iter().find(|t| {
            // eksakt /\^70\d{3}(\.\d+)?$/ — hovedarrangementet frst
            let p = t
                .get("productno")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            let rest = match p.strip_prefix("70") {
                Some(r) => r,
                None => return false,
            };
            let siffer: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
            siffer.len() == 3
                && (rest.len() == 3
                    || (rest.len() > 3
                        && rest.as_bytes()[3] == b'.'
                        && rest[4..].chars().all(|c| c.is_ascii_digit())))
        });
        return Some(hoved.cloned().unwrap_or_else(|| treff[0].clone()));
    }
    let tittel = q.get("tittel").and_then(|v| v.as_str()).unwrap_or("");
    if tittel.is_empty() {
        return Some(treff[0].clone());
    }
    let ord: Vec<String> = tittel
        .to_lowercase()
        .split_whitespace()
        .map(|s| s.to_string())
        .collect();
    let mut best: Option<&Value> = None;
    let mut best_poeng = -1i64;
    for t in treff {
        let s = format!(
            "{} {}",
            t.get("title").and_then(|v| v.as_str()).unwrap_or(""),
            t.get("title2").and_then(|v| v.as_str()).unwrap_or("")
        )
        .to_lowercase();
        let poeng = ord.iter().filter(|o| s.contains(o.as_str())).count() as i64;
        if poeng > best_poeng {
            best_poeng = poeng;
            best = Some(t);
        }
    }
    best.cloned()
}

// ---------- cache + bruk (db 'salmeCache'/'salmeBruk') ----------

fn iso_dato_i_dag_offset(dager: i64) -> String {
    let ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
        + dager * DAG_MS;
    let dager = ms.div_euclid(DAG_MS);
    // sivile datoer (sivile-epoch-algoritmen)
    let z = dager + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let mnd = if mp < 10 { mp + 3 } else { mp - 9 };
    let aar = if mnd <= 2 { y + 1 } else { y };
    format!("{aar:04}-{mnd:02}-{d:02}")
}

pub fn registrer_bruk(q: &Value, dato: &str) -> bool {
    let nk = cache_noekkel(q);
    let bruk_v = db_get("salmeBruk").unwrap_or(json!({}));
    let mut bruk = bruk_v.as_object().cloned().unwrap_or_default();
    let mut b = bruk.get(&nk).cloned().unwrap_or(json!({
        "nr": q.get("nr").and_then(|v| v.as_str()).unwrap_or(""),
        "tittel": q.get("tittel").and_then(|v| v.as_str()).unwrap_or(""),
        "antall": 0,
        "datoer": []
    }));
    let antall = b.get("antall").and_then(|v| v.as_i64()).unwrap_or(0) + 1;
    b["antall"] = json!(antall);
    if b.get("nr")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .is_empty()
    {
        b["nr"] = json!(q.get("nr").and_then(|v| v.as_str()).unwrap_or(""));
    }
    if b.get("tittel")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .is_empty()
    {
        b["tittel"] = json!(q.get("tittel").and_then(|v| v.as_str()).unwrap_or(""));
    }
    let idag = iso_dato_i_dag_offset(0);
    let mut datoer: Vec<Value> = b
        .get("datoer")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    datoer.push(json!(if dato.is_empty() {
        idag.clone()
    } else {
        dato.to_string()
    }));
    let start = datoer.len().saturating_sub(40);
    b["datoer"] = json!(datoer[start..]);
    b["sist"] = json!(if dato.is_empty() {
        idag
    } else {
        dato.to_string()
    });
    bruk.insert(nk, b.clone());
    let _ = db_set("salmeBruk", &Value::Object(bruk));
    // ofte brukt = OFTE_GRENS+ bruk siste 90 dager
    let grense = iso_dato_i_dag_offset(-90);
    let siste90 = b["datoer"]
        .as_array()
        .map(|a| {
            a.iter()
                .filter(|d| d.as_str().unwrap_or("") >= grense.as_str())
                .count()
        })
        .unwrap_or(0);
    siste90 >= OFTE_GRENS
}

pub fn cache_tekst(q: &Value, valgt: &Value, tekst: &str) {
    let nk = cache_noekkel(q);
    let c_v = db_get("salmeCache").unwrap_or(json!({}));
    let mut c = c_v.as_object().cloned().unwrap_or_default();
    c.insert(
        nk,
        json!({
            "tekst": tekst,
            "tittel": valgt.get("title").and_then(|v| v.as_str()).unwrap_or(""),
            "tittel2": valgt.get("title2").and_then(|v| v.as_str()).unwrap_or(""),
            "tekstForfatter": valgt.get("tekst").and_then(|v| v.as_str()).unwrap_or(""),
            "melodi": valgt.get("melodi").and_then(|v| v.as_str()).unwrap_or(""),
            "rettighet": valgt.get("rettighet").and_then(|v| v.as_str()).unwrap_or(""),
            "mediaid": valgt.get("mediaid").cloned().unwrap_or(Value::Null),
            "productno": valgt.get("productno").and_then(|v| v.as_str()).unwrap_or(""),
            "nr": q.get("nr").and_then(|v| v.as_str()).unwrap_or(""),
            "hentet": iso_dato_i_dag_offset(0)
        }),
    );
    let _ = db_set("salmeCache", &Value::Object(c));
    rydd_cache();
}

fn rydd_cache() -> usize {
    let c_v = db_get("salmeCache").unwrap_or(json!({}));
    let bruk_v = db_get("salmeBruk").unwrap_or(json!({}));
    let grense = iso_dato_i_dag_offset(-90);
    let mut c = c_v.as_object().cloned().unwrap_or_default();
    let bruk = bruk_v.as_object().cloned().unwrap_or_default();
    let mut ryddet = 0;
    for k in c.keys().cloned().collect::<Vec<_>>() {
        let hentet = c[&k]
            .get("hentet")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let lite_brukt = match bruk.get(&k) {
            None => true,
            Some(b) => {
                let mut siste: Vec<String> = b
                    .get("datoer")
                    .and_then(|v| v.as_array())
                    .map(|a| {
                        a.iter()
                            .filter_map(|d| d.as_str().map(String::from))
                            .collect()
                    })
                    .unwrap_or_default();
                if let Some(s) = b.get("sist").and_then(|v| v.as_str()) {
                    siste.push(s.to_string());
                }
                siste.sort();
                siste
                    .last()
                    .map(|s| s.as_str() < grense.as_str())
                    .unwrap_or(true)
            }
        };
        if hentet < grense && lite_brukt {
            c.remove(&k);
            ryddet += 1;
        }
    }
    if ryddet > 0 {
        let _ = db_set("salmeCache", &Value::Object(c));
    }
    ryddet
}

pub fn cache_treff(q: &Value) -> Option<Value> {
    let nk = cache_noekkel(q);
    let c = db_get("salmeCache").ok()?;
    c.get(&nk).cloned()
}

// ---------- innlogging (passord: Keychain p mac / env-lan) ----------

/// Les passordet: db-nøkkel 'salmeLogin' (Keychain-referanse) eller
/// env-lånet LITURGI_SALME_USER/LITURGI_SALME_PASS. Verdiene returneres
/// til HTTP-klienten — aldri logget.
/// Electron safeStorage (macOS): passEnc = base64('v10' + AES-128-CBC).
/// Nkkel: PBKDF2-SHA1('big secret', 'saltysalt', 1003 iter), IV = 16 mellomrom.
#[cfg(target_os = "macos")]
pub fn dekrypter_safe_storage(pass_enc_b64: &str) -> Result<String, String> {
    use base64::Engine;
    let data = base64::engine::general_purpose::STANDARD
        .decode(pass_enc_b64.trim())
        .map_err(|e| e.to_string())?;
    let kropp = data
        .strip_prefix(b"v10")
        .ok_or("Ukjent safeStorage-format")?;
    let mut nk = [0u8; 16];
    pbkdf2::pbkdf2::<hmac::Hmac<sha1::Sha1>>(b"big secret", b"saltysalt", 1003, &mut nk);
    type Aes128CbcDec = cbc::Decryptor<aes::Aes128>;
    let iv = [0x20u8; 16];
    let mut buf = kropp.to_vec();
    // CBC manuelt med aes-crate (cbc 0.2-API-et er annerledes):
    // hver blokk dekrypteres og XOR-es med forrige ciphertext-blokk (IV = 16 mellomrom)
    use aes::cipher::{generic_array::GenericArray, BlockDecrypt, KeyInit};
    let cipher = aes::Aes128::new_from_slice(&nk).map_err(|e| e.to_string())?;
    if kropp.is_empty() || kropp.len() % 16 != 0 {
        return Err("Ugyldig safeStorage-lengde".to_string());
    }
    let mut forrige = [0x20u8; 16];
    let mut ut = Vec::with_capacity(kropp.len());
    for blokk in kropp.chunks(16) {
        let mut b = [0u8; 16];
        b.copy_from_slice(blokk);
        let mut dek = b;
        cipher.decrypt_block(GenericArray::from_mut_slice(&mut dek));
        for (i, byte) in dek.iter_mut().enumerate() {
            *byte ^= forrige[i];
        }
        ut.extend_from_slice(&dek);
        forrige = b;
    }
    let pt = &ut[..];
    let pad = *pt.last().unwrap_or(&0) as usize;
    let slutt = pt.len().saturating_sub(pad.min(16));
    String::from_utf8(pt[..slutt].to_vec())
        .map_err(|_| "Ugyldig utf-8 etter dekryptering".to_string())
}

pub fn hent_login() -> Result<Option<(String, String)>, String> {
    let login = db_get("salmeLogin").unwrap_or(Value::Null);
    let user = login
        .get("user")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if !user.is_empty() {
        // migrering: Electron lagret passordet safeStorage-kryptert i db
        let pass_enc = login
            .get("passEnc")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        #[cfg(target_os = "macos")]
        if !pass_enc.is_empty() && pass_enc != "keyring" {
            if let Ok(pass) = dekrypter_safe_storage(&pass_enc) {
                if !pass.is_empty() {
                    return Ok(Some((user, pass)));
                }
            }
        }
        #[cfg(target_os = "macos")]
        {
            let tjeneste = "liturgi-salme";
            let entry = keyring::Entry::new(tjeneste, &user).map_err(|e| e.to_string())?;
            match entry.get_password() {
                Ok(pass) => return Ok(Some((user, pass))),
                Err(keyring::Error::NoEntry) => {}
                Err(e) => return Err(e.to_string()),
            }
        }
    }
    // env-lån (brukerens uttrykkelige ordning): LITURGI_SALME_USER/PASS
    // eller SALME_USER/SALME_PASS
    for (un, pn) in [
        ("LITURGI_SALME_USER", "LITURGI_SALME_PASS"),
        ("SALME_USER", "SALME_PASS"),
    ] {
        let eu = std::env::var(un).unwrap_or_default();
        let ep = std::env::var(pn).unwrap_or_default();
        if !eu.is_empty() && !ep.is_empty() {
            return Ok(Some((eu, ep)));
        }
    }
    if user.is_empty() {
        Ok(None)
    } else {
        Ok(Some((user, String::new())))
    }
}

/// lagre-login: mac -> Keychain + db-peker; ellers feil (som safeStorage-
/// meldingen). Passordet returneres aldri.
pub fn lagre_login(user: &str, pass: &str) -> Result<(), String> {
    let user = user.trim().to_string();
    #[cfg(target_os = "macos")]
    {
        let entry = keyring::Entry::new("liturgi-salme", &user).map_err(|e| e.to_string())?;
        entry.set_password(pass).map_err(|e| e.to_string())?;
        db_set("salmeLogin", &json!({"user": user, "passEnc": "keyring"}))?;
        return Ok(());
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = user;
        let _ = pass;
        Err("Kryptering utilgjengelig (Keychain/Secret Service)".to_string())
    }
}

pub fn logg_ut() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let login = db_get("salmeLogin").unwrap_or(Value::Null);
        if let Some(user) = login.get("user").and_then(|v| v.as_str()) {
            if let Ok(entry) = keyring::Entry::new("liturgi-salme", user) {
                let _ = entry.delete_credential();
            }
        }
    }
    db_set("salmeLogin", &Value::Null)?;
    Ok(())
}

// ---------- registreringk (db 'salmeRegistrerKo') ----------

pub fn legg_i_ko(mediaids: &[String], dato: &str, navn: &str) {
    let ko_v = db_get("salmeRegistrerKo").unwrap_or(json!([]));
    let mut ko: Vec<Value> = ko_v.as_array().cloned().unwrap_or_default();
    let nk = format!(
        "{}|{}",
        if dato.is_empty() { "ingen-dato" } else { dato },
        if navn.is_empty() {
            "Gudstjeneste"
        } else {
            navn
        }
    );
    if let Some(eksisterende) = ko
        .iter_mut()
        .find(|k| k["nokkel"].as_str() == Some(nk.as_str()))
    {
        if let Some(arr) = eksisterende["mediaids"].as_array_mut() {
            for m in mediaids {
                if !arr.iter().any(|x| x.as_str() == Some(m.as_str())) {
                    arr.push(json!(m));
                }
            }
        }
    } else {
        ko.push(json!({
            "nokkel": nk,
            "dato": dato,
            "navn": if navn.is_empty() { "Gudstjeneste" } else { navn },
            "mediaids": mediaids
        }));
    }
    let _ = db_set("salmeRegistrerKo", &json!(ko));
}

pub fn ko_status() -> usize {
    let ko = db_get("salmeRegistrerKo").unwrap_or(json!([]));
    ko.as_array()
        .map(|a| {
            a.iter()
                .filter_map(|k| k["mediaids"].as_array())
                .map(|m| m.len())
                .sum()
        })
        .unwrap_or(0)
}

pub fn ko_liste() -> Vec<Value> {
    db_get("salmeRegistrerKo")
        .unwrap_or(json!([]))
        .as_array()
        .cloned()
        .unwrap_or_default()
}

pub fn ko_lagre(gjen: &[Value]) {
    let _ = db_set("salmeRegistrerKo", &json!(gjen));
}

// ---------- HTTP-klient (async — brukes av Tauri-kommandoene) ----------

pub struct SalmeKlient {
    pub cookies: Mutex<BTreeMap<String, String>>,
    pub innlogget_tid: Mutex<i64>,
}

impl SalmeKlient {
    pub fn ny() -> Self {
        Self {
            cookies: Mutex::new(BTreeMap::new()),
            innlogget_tid: Mutex::new(0),
        }
    }

    pub fn cookie_header(&self) -> String {
        self.cookies
            .lock()
            .map(|c| {
                c.iter()
                    .map(|(k, v)| format!("{k}={v}"))
                    .collect::<Vec<_>>()
                    .join("; ")
            })
            .unwrap_or_default()
    }

    fn lagre_cookies(&self, res: &reqwest::Response) {
        if let Ok(cookies) = res
            .headers()
            .get_all(reqwest::header::SET_COOKIE)
            .iter()
            .map(|v| v.to_str().map(String::from))
            .collect::<Result<Vec<_>, _>>()
        {
            let mut jar = match self.cookies.lock() {
                Ok(j) => j,
                Err(_) => return,
            };
            for c in cookies {
                let pair = c.split(';').next().unwrap_or("");
                if let Some(i) = pair.find('=') {
                    if i > 0 {
                        jar.insert(
                            pair[..i].trim().to_string(),
                            pair[i + 1..].trim().to_string(),
                        );
                    }
                }
            }
        }
    }

    pub async fn hent(&self, sti: &str) -> Result<reqwest::Response, String> {
        let url = format!("{}{}", BASE, sti.trim_start_matches('/'));
        let res = reqwest::Client::new()
            .get(&url)
            .header("cookie", self.cookie_header())
            .header("referer", format!("{}index.cfm/medialib/", BASE))
            .header("user-agent", "Liturgi-app/1.0")
            .send()
            .await
            .map_err(|e| e.to_string())?;
        self.lagre_cookies(&res);
        Ok(res)
    }

    pub async fn hent_tekst(&self, sti: &str) -> Result<String, String> {
        self.hent(sti)
            .await?
            .text()
            .await
            .map_err(|e| e.to_string())
    }

    /// POST doLogin + manuelle redirects (cookies p hvert steg) +
    /// abonnementsvalg. Samme semantikk som loggInn i salmer.cjs.
    pub async fn logg_inn(&self, user: &str, pass: &str) -> Result<(), String> {
        if pass.is_empty() {
            return Err(
                "Passordet mangler for Tauri-versjonen. Taste inn innloggingen p\u{e5} nytt i Innstillinger (lagres i N\u{f8}kkelringen), eller eksporter SALME_USER/SALME_PASS i terminalen"
                    .to_string(),
            );
        }
        {
            let mut jar = self.cookies.lock().map_err(|e| e.to_string())?;
            jar.clear();
        }
        let res = reqwest::Client::new()
            .post(format!("{}index.cfm/users/doLogin/", BASE))
            .header("Content-Type", "application/x-www-form-urlencoded")
            .header("User-Agent", "Liturgi-app/1.0")
            .body(format!(
                "username={}&password={}",
                urlskjerm(user),
                urlskjerm(pass)
            ))
            .send()
            .await
            .map_err(|e| e.to_string())?;
        self.lagre_cookies(&res);
        let mut res = res;
        for _ in 0..6 {
            if !(res.status().is_redirection()) {
                break;
            }
            let lok = res
                .headers()
                .get(reqwest::header::LOCATION)
                .and_then(|v| v.to_str().ok())
                .map(String::from);
            let lok = match lok {
                Some(l) => l,
                None => break,
            };
            let url = if lok.starts_with("http") {
                lok
            } else {
                format!("{}{}", BASE, lok.trim_start_matches('/'))
            };
            res = reqwest::Client::new()
                .get(&url)
                .header("cookie", self.cookie_header())
                .header("User-Agent", "Liturgi-app/1.0")
                .send()
                .await
                .map_err(|e| e.to_string())?;
            self.lagre_cookies(&res);
        }
        let side = res.text().await.map_err(|e| e.to_string())?;
        if !side.contains("dspSubsChoice") && !er_innlogget_side(&side) {
            return Err("Feil brukernavn eller passord".to_string());
        }
        // velg abonnement (frste SubscriptionId i skjemaet)
        let sub_side = self.hent_tekst("index.cfm/users/dspSubsChoice").await?;
        let sub_id = sub_side
            .split("name=\"SubscriptionId\"")
            .nth(1)
            .and_then(|rest| rest.split("value=\"").nth(1))
            .and_then(|rest| rest.split('"').next())
            .unwrap_or("");
        if !sub_id.is_empty() {
            let sett = reqwest::Client::new()
                .post(format!("{}index.cfm/users/doSetSubscription/", BASE))
                .header("cookie", self.cookie_header())
                .header("Content-Type", "application/x-www-form-urlencoded")
                .body(format!("SubscriptionId={}", urlskjerm(sub_id)))
                .send()
                .await
                .map_err(|e| e.to_string())?;
            self.lagre_cookies(&sett);
        }
        let naa = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis() as i64)
            .unwrap_or(0);
        *self.innlogget_tid.lock().map_err(|e| e.to_string())? = naa;
        Ok(())
    }

    /// Sk (doAdvSearchMediatJson) + parsing av recordcount/data-kolonnene.
    pub async fn soek(&self, nr: &str, tittel: &str) -> Result<Vec<Value>, String> {
        let p = format!(
            "ajaxUrl=1&SearchTxt={}&vmediaTypelist=1&vpublicationlist=NOS13&vNos13Number={}&vgenrelist=&vchurchdayslist=&vtagslist=&vcolumnlist=&vlanguagelist=&vreadingList=&vChurchTimeofYearlist=&vbiblereflist=&aAuthorList=&aAuthorList2=&ExTagList=",
            urlskjerm(tittel),
            urlskjerm(nr)
        );
        let tekst = self
            .hent_tekst(&format!("index.cfm/medialib/doAdvSearchMediatJson/?{p}"))
            .await?;
        let j: Value = serde_json::from_str(&tekst)
            .map_err(|_| "Uventet svar fra salmedatabasen".to_string())?;
        let antall = j.get("recordcount").and_then(|v| v.as_i64()).unwrap_or(0);
        let kol = |navn: &str, i: usize| -> String {
            j.get("data")
                .and_then(|d| d.get(navn))
                .and_then(|v| v.as_array())
                .and_then(|a| a.get(i))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string()
        };
        let mut treff = Vec::new();
        for i in 0..antall as usize {
            treff.push(json!({
                "mediaid": kol("mediaid", i),
                "title": kol("title", i),
                "title2": kol("title2", i),
                "tekst": kol("authornamet", i),
                "melodi": kol("authornamem", i),
                "rettighet": kol("authornamearr", i),
                "productno": kol("productno", i)
            }));
        }
        Ok(treff)
    }
}

/// application/x-www-form-urlencoded-koding av en verdi (space->+, tegn->%XX).
pub fn urlskjerm(s: &str) -> String {
    let mut ut = String::new();
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                ut.push(b as char)
            }
            b' ' => ut.push('+'),
            _ => ut.push_str(&format!("%{:02X}", b)),
        }
    }
    ut
}

#[cfg(test)]
mod tester {
    use super::*;

    fn frisk_db(navn: &str) {
        let dir = std::env::temp_dir().join(format!("liturgi-salme-test-{navn}"));
        let _ = std::fs::remove_dir_all(&dir);
        std::env::set_var("LITURGI_DB_DIR", &dir);
    }

    #[test]
    fn normalisering_og_nos13() {
        assert_eq!(normaliser_nr("048"), "48");
        assert_eq!(normaliser_nr("000"), "000");
        assert_eq!(nos13_nr("70048"), "48");
        assert_eq!(nos13_nr("70048II"), "48");
        assert_eq!(nos13_nr("70948.1N"), "948.1");
        assert_eq!(nos13_nr("12345"), "");
    }

    #[test]
    fn cache_nokkel_gyldighet_filtrering() {
        let q = serde_json::json!({"nr": "048"});
        assert_eq!(cache_noekkel(&q), "nr:48");
        let qt = serde_json::json!({"tittel": "  Den  store  Dag "});
        assert_eq!(cache_noekkel(&qt), "t:den store dag");
        // gyldig treff: eksakt NOS13-nummer
        let cachet = serde_json::json!({"productno": "70048", "tekst": "x"});
        assert!(gyldig_treff(&q, Some(&cachet)));
        // feil-cachede entrer fra prefix-sk (348 for 48) avvises
        let feil = serde_json::json!({"productno": "70348", "tekst": "x"});
        assert!(!gyldig_treff(&q, Some(&feil)));
        // entry uten productno kan ikke verifiseres
        let gammel = serde_json::json!({"tekst": "x"});
        assert!(!gyldig_treff(&q, Some(&gammel)));
        // tittelsprringer godtas
        assert!(gyldig_treff(&qt, Some(&cachet)));
        // filtrering: prefix-treff (348/148) kastes for nummer 48
        let treff = vec![
            serde_json::json!({"productno": "70348"}),
            serde_json::json!({"productno": "70048"}),
            serde_json::json!({"productno": "70148"}),
        ];
        let filtrert = filtrer_paa_nummer(&treff, "048");
        assert_eq!(filtrert.len(), 1);
        assert_eq!(filtrert[0]["productno"], "70048");
    }

    #[test]
    fn skjema_dato_og_velg_treff() {
        assert_eq!(til_skjema_dato("2027-01-03"), "03.01.2027");
        // (som i JS find(): frste regex-matchende vinner — serverens
        //  treffrekkeflge styrer, se velgTreff i salmer.cjs)
        let treff = vec![
            serde_json::json!({"productno": "70048", "title": "Hovedvers"}),
            serde_json::json!({"productno": "70048.2", "title": "Andre vers"}),
        ];
        let valgt = velg_treff(&treff, &serde_json::json!({"nr": "48"})).unwrap();
        assert_eq!(valgt["title"], "Hovedvers");
        let valgt2 = velg_treff(&treff, &serde_json::json!({"tittel": "Andre"})).unwrap();
        assert_eq!(valgt2["title"], "Andre vers");
    }

    #[test]
    fn cache_og_bruk_runder() {
        frisk_db("cache");
        let q = serde_json::json!({"nr": "48"});
        assert_eq!(cache_treff(&q), None);
        let valgt = serde_json::json!({"title": "Salme 48", "productno": "70048", "mediaid": "123", "tekst": "T: Ukjent", "melodi": "M: Ukjent", "rettighet": ""});
        cache_tekst(&q, &valgt, "Tekstlinje 1\nTekstlinje 2\n");
        let treff = cache_treff(&q).unwrap();
        assert_eq!(treff["tekst"], "Tekstlinje 1\nTekstlinje 2\n");
        assert_eq!(treff["productno"], "70048");
        assert!(gyldig_treff(&q, Some(&treff)));
        registrer_bruk(&q, "2027-01-03");
        registrer_bruk(&q, "2027-01-10");
        // ko: samme dato+navn grupperes, ulike legges til
        legg_i_ko(&["123".to_string()], "2027-01-03", "Web kirke");
        legg_i_ko(&["124".to_string()], "2027-01-03", "Web kirke");
        legg_i_ko(&["125".to_string()], "2027-01-10", "Web kirke");
        assert_eq!(ko_liste().len(), 2);
        assert_eq!(ko_status(), 3);
        let gjen = ko_liste();
        ko_lagre(&gjen[1..]);
        assert_eq!(ko_liste().len(), 1);
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn safe_storage_dekryptering_electron_vektor() {
        // vektor generert med Electron-skjemaet (node crypto):
        // PBKDF2-SHA1('big secret','saltysalt',1003,16) + AES-128-CBC(iv=0x20*16)
        let vektor = "djEwvLmryGsFxmPfR9tlaOKxVNmFctKUMd/Oi7rUeNnI34E=";
        assert_eq!(dekrypter_safe_storage(vektor).unwrap(), "test-passord-123");
    }

    #[test]
    fn innlogget_side_heuristikk() {
        assert!(er_innlogget_side("<html><body>Medialib</body></html>"));
        assert!(!er_innlogget_side("redirect til dspLogin-skjema"));
        assert!(!er_innlogget_side("Glemt passord? klikk her"));
    }
}
