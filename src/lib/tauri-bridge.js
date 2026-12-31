/** Tauri-broen (fase 1): fyller `window.liturgi` mot Rust-kommandoer i
 *  `src-tauri/src/lib.rs` når appen kjører i Tauri (WKWebView/WebView2/
 *  WebKitGTK). I Electron setter preload.cjs samme API; i ren web (Pages,
 *  sim) finnes verken — da er dette en no-op.
 *
 *  FASE 1-FLIPPEN: broen eksponerer IKKE `isElectron`-funksjonen ennå
 *  (`fileio.svelte.js` leser `!!window.liturgi?.isElectron` som gating for
 *  filsystemet). Før den er på plass med fil-API-ene + dbGet/dbSet +
 *  dialogene, kjører Tauri-shell-en som web-utgaven (localStorage) — det er
 *  den trygge scaffold-tilstanden. Se docs/tauri-api-matrise.md.
 */
import { invoke } from '@tauri-apps/api/core';

export function installerTauriBridge() {
	if (typeof window === 'undefined' || !window.__TAURI_INTERNALS__) return;
	if (window.liturgi) return;

	const ja = (cmd, args = {}) => invoke(cmd, args);

	window.liturgi = {
		// ---- Fase 1+2: fil-fundament + db/nylig (kommandoer i lib.rs,
		//      samme {ok,...}-former som Electron-IPC-handlerne) ----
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

		// ---- Fase 2+: stubb — kall gir forståelig feil i stedet for stille ----
		// Alle som ikke er implementert enda kaller _ikkePaa: UI-et som bruker
		// dem bør heller ikke åpne i Tauri-shell-en ennå.
		_ikkePaa: (navn) => {
			throw new Error(`Tauri-broen: ${navn} er ikke implementert ennå (se docs/tauri-api-matrise.md)`);
		}
	};
	// Uteatte 78 funksjoner eksponeres som stub som kaster _ikkePaa
	const ute = [
		'onOpenFile', 'stiFraFil',
		'bibSync', 'bibCounts', 'bibUserList', 'bibUserAdd', 'bibUserUpdate', 'bibUserDelete', 'bibSearch',
		'visNatMeny', 'setDirty', 'onSaveThenClose', 'forceClose', 'appInfo', 'setNativeTheme', 'onMenyHandling', 'sendMenyTilstand',
		'notatAapne', 'notatSend', 'notatTil', 'onNotatInnhold', 'onNotatOppdater', 'notatKlar',
		'salmeLagreLogin', 'salmeStatus', 'salmeLoggUt', 'salmeHent', 'salmeTestLogin', 'salmeHentFlere', 'salmeFlushKo', 'salmeKoStatus', 'onSalmeKoFlushet',
		'vedleggLeggDialog', 'vedleggLeggKopi', 'vedleggFlyttTmp', 'vedleggFfmpegFinnes', 'vedleggFfmpegKonverter', 'vedleggPoster',
		'vedleggKopiTilTmp', 'vedleggManglende', 'filFlytt', 'onVedleggKopiStatus', 'vedleggLes', 'vedleggApne', 'vedleggSlett',
		'listTemplates', 'konverterMal', 'konverterMalSti', 'readTemplate', 'writeTemplate', 'deleteTemplateFile',
		'forbVelgMappe', 'forbMappe', 'forbLesFil', 'forbLagreFil', 'forbLagProsjekt', 'forbMigrer',
		'devTilstand', 'devUtkast', 'diffAgenter', 'diffLes', 'devLesUtkast', 'slettUtkast', 'lagreUtkast', 'lagreDataJs', 'slettSeed'
	];
	for (const navn of ute) window.liturgi[navn] = () => window.liturgi._ikkePaa(navn);
}
