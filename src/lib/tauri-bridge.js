/** Tauri-broen: fyller `window.liturgi` mot Rust-kommandoer i
 *  `src-tauri/src/` når appen kjører i Tauri (WKWebView/WebView2/
 *  WebKitGTK). I Electron setter preload.cjs samme API; i ren web (Pages,
 *  sim) finnes verken — da er dette en no-op.
 *
 *  FASE 1-FLIPPEN: broen eksponerer IKKE `isElectron`-gatingen ennå
 *  (`fileio.svelte.js` leser `!!window.liturgi?.isElectron`). Før den er
 *  på plass med fil-API-ene + dbGet/dbSet + dialogene + tpl:*, kjører
 *  Tauri-shell-en som web-utgaven (localStorage) — trygg scaffold-tilstand.
 *  Se docs/tauri-api-matrise.md.
 *
 *  Stub-kontrakt (lært 31.12, blankt-vindu-feilen): et synkront kast i en
 *  stub dreper moduler som kaller API-et under oppstart (initTheme ->
 *  setNativeTheme ga uhandtert avvisning og stille død rendering). Derfor:
 *   - "stille" API-er (fire-og-glem: tema/tilstand/meny/notat) = { ok:true }
 *   - lytter-API-er (on*) registrerer callback-en, men fyres aldri ennå
 *   - data-stubbene (salme/vedlegg/maler/dev/forb/bib) returnerer asynkront
 *     { ok:false, error } — renderer-guards (r?.ok) fanger det
 */
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

export function installerTauriBridge() {
	if (typeof window === 'undefined' || !window.__TAURI_INTERNALS__) return;
	if (window.liturgi) return;

	// CSS-gating: samme topp-plasseringsregler som Electron (html.electron)
	if (typeof document !== 'undefined') document.documentElement.classList.add('tauri');

	const ja = (cmd, args = {}) => invoke(cmd, args);
	const stille = () => ({ ok: true });
	const ukjent = (navn) => async () => ({
		ok: false,
		error: `Tauri-broen: ${navn} er ikke implementert ennå (se docs/tauri-api-matrise.md)`
	});
	const lytter = () => () => {}; // registreres, fyres aldri før fase 3+

	window.liturgi = {
		// ---- Fase 1+2: fil-fundament + db/nylig (samme {ok,...}-former
		//      som Electron-IPC-handlerne) ----
		saveFile: (payload) => ja('lagre_fil', { payload }),
		openFile: () => ja('aapne_fil'),
		readService: (p) => ja('svc_les', { sti: p }),
		writeService: (p, json) => ja('svc_skriv', { sti: p, json }),
		saveServiceAs: (defaultName, json) => ja('svc_lagre_som', { defaultName, json }),
		deleteService: (p) => ja('svc_slett', { sti: p }),
		dbGet: (key) => ja('db_hent', { nokkel: key }),
		dbSet: (key, value) => ja('db_sett', { nokkel: key, verdi: value }),
		listRecent: () => ja('nylig_liste'),
		touchRecent: (p, name, date, kirkeaar) => ja('nylig_beror', { sti: p, navn: name, dato: date, kirkeaar }),
		removeRecent: (p) => ja('nylig_fjern', { sti: p }),
		lagrePdf: (base64, filnavn, sti) => ja('lagre_pdf', { base64Data: base64, filnavn, sti }),
		apneMappe: (p) => ja('vis_i_finder', { sti: p }),

		// ---- salmedatabasen (salme:* — liturgi-salme, cookie-sesjon i Rust) ----
		salmeLagreLogin: (user, pass) => ja('salme_lagre_login', { user, pass }),
		salmeStatus: () => ja('salme_status'),
		salmeLoggUt: () => ja('salme_logg_ut'),
		salmeHent: (payload) => ja('salme_hent', { payload }),
		salmeTestLogin: () => ja('salme_test_login'),
		salmeHentFlere: (payload) => ja('salme_hent_flere', { payload }),
		salmeFlushKo: () => ja('salme_ko_flush'),
		salmeKoStatus: () => ja('salme_ko_status'),

		// ---- mal-konvertering (node + konverter.cjs via Rust-siden) ----
		konverterMal: () => ja('mal_konverter'),
		konverterMalSti: (sti) => ja('mal_konverter_fri', { sti }),

		// ---- bibel-proxyen (kirkeårets tekster): Rust henter direkte fra
		//      bibel.no uten Origin-header (som Node-fetch i Electron) ----
		bibelProxy: (sti) => ja('bibel_hent', { sti }),

		// ---- prekenforberedelse (forb:*) + dev-tilstand ----
		forbVelgMappe: () => ja('forb_velg_mappe'),
		forbMappe: (p) => ja('forb_mappe', { sti: p }),
		forbLesFil: (p) => ja('forb_les_fil', { sti: p }),
		forbLagreFil: (p, tekst) => ja('forb_lagre_fil', { sti: p, tekst }),
		forbLagProsjekt: ukjent('forbLagProsjekt'),
		forbMigrer: ukjent('forbMigrer'),
		devTilstand: () => ja('dev_tilstand'),

		// ---- maler (tpl:* — seeding/integritetssjekk skjer i renderer) ----
		listTemplates: () => ja('tpl_list'),

		// ---- bibliotek (bib:* — liturgi-db, cargo-testet) ----
		bibSync: (source, entries) => ja('bib_sync', { kilde: source, entries }),
		bibCounts: () => ja('bib_counts'),
		bibUserList: () => ja('bib_user_list'),
		bibUserAdd: (r) => ja('bib_user_add', { r }),
		bibUserUpdate: (id, r) => ja('bib_user_update', { id, r }),
		bibUserDelete: (id) => ja('bib_user_delete', { id }),
		bibSearch: (q) => ja('bib_search', { q }),
		readTemplate: (p) => ja('tpl_les', { sti: p }),
		writeTemplate: (p, json) => ja('tpl_skriv', { sti: p, json }),
		deleteTemplateFile: (p) => ja('tpl_slett', { sti: p }),

		// ---- versjonsinfo (samme form som app:info-handleren, uten ok-wrap) ----
		appInfo: () => ja('app_info'),

		// ---- FLIPPEN (31.12): filsystemet er implementert (svc/db/rec/tpl)
		//      — renderer-en kjører nå som Electron-versjonen
		isElectron: true,
		platform: 'darwin',

		// ---- fase 3: menylinje + quit-flow + tema ----
		setNativeTheme: (t) => ja('sett_tema', { t }),
		setDirty: (v) => ja('sett_dirty', { v }),
		sendMenyTilstand: (st) => ja('meny_tilstand', { st }),
		forceClose: () => ja('force_close'),
		visNatMeny: (punkter) => ja('vis_nat_meny', { punkter }),
		notatAapne: (payload) => ja('notat_aapne', { payload }),
		notatKlar: () => ja('notat_klar'),
		notatSend: (tekst) => ja('notat_send', { tekst }),
		notatTil: (payload) => ja('notat_til', { payload }),

		// ---- lyttere: Tauri-events (meny:handling / app:save-then-close);
		//      notat-/salme-/vedlegg-events kommer i fase 4 ----
		onOpenFile: (cb) => { listen('liturgi:open-path', (e) => cb(e.payload)); },
		onSaveThenClose: (cb) => { listen('app:save-then-close', () => cb()); },
		onMenyHandling: (cb) => { listen('meny:handling', (e) => cb(e.payload)); },
		onNotatInnhold: (cb) => { listen('notat:innhold', (e) => cb(e.payload)); },
		onNotatOppdater: (cb) => { listen('notat:oppdater', (e) => cb(e.payload)); },
		onSalmeKoFlushet: (cb) => { listen('salme:ko-flushet', (e) => cb(e.payload)); },
		onVedleggKopiStatus: lytter,

		// ---- drag-and-drop-stier (webUtils) — deaktivert til videre ----
		stiFraFil: () => null
	};

	// Uteatte data-API-er -> { ok:false, error } (renderer-guards fanger)
	const ute = [
		'vedleggLeggDialog', 'vedleggLeggKopi', 'vedleggFlyttTmp', 'vedleggFfmpegFinnes', 'vedleggFfmpegKonverter',
		'vedleggPoster', 'vedleggKopiTilTmp', 'vedleggManglende', 'filFlytt', 'vedleggLes', 'vedleggApne',
		'vedleggSofficePdf', 'vedleggSlett',
		'forbLagProsjekt', 'forbMigrer',
		'devUtkast', 'diffAgenter', 'diffLes', 'devLesUtkast', 'slettUtkast', 'lagreUtkast',
		'lagreDataJs', 'slettSeed'
	];
	for (const navn of ute) window.liturgi[navn] = ukjent(navn);
}
