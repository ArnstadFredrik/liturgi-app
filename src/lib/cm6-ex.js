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
