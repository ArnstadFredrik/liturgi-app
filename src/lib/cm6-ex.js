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
import { Vim, getCM, CodeMirror } from '@replit/codemirror-vim';
import { EditorSelection } from '@codemirror/state';

const kroker = new WeakMap();
let etabliert = false;
let fangEtablert = false;

function lokal(cm) {
	let v = cm;
	for (let d = 0; v && d < 3; d++) {
		if (kroker.has(v)) return kroker.get(v);
		v = v.cm6 || v.view || v.parent;
	}
	return null;
}

/** Vim h/l med atombevissthet: step via view.moveByChar (hoppe over
 *  atomicRanges — de skjulte {{r}}…{{/r}}-merkene), klippet til linjen
 *  (vim h/l forlater aldri linjen) og med repeat-støtte (3l). Testbar:
 *  view trenger bare { state: { doc }, moveByChar(range, forward) }. */
export function vimMoveByCharacters(view, head, motionArgs = {}) {
	if (!view) return { line: head.line, ch: head.ch };
	const doc = view.state.doc;
	const ln = Math.min(head.line + 1, doc.lines);
	const linje = doc.line(ln);
	const frem = motionArgs.forward !== false;
	const repeat = Math.max(1, motionArgs.repeat || 1);
	let cur = EditorSelection.cursor(
		linje.from + Math.min(Math.max(head.ch, 0), linje.length),
		frem ? 1 : -1
	);
	// {{…}}-merker er atomiske for h/l OGSÅ når de er SYNLIGE (hybrid-modusens
	// aktive linje, villfanget {{/ML}} o.l.): hele tokenet hoppes over i
	// bevegelsesretningen. Linje-lokalt ([^{}\n]) — h/l forlater aldri linjen.
	const tokens = [...linje.text.matchAll(/\{\{[^{}\n]*\}\}/g)].map((m) => ({
		fra: linje.from + m.index,
		til: linje.from + m.index + m[0].length,
	}));
	for (let i = 0; i < repeat; i++) {
		const ny = view.moveByChar(cur, frem);
		if (ny.head === cur.head) break; // dokumentets kant
		if (doc.lineAt(ny.head).number !== ln) break; // h/l forlater aldri linjen
		// h/l hviler aldri på/inni et skjult token: hele tokenet er usynlig og
		// hoppes over i bevegelsesretningen. Bakover må vi forbi token-starten
		// (r.fra) — CM6 tegner blokk-cursoren med det skjulte tegnet ({) der
		// (brukerrapport cm6: "{" og "*" navigerbare i vim-modus). Ligger
		// tokenet mot linjestarten finnes ingen ren hvileposisjon → h = no-op.
		let pos = ny.head;
		let mulig = true;
		for (let vokt = 0; vokt < 8; vokt++) {
			const t = tokens.find((r) => pos >= r.fra && pos < r.til);
			if (!t) break;
			if (frem) { pos = t.til; continue; } // ren — men neste token kan starte der
			if (t.fra <= linje.from) { mulig = false; break; } // token mot linjestart — ingen ren hvileposisjon
			pos = t.fra - 1; // første tegn foran tokenet (loop-fellen fanger ev. tilstøtende token)
		}
		if (!mulig) break; // ingen ren hvileposisjon dette steget — ingen bevegelse
		cur = EditorSelection.cursor(pos, frem ? 1 : -1);
	}
	const slutt = doc.lineAt(cur.head);
	return { line: slutt.number - 1, ch: cur.head - slutt.from };
}

function etablier() {
	if (etabliert) return;
	etabliert = true;
	// VIM h/l må respektere atomiske områder: replit sin moveByCharacters
	// regner bare linje/ch og navigerer IGJENNOM de skjulte {{r}}…{{/r}}-
	// merkene (brukerrapport cm6: venstre/høyre går gjennom rollemerkene).
	// EditorView.moveByChar hopper over atomicRanges (LitCm registrerer de
	// skjulte merkene der) — bruk den, med vim-ens atferd: aldri ut av linjen.
	Vim.defineMotion('moveByCharacters', (cm, head, motionArgs) => {
		return vimMoveByCharacters(cm && cm.cm6, head, motionArgs);
	});
	// NB: alias (2. arg til defineEx) fungerer ikke — registrer nøyaktig
	// de navnene som tastes.
	Vim.defineEx('w', undefined, (cm) => { const k = lokal(cm); k && k.lagre(); });
	Vim.defineEx('wq', undefined, (cm) => { const k = lokal(cm); if (k) { k.lagre(); k.avslutt(); } });
	Vim.defineEx('x', undefined, (cm) => { const k = lokal(cm); if (k) { k.lagre(); k.avslutt(); } });
	Vim.defineEx('q', undefined, (cm) => { const k = lokal(cm); k && k.avslutt(); });
	// KRAV 13.12: formateringsalternativene som Ex-kommandoer — samme
	// handlinger som verktøylinjen (k.verktoy(cmd) kommer fra Cm6Tekst).
	for (const navn of ['rolle', 'fet', 'kursiv', 'hevet', 'overskrift', 'liste', 'refreng', 'bibelref', 'fotnote', 'notat', 'copyright', 'rydd']) {
		Vim.defineEx(navn, undefined, (cm) => { const k = lokal(cm); if (k && k.verktoy) k.verktoy(navn); });
	}
	// KRAV 13.12: :instruks / :instr = @NOTAT-linjen (renderes som «Instruks»)
	for (const navn of ['instruks', 'instr']) {
		Vim.defineEx(navn, undefined, (cm) => { const k = lokal(cm); if (k && k.verktoy) k.verktoy('notat'); });
	}
}

/** Undertrykker replit vims standardmeldingspanel: openNotification
 *  fås om til å melde teksten via window.__cmVimMelding, som VimLinje
 *  viser i vim-linjen (panel-DOM kommer aldri synlig frem). */
/** Undertrykker replit vims paneler: openNotification og openDialog
 *  omsettes til meldinger via window.__cmVimMelding (kortlevde) og
 *  window.__cmVimOpptak (vedvarende 'recording @e' til opptaket stopper),
 *  som VimLinje viser i vim-linjen. KRAV 20.12: recording-meldingen skal
 *  KUN i appens vim-bar — ikke i cm6-panelet inne i redigeringsboksen
 *  (replit sin enterMacroRecordMode bruker openDialog, ikke notification). */
export function fangMeldinger(view) {
	if (fangEtablert) return;
	try {
		if (!CodeMirror || !CodeMirror.prototype || !CodeMirror.prototype.openNotification) return;
		const fangTekst = (template) => {
			try {
				let el = null;
				if (template) {
					if (template.classList && template.classList.contains('cm-vim-message')) el = template;
					else if (template.querySelector) el = template.querySelector('.cm-vim-message');
				}
				return el ? el.textContent : '';
			} catch { return ''; }
		};
		CodeMirror.prototype.openNotification = function (template) {
			try {
				const tekst = fangTekst(template);
				if (tekst) window.__cmVimMelding = { tekst, tid: Date.now() };
			} catch {}
			return () => {};
		};
		// KRAV 20.12: dialogpanelet (recording @e m.m.) undertrykkes helt —
		// teksten fanges til vim-linjen; 'recording …' står vedvarende til
		// vims lukker kalles (da slettes opptaksflagget).
		CodeMirror.prototype.openDialog = function (template, callback, opts) {
			try {
				const tekst = fangTekst(template);
				if (tekst) {
					window.__cmVimMelding = { tekst, tid: Date.now() };
					if (/^recording/.test(tekst)) window.__cmVimOpptak = { tekst, tid: Date.now() };
				}
			} catch {}
			return () => { try { delete window.__cmVimOpptak; } catch {} };
		};
		fangEtablert = true;
		console.log('[fangmin] Notification/dialog-override aktiv');
	} catch {}
}

/** Kall i onMount etter view er laget. */
export function registrerEx(view, { lagre = () => {}, avslutt = () => {}, verktoy = null } = {}) {
	kroker.set(view, { lagre, avslutt, verktoy });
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
	else if (navn === 'q' || navn === 'quit') k.avslutt();
	else if (k.verktoy) k.verktoy(navn === 'instruks' || navn === 'instr' ? 'notat' : navn);
	else k.avslutt();
	return 'ok';
}

const KJENT = ['w', 'write', 'wq', 'x', 'q', 'quit', 'rolle', 'fet', 'kursiv', 'hevet', 'overskrift', 'liste', 'refreng', 'bibelref', 'fotnote', 'notat', 'copyright', 'rydd', 'instruks', 'instr'];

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
