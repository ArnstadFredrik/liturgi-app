/**
 * cm6-ex.js — delt Ex-kommandobro for alle CM6-editorer i appen.
 * Replit-vim registrerer Ex-kommandoer GLOBALT (siste registrering vinner),
 * så krokene samles her i én WeakMap view -> { lagre, avslutt }.
 *
 *   :w      -> lagre()
 *   :wq/:x  -> lagre() + avslutt()
 *   :q      -> avslutt()
 *
 * vimModus(view) leser gjeldende modus for kompakte badges: 'N' | 'I' | 'V'.
 */
import { Vim, getCM } from '@replit/codemirror-vim';

const kroker = new WeakMap();
let etabliert = false;

function lokal(cm) {
	let v = cm;
	for (let d = 0; v && d < 3; d++) {
		if (kroker.has(v)) return kroker.get(v);
		v = v.cm6 || v.view || v.parent;
	}
	return null;
}

function etablier() {
	if (etabliert) return;
	etabliert = true;
	// NB: alias (2. arg til defineEx) fungerer ikke — registrer nøyaktig
	// de navnene som tastes.
	Vim.defineEx('w', undefined, (cm) => { const k = lokal(cm); k && k.lagre(); });
	Vim.defineEx('wq', undefined, (cm) => { const k = lokal(cm); if (k) { k.lagre(); k.avslutt(); } });
	Vim.defineEx('x', undefined, (cm) => { const k = lokal(cm); if (k) { k.lagre(); k.avslutt(); } });
	Vim.defineEx('q', undefined, (cm) => { const k = lokal(cm); k && k.avslutt(); });
}

/** Kall i onMount etter view er laget. */
export function registrerEx(view, { lagre = () => {}, avslutt = () => {} } = {}) {
	kroker.set(view, { lagre, avslutt });
	etablier();
}

/** Tolker og kjører en Ex-kommando direkte (egen kommandolinje i
 *  VimLinje — replit sitt åpne dialogpanel er ikke lenger i bruk).
 *  Returnerer 'ok' eller 'ukjent'. */
export function kjorEx(view, kommando) {
	let cmd = String(kommando || '').trim();
	if (!cmd) return 'ukjent';
	if (cmd.startsWith(':')) cmd = cmd.slice(1).trim();
	const navn = cmd.split(/\s/)[0];
	const k = kroker.get(view);
	if (!k || !KJENT.includes(navn)) return 'ukjent';
	if (navn === 'w' || navn === 'write') k.lagre();
	else if (navn === 'wq' || navn === 'x') { k.lagre(); k.avslutt(); }
	else k.avslutt();
	return 'ok';
}

const KJENT = ['w', 'write', 'wq', 'x', 'q', 'quit'];

/** Gjeldende vim-tilstand: modus-kortkoden (N/I/V) og siste melding
 *  ('4 lines yanked' m.m.) fra replit-vim sin status. Meldingen tømmes
 *  av vim selv ved modus-endring. */
export function vimTilstand(view) {
	try {
		const cm = getCM(view);
		const v = cm && cm.state && cm.state.vim;
		if (!v) return { modus: '', melding: '' };
		let modus;
		if (v.insertMode) modus = 'I';
		else if (v.mode && String(v.mode).startsWith('visual')) modus = 'V';
		else modus = 'N';
		return { modus, melding: (v.status || '') };
	} catch { return { modus: '', melding: '' }; }
}

/** Gjeldende vim-modus som kortkoden for badge: N / I / V ('' ukjent). */
export function vimModus(view) {
	try {
		const cm = getCM(view);
		const v = cm && cm.state && cm.state.vim;
		if (!v) return '';
		if (v.insertMode) return 'I';
		if (v.mode && String(v.mode).startsWith('visual')) return 'V';
		return 'N';
	} catch { return ''; }
}
