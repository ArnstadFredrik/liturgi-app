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
		// ---- Fase 1: fil-fundament (kommandoner i lib.rs) ----
		saveFile: (payload) => ja('skriv_fil', { sti: payload.sti ?? payload.path ?? '', innhold: payload.innhold ?? payload.json ?? '' }),
		readService: (p) => ja('les_fil', { sti: p }),
		writeService: (p, json) => ja('skriv_fil', { sti: p, innhold: json }),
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
		'openFile', 'onOpenFile', 'saveServiceAs', 'deleteService', 'listRecent', 'touchRecent', 'removeRecent', 'stiFraFil',
		'dbGet', 'dbSet', 'bibSync', 'bibCounts', 'bibUserList', 'bibUserAdd', 'bibUserUpdate', 'bibUserDelete', 'bibSearch',
		'visNatMeny', 'setDirty', 'onSaveThenClose', 'forceClose', 'appInfo', 'setNativeTheme', 'onMenyHandling', 'sendMenyTilstand',
		'notatAapne', 'notatSend', 'notatTil', 'onNotatInnhold', 'onNotatOppdater', 'notatKlar',
		'salmeLagreLogin', 'salmeStatus', 'salmeLoggUt', 'salmeHent', 'salmeTestLogin', 'salmeHentFlere', 'salmeFlushKo', 'salmeKoStatus', 'onSalmeKoFlushet',
		'vedleggLeggDialog', 'vedleggLeggKopi', 'vedleggFlyttTmp', 'vedleggFfmpegFinnes', 'vedleggFfmpegKonverter', 'vedleggPoster',
		'vedleggKopiTilTmp', 'vedleggManglende', 'filFlytt', 'onVedleggKopiStatus', 'vedleggLes', 'vedleggApne', 'vedleggSlett',
		'listTemplates', 'konverterMal', 'konverterMalSti', 'readTemplate', 'writeTemplate', 'deleteTemplateFile',
		'forbVelgMappe', 'forbMappe', 'forbLesFil', 'forbLagreFil', 'forbLagProsjekt', 'forbMigrer',
		'lagrePdf', 'devTilstand', 'devUtkast', 'diffAgenter', 'diffLes', 'devLesUtkast', 'slettUtkast', 'lagreUtkast', 'lagreDataJs', 'slettSeed'
	];
	for (const navn of ute) window.liturgi[navn] = () => window.liturgi._ikkePaa(navn);
}
