/**
 * lit-widgets.js — felles liturgi-merkeanalyse for CM6-dekorasjoner
 * (migreringsplan fase 1). Ren funksjonsmodul: ingen CM6-import,
 * kan enhetstestes i node og gjenbrukes av Cm6Kilde/LitCm.
 *
 * Kontrakt: litMerker(tekst) -> [{from, to, klasse}] med stigende offsets
 * over hele dokumentet. Klassene matcher CSS-temaet i editor-komponentene:
 *   lit-notat   (@NOTAT/@n -linjer, rød kursiv)
 *   lit-rolle   (rollemerker "L |", "ML |", ... rød fet)
 *   lit-bibel   (BIBELREF | verdi, blå)
 *   lit-fotnote (FOTNOTE | linje, dempet)
 *   lit-overskrift (# / ## -linjer, større skrift)
 *   lit-liste   ("- punkt"-linjer)
 *   lit-fet / lit-kursiv / lit-sup (inline)
 *   lit-refreng (linjer i {{refreng}}...{{/refreng}}, kursiv blokk)
 */

const ROLLER = ['L', 'ML', 'L/ML', 'ML/L', 'L/M', 'ML', 'Klokker', 'M', 'A', 'Alle', 'Prest', 'P'];
// KRAV 14.12: liste kan redigeres — her (og bare her). Dedupliser og bygg
// regex (lengste alternativ f\u00f8rst, '/{...}'-tegn escaper).
export const ROLLER_UNIKE = [...new Set(ROLLER)];
const ROLLE_ALT = [...ROLLER_UNIKE]
	.sort((a, b) => b.length - a.length)
	.map((r) => r.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'))
	.join('|');
const ROLLE = new RegExp('^((?:' + ROLLE_ALT + ')(\\s*\\|))');
/** Samme regex eksportert (verkt\u00f8ylinje-tilstand i Cm6Tekst). */
export const ROLLE_RE = ROLLE;
const BIBEL = /BIBELREF \| (\S.*)/;
const FOTNOTE = /FOTNOTE \| (\S.*)/;

/** Linjevise merker: hele linjer eller segl i linjen. */
export function litMerker(tekst) {
	const ut = [];
	if (!tekst) return ut;
	const linjer = tekst.split('\n');
	let off = 0;
	let refreng = false;
	for (const linje of linjer) {
		const slutt = off + linje.length;
		// refreng-blokk: linjer mellom {{refreng}} og {{/refreng}}
		if (/^\s*\{\{\s*refreng\s*\}\}\s*$/.test(linje)) { refreng = true; off = slutt + 1; continue; }
		if (/^\s*\{\{\s*\/refreng\s*\}\}\s*$/.test(linje)) { refreng = false; off = slutt + 1; continue; }
		if (refreng && linje.trim()) ut.push({ from: off, to: slutt, klasse: 'lit-refreng' });
		let m = linje.match(/^@(NOTAT|n)\b/);
		if (m) { ut.push({ from: off, to: slutt, klasse: 'lit-notat' }); off = slutt + 1; continue; }
		if (/^@(?:COPYRIGHT|copyright|c)\b/.test(linje)) { ut.push({ from: off, to: slutt, klasse: 'lit-copyright' }); off = slutt + 1; continue; }
		m = linje.match(ROLLE);
		if (m) ut.push({ from: off, to: off + m[1].length, klasse: 'lit-rolle' });
		m = linje.match(BIBEL);
		if (m) {
			const fra = off + m.index + 'BIBELREF | '.length;
			ut.push({ from: fra, to: fra + m[1].length, klasse: 'lit-bibel' });
		}
		m = linje.match(FOTNOTE);
		if (m) {
			const fra = off + m.index + 'FOTNOTE | '.length;
			ut.push({ from: fra, to: fra + m[1].length, klasse: 'lit-fotnote' });
		}
		if (linje.startsWith('## ')) ut.push({ from: off, to: slutt, klasse: 'lit-overskrift md-h2' });
		else if (linje.startsWith('#')) ut.push({ from: off, to: slutt, klasse: 'lit-overskrift' });
		else if (/^\s*[-*+]\s/.test(linje) || /^\s*\d+[.)]\s/.test(linje)) ut.push({ from: off, to: slutt, klasse: 'lit-liste' });
		off = slutt + 1;
	}
	return ut;
}

/** {{r}}…{{/r}}-innpakninger (rolle i rødt, f.eks. '{{r}}L |{{/r}}'):
 *  wrappers klassifiseres lit-skjul (skjules i WYSIWYG/hybrid), det
 *  indre innholdet får lit-rolle (rød fet). Gut visning: indre rødt. */
export function litRolleSpans(linje, off = 0) {
	const ut = [];
	for (const m of linje.matchAll(/\{\{\s*r\s*\}\}([^\n]*?)\{\{\s*\/r\s*\}\}/g)) {
		const a = off + m.index, b = a + m[0].length, s2 = a + m[0].indexOf(m[1]), e2 = s2 + m[1].length;
		const konstr = { fra: a, til: b }; // R1: hele wrapperen {{r}}…{{/r}} er reveal-enheten
		ut.push({ from: a, to: a + m[0].indexOf(m[1]), klasse: 'lit-skjul', konstr });
		ut.push({ from: e2, to: b, klasse: 'lit-skjul', konstr });
		ut.push({ from: s2, to: e2, klasse: 'lit-rolle' });
	}
	return ut;
}

/** Inline-merker (fet/kursiv/hevet versnummer). Fet og kursiv kan spenne
 *  over flere linjer (22.12) — kall gjerne på hele teksten; litDekorasjoner
 *  håndterer kombinasjonen med linje-nivå-merkene. */
export function litInline(tekst, off = 0) {
	const ut = [];
	for (const m of tekst.matchAll(/\*\*([^*]+?)\*\*/g)) {
		ut.push({ from: off + m.index, to: off + m.index + m[0].length, klasse: 'lit-fet' });
	}
	for (const m of tekst.matchAll(/(?<!\*)\*([^*]+?)\*(?!\*)/g)) {
		const fra = off + m.index, til = fra + m[0].length;
		const iFet = ut.some((u) => fra >= u.from && til <= u.to);
		if (!iFet) ut.push({ from: fra, to: til, klasse: 'lit-kursiv' });
	}
	for (const m of tekst.matchAll(/\^\{([^}]+)\}/g)) {
		ut.push({ from: off + m.index, to: off + m.index + m[0].length, klasse: 'lit-sup' });
	}
	return ut;
}

/** Samlet dekorasjonsanalyse: linjemerker on line 1+/inline i vanlige
 *  linjer (ikk på @NOTAT/overskriftslinjer der de er redunant-*). */
export function litDekorasjoner(tekst) {
	if (!tekst) return [];
	const ut = [...litMerker(tekst)];
	const uskip = new Set(['lit-notat', 'lit-overskrift', 'lit-liste', 'lit-refreng']);
	// 22.12: inline-merker på hele teksten ÉN gang (fet/kursiv kan spenne over
	// linjer) — det gamle per-linje-kallet ble O(n²) og frøs appen på store
	// ledd (460 ms per kall på et 200-linjers ledd)
	const alle = litInline(tekst, 0);
	const linjer = tekst.split('\n');
	let off = 0;
	for (const linje of linjer) {
		const slutt = off + linje.length;
		const merket = ut.some((u) => u.from >= off && u.to <= slutt && uskip.has(u.klasse));
		if (!merket) {
			for (const i of alle) {
				// bare merker som ligger innenfor denne linjen (linje-nivå-atferden)
				if (i.from >= off && i.to <= slutt && !ut.some((u) => u.from === i.from && u.to === i.to && u.klasse === i.klasse)) ut.push(i);
			}
			ut.push(...litRolleSpans(linje, off));
		}
		off = slutt + 1;
	}
	// multiline-merker (spenner over linjer) legges til til slutt — de gjelder
	// ikke én linje og kolliderer ikke med uskip-linjenes unntak
	for (const i of alle) {
		if (tekst.slice(i.from, i.to).includes('\n') && !ut.some((u) => u.from === i.from && u.to === i.to && u.klasse === i.klasse)) ut.push(i);
	}

	ut.sort((x, y) => x.from - y.from || y.to - x.to);
	return ut;
}

/** Hybrid (live preview): dekorasjonslisten for CM6-render der md-syntaks
 *  er skjult på alle linjer UNNTATT aktivLinje (0-basert; -1 = vis alle rå).
 *  Linjemerker (rolle/notat/bibel/fotnote/overskrift/liste) og inline-styling
 *  beholdes; for aktiv linje brukes hele rå-områdene som i vanlig visning.
 *  Verdier: {from, to, klasse} for markering og {from, to, skjul:true} for
 *  teksten som skal skjules (Decoration.replace). */
/** utenChips (22.12, hybrid): ingen chips — bare ren, stilsatt tekst.
 *  Tokenene/prefiksene skjules som før, men chip-badgene (notat/bibelref/
 *  fotnote/liste/refreng) utelates; innholdet beholder sin mark-styling
 *  (lit-rolle sin nedtonede farge m.m.). */
export function litHybridMerker(tekst, aktivLinje = -1, wysiwyg = false, reveal = null, utenChips = false, feltVerdier = null) {
	// feltVerdier (26.12): { navn: verdi } fra dokumentet — chipen/pillen viser
	// INNHOLDET i feltet (f.eks. 'Nils Nilsen'), ikke variabelnavnet; ufylte
	// felt viser navnet og får 'lit-felt-tom' (demmet, stiplet kant).
	const ut = [];
	if (!tekst) return ut;
	// R1 (reveal-on-cursor, jf. docs/cm6-riktekst-plan.md): en lit-skjul-dekor
	// utelates hvis KONSTRUKSJONEN den hører til (hele wrapper-paret, hele
	// md-paret, eller — for linjeprefikser — linjen) berører en reveal-sone
	// (seleksjonen ± 1 tegn). Konstruksjonen vises da rå + dimmet
	// (cm-md-revealed) i stedet for å skjules — silkdowns «parent range»-
	// regel: bare det enkelte tokenet synlig gir kontekstløs markup.
	const soner = reveal || [];
	// strict overlap: kanten (pos == r.to) regnes ikke som 'innenfor' — ellers
	// avsløres et multiline-par av markøren rett ETTER det
	const berorer = (fra, til) => soner.some((r) => fra < r.to && til > r.from);
	const vist = new Set();
	const visRa = (fra, til) => {
		const n = fra + '>' + til;
		if (!vist.has(n)) { vist.add(n); ut.push({ from: fra, to: til, klasse: 'cm-md-revealed' }); }
	};
	// skjul(fra, til) = tokenet; kFra/kTil = konstruksjonen som avgjør reveal.
	// KRAV 13.12: dimmen dekker BARE merkene/tokenene — selve teksten inne i
	// konstruksjonen skal aldri tones ned, bare formateres riktig (lit-rolle
	// m.m. beholder sin stil; revealed-tokenene får cm-md-revealed).
	const skjul = (fra, til, kFra = fra, kTil = til) => {
		if (berorer(kFra, kTil)) visRa(fra, til);
		else ut.push({ from: fra, to: til, klasse: 'lit-skjul' });
	};
	ut.push(...litMerker(tekst));
	const linjer = tekst.split('\n');
	// 22.12: refreng-blokkers konstr-rekker — hele blokken ({{refreng}}-linjens
	// start til {{/refreng}}-linjens slutt) er reveal-enheten, slik at markøren
	// hvor som helst INNENFOR multiline-blokken viser begge tokens rå
	const refKonstr = new Map();
	{
		let åpen = -1, start = 0;
		let o2 = 0;
		for (let li2 = 0; li2 < linjer.length; li2++) {
			const l2 = linjer[li2], s2 = o2 + l2.length;
			if (/^\s*\{\{\s*refreng\s*\}\}\s*$/.test(l2)) { åpen = li2; start = o2; }
			else if (åpen >= 0 && /^\s*\{\{\s*\/refreng\s*\}\}\s*$/.test(l2)) {
				refKonstr.set(åpen, { fra: start, til: s2 });
				refKonstr.set(li2, { fra: start, til: s2 });
				åpen = -1;
			}
			o2 = s2 + 1;
		}
	}
	// 22.12: fet/kursiv kan spenne over flere linjer — skjul rails med
	// konstr = hele paret (markør hvor som helst i paret viser begge
	// railsene rå), stil innholdet. Hel-tekst-pass, ikke per linje.
	// (legacy aktivLinje-modus, !wysiwyg: aktiv linje viser rå syntaks
	// via litInline — global-pass hopper da over de linjene)
	if (wysiwyg || aktivLinje < 0) for (const m of tekst.matchAll(/\*\*([^*]+?)\*\*/g)) {
		const a = m.index, b = a + m[0].length, s2 = a + 2, e2 = b - 2;
		skjul(a, s2, a, b);
		skjul(e2, b, a, b);
		ut.push({ from: s2, to: e2, klasse: 'lit-fet' });
	}
	if (wysiwyg || aktivLinje < 0) for (const m of tekst.matchAll(/(?<!\*)\*([^*]+?)\*(?!\*)/g)) {
		const f2 = m.index, l2 = f2 + m[0].length;
		skjul(f2, f2 + 1, f2, l2);
		skjul(l2 - 1, l2, f2, l2);
		ut.push({ from: f2 + 1, to: l2 - 1, klasse: 'lit-kursiv' });
	}
	let off = 0;
	for (let li = 0; li < linjer.length; li++) {
		const linje = linjer[li];
		const slutt = off + linje.length;
		if (li === aktivLinje && !wysiwyg) {
			// aktiv linje: hele råområdet synes (som vanlig inline) — ingen chip her
			ut.push(...litInline(linje, off));
		} else {
			const ch = utenChips ? null : litChip(linje, off, slutt);
			if (ch) ut.push(ch);
			// overskrift: '#'-prefixet skjules, teksten beholder lit-overskrift
			const om = linje.match(/^\s{0,3}#{1,6}\s/);
			if (om) skjul(off, off + om[0].length, off, slutt);
				// WYSIWYG: semantiske prefikser skjules (chip erstatter) — verdien
				// beholder fargen. KRAV 21.12: tom replace UTEN chip-erstatning ga
				// caret-foran-prefiks (Home/snap) og tekst som forsvant ut av
				// listen ved Ferdig — nå erstatter '–'-chipen fra litChip
				// prefikset (samme mønster som de semantiske).
			if (wysiwyg) {
				const bm = linje.match(/^\s*BIBELREF \| /);
				if (bm) skjul(off, off + bm[0].length, off, slutt);
				const fm = linje.match(/^\s*FOTNOTE \| /);
				if (fm) skjul(off, off + fm[0].length, off, slutt);
				const nm = linje.match(/^\s*@(?:NOTAT|n)\b ?\|? ?/);
				if (nm) skjul(off, off + nm[0].length, off, slutt);
				const cm = linje.match(/^\s*@(?:COPYRIGHT|copyright|c)\b ?\|? ?/);
				if (cm) skjul(off, off + cm[0].length, off, slutt);
				const rm = linje.match(new RegExp('^\\s*(?:' + ROLLE_ALT + ')(\\s*\\|\\s?)'));
				if (rm) {
					// 22.12 (brukerrapport): bare rolle-prefiks ('Prest | ...', uten
					// {{r}}-wrapper — kommer fra liming/docx) ble HELT skjult i
					// wysiwyg mens visningen viser det rødt — rollen 'forsvant'
					// fra redigeringen. Vis det nå som lit-rolle (synlig, redigerbart),
					// lik visningen og lik {{r}}-pakkede roller.
					ut.push({ from: off + rm.index, to: off + rm.index + rm[0].length, klasse: 'lit-rolle' });
				}
				// listeprefiks ('- ') skjules — '–'-chipen fra litChip erstatter
				// (samme mønster som de semantiske prefiksene; tom replace ga
				// caret-problemet i KRAV 21.12, chip-erstatningen løser det)
				const lmx = linje.match(/^\s*[-*+]\s/);
				if (lmx) skjul(off, off + lmx[0].length, off, slutt);
			}
			// refreng-tokens {{refreng}} / {{/refreng}}: skjul token-linjen
			// INKLUDERT linjeskiftet, med 'Refreng'-chipen som erstatning —
			// chipen flyter da inline på første/siste refreng-linje (lik
			// visningen, der tokenene er skjult og linjene flyter kompakt).
			// Egen chip-linje ga 2 ekstra linjer i redigering vs visning
			// (teksten hoppet mellom aktiv og inaktiv, rapportert 22.12).
			const rm = linje.match(/^\s*\{\{\s*(\/?)\s*refreng\s*\}\}\s*$/);
			if (rm && refKonstr.has(li)) {
				// 22.12: refreng-tokenene følger hybrid-reveal-sonen som andre
				// merker — direkte lit-skjul her omgikk revealen, så tokenene
				// forsvant TOTALT i hybrid (aldri rå på markørlinjen). Konstr =
				// hele blokken: markør hvor som helst inni refrenget viser
				// begge tokens rå (multiline-reveal, Obsidian-stil).
				// UFULLSTENDIG PAR (begynt sletting av en ende): begge ender
				// er ren tekst — refKonstr har bare parrede token-linjer
				const kon = refKonstr.get(li);
				if (!rm[1]) {
					// åpning: skjul linjen + newline; chip først på neste linje
					const fra = off, til = Math.min(slutt + 1, tekst.length);
					if (berorer(kon.fra, kon.til)) visRa(fra, til);
					else ut.push({ from: fra, to: til, klasse: 'lit-skjul', ...(utenChips ? {} : { chip: 'Refreng ↓', cklasse: 'lit-refreng', tittel: 'Refreng' }) });
				} else {
					// lukking: skjul foregående newline + linjen; chip sist på forrige linje
					const fra = Math.max(0, off - 1), til = slutt;
					if (berorer(kon.fra, kon.til)) visRa(fra, til);
					else ut.push({ from: fra, to: til, klasse: 'lit-skjul', ...(utenChips ? {} : { chip: 'Refreng slutt ↑', cklasse: 'lit-refreng', tittel: 'Refreng slutt' }) });
				}
			}
			// legacy aktivLinje-modus (!wysiwyg, aktivLinje >= 0): fet/kursiv
			// per linje som f00f8r (moderne modi bruker hel-tekst-passet over)
			if (!(wysiwyg || aktivLinje < 0)) {
				for (const m of linje.matchAll(/\*\*([^*\n]+)\*\*/g)) {
					const s2 = m.index + 2, e2 = m.index + m[0].length - 2;
					const pSlutt = off + m.index + m[0].length;
					skjul(off + m.index, off + s2, off + m.index, pSlutt);
					skjul(off + e2, pSlutt, off + m.index, pSlutt);
					ut.push({ from: off + s2, to: off + e2, klasse: 'lit-fet' });
				}
				for (const m of linje.matchAll(/(?<!\*)\*([^*\n]+?)\*(?!\*)/g)) {
					const f2 = m.index, l2 = f2 + m[0].length;
					skjul(off + f2, off + f2 + 1, off + f2, off + l2);
					skjul(off + l2 - 1, off + l2, off + f2, off + l2);
					ut.push({ from: off + f2 + 1, to: off + l2 - 1, klasse: 'lit-kursiv' });
				}
			}
			// dynamiske felt {{felt:navn}} (26.12): wysiwyg = lit-skjul + chip med
			// feltnavnet (chip-erstatning — aldri bar skjul, KRAV 21.12); hybrid =
			// synlig lit-felt-pill (Obsidian-stil: tokens skjules, innholdet stilt);
			// på markør-linjen (reveal) rå som andre merker. Legacy aktivLinje-modus:
			// aktiv linje håndteres av litInline-grenen ovenfor (rå syntaks).
			for (const m of linje.matchAll(new RegExp(FELT_RE.source, FELT_RE.flags))) {
				const a = off + m.index, b = a + m[0].length;
				if (berorer(a, b)) { visRa(a, b); continue; }
				const navn = m[1].trim();
				const verdi = String(feltVerdier?.[navn.toLowerCase()] ?? '').trim();
				const chip = verdi || navn; // vis innholdet — tomme felt viser navnet
				const cklasse = 'lit-felt' + (verdi ? '' : ' lit-felt-tom');
				// chip-erstatning i BEGGE modi (hybrid også — chipen ER innholdet,
				// ikke et badge; uten den ville tokenet forsvunnet helt)
				ut.push({ from: a, to: b, klasse: 'lit-skjul', chip, cklasse, tittel: 'Dynamisk felt: ' + navn + (verdi ? '' : ' (ikke fylt ut — endre i Oversikten)') });
			}
			// rolle-innpakninger: skjul wrappers, stil det indre (konstr = hele {{r}}…{{/r}})
			for (const m of litRolleSpans(linje, off)) {
				if (m.klasse === 'lit-skjul' && berorer(m.konstr.fra, m.konstr.til)) visRa(m.from, m.to);
				else ut.push(m);
			}
			// hevet vers: skjul '^{' og '}', stil innholdet lit-sup
			for (const m of linje.matchAll(/\^\{([^}]+)\}/g)) {
				const s2 = m.index + 2, e2 = m.index + m[0].length - 1;
				const pSlutt = off + m.index + m[0].length;
				skjul(off + m.index, off + s2, off + m.index, pSlutt);
				skjul(off + e2, pSlutt, off + m.index, pSlutt);
				ut.push({ from: off + s2, to: off + e2, klasse: 'lit-sup' });
			}
		}
		off = slutt + 1;
	}
	ut.sort((x, y) => x.from - y.from || y.to - x.to);
	return ut;
}

// Chip-etiketter parallell lit.js linjeEditHtml: visningens badges.
// cklasse matcher lit.js sin chip-farge (bibelref/fotnote = fotnote, notat, copyright, refreng).
const CHIPS = {
	notat: { tekst: 'Instruks', cklasse: 'lit-notat' },
	bibelref: { tekst: 'Bibelref', cklasse: 'lit-bibel' },
	fotnote: { tekst: 'Notis', cklasse: 'lit-fotnote' },
	liste: { tekst: '–', cklasse: 'lit-liste' },
	'refreng-start': { tekst: 'Refreng ↓', cklasse: 'lit-refreng' },
	'refreng-slutt': { tekst: 'Refreng slutt ↑', cklasse: 'lit-refreng' },
};

/** Chip-markør for linjen: {from: pos, to: pos, chip, cklasse}.
 *  Chipsen FLYTER i teksten der prefiksen begynner (linjestart) og er
 *  Decoration.widget — aldri del av dokumentet, kan ikke slettes og
 *  går ikke i stykker ved redigering (i motsetning til gamle modulens
 *  tekst-badges). Hover-tittel forklarer markøren. */
const CHIP_TITTEL = {
	notat: 'Instruksjon — lagres som @NOTAT-linje',
	bibelref: 'Bibelreferanse — lagres som BIBELREF | linje',
	fotnote: 'Tekstnotis — lagres som FOTNOTE | linje',
	liste: 'Punktliste',
	'refreng-start': 'Refreng — blokken er kursivert i visning og eksport',
	'refreng-slutt': 'Slutten på refrengblokken',
};
function litChip(linje, off, slutt) {
	let t = null;
	if (/^\s*@(?:NOTAT|n)\b/.test(linje)) t = 'notat';
	else if (/^\s*BIBELREF \|/.test(linje)) t = 'bibelref';
	else if (/^\s*FOTNOTE \|/.test(linje)) t = 'fotnote';
	else if (/^\s*[-*+]\s/.test(linje)) t = 'liste';
	// refreng-token-linjene håndteres i wysiwyg-greinen (skjul+chip over
	// hele linjen inkl. linjeskift — ingen egen punkt-chip her)
	// NB: copyright har MED VILJE ingen chip — visningen (@COPYRIGHT-linjer)
	// viser bare teksten i copyright-stil, så CM6 må matche (ulik rendring
	// aktiv/inaktiv ble rapportert 22.12)
	if (!t) return null;
	const c = CHIPS[t];
	return { from: off, to: off, chip: c.tekst, cklasse: c.cklasse, tittel: CHIP_TITTEL[t] };
}

/** Bakoverkompatiblitet med Cm6Kilde.svelte sin tidligere import. */
export const finnMerker = litDekorasjoner;

/** Dynamiske felt {{felt:navn}} (26.12) — ÉN kilde for regexen (lit.js
 *  re-eksporterer); visning (litHtml), CM6-dekorasjoner og verktøylinjen
 *  deler mønsteret. Navnet kan ikke inneholde krøller, rør eller klammer. */
export const FELT_RE = /\{\{felt:([^{}|]+)\}\}/g;

// —— merkebeskyttelse ved redigering (fase 9.8) ——
// Skjulte markører ({{r}}, {{/r}}, BIBELREF |-prefiks, @NOTAT, …) skal være
// atommessige i WYSIWYG: Enter/backspace ved kanten skal flytte/utvide til
// hele markøren — aldri splitte den. REN funksjon, node-testbar.

/** Klassifiser skjult markør: 'aapning' (før verdien) | 'lukking' (etter). */
function skjulType(tekst, m) {
	const t = tekst.slice(m.from, m.to);
	return /^\s*\{\{\s*\//.test(t) || /^\s*\{\{\s*\/\s*refreng/.test(t) ? 'lukking' : 'aapning';
}

/**
 * Juster redigeringsendringer mot skjulte markører.
 * endringer: [{from, to, insert}] (fra-dokument-koordinater).
 * skjul: [{from, to}] (lit-skjul-områdene for nåværende modus).
 * Regler:
 *  • innsetting STRICTLY INNE i en markør → flyttes til markørens slutt
 *  • innsetting rett ETTER en åpningsmarkør → flyttes til FØR den (Enter
 *    på verdistart = ny linje FØR hele linjeenheten)
 *  • innsetting rett FØR en lukkemarkør → flyttes til ETTER den
 *  • sletting som treffer en markør DELVIS → utvides til hele markøren
 * Returnerer { endringer, posMap, endret }.
 */
export function justerMotSkjul(tekst, endringer, skjul) {
	const posMap = new Map();
	const justerPos = (pos) => {
		// strengt inni
		for (const m of skjul) {
			if (m.from < pos && pos < m.to) { posMap.set(pos, m.to); return m.to; }
		}
		for (const m of skjul) {
			if (pos === m.to && skjulType(tekst, m) === 'aapning') { posMap.set(pos, m.from); return m.from; }
			if (pos === m.from && skjulType(tekst, m) === 'lukking') { posMap.set(pos, m.to); return m.to; }
		}
		return pos;
	};
	const ut = endringer.map((c) => ({ ...c }));
	let endret = false;
	for (const c of ut) {
		if (c.from === c.to) {
			const ny = justerPos(c.from);
			if (ny !== c.from) { c.from = c.to = ny; endret = true; }
		} else {
			// Backspace ved VERDISTART (to == åpningsmarkørens slutt): brukeren
			// vil slå sammen med linjen OVER — slett linjeskiftet før markøren
			// i stedet for å spise markøren (og etterlate en foreldreløs {{/r}})
			if (c.to - c.from === 1) {
				for (const m of skjul) {
					if (c.to === m.to && c.from === m.to - 1 && skjulType(tekst, m) === 'aapning') {
						const nl = tekst.lastIndexOf('\n', m.from - 1);
						if (nl !== -1) {
							c.from = nl; c.to = nl + 1;
							endret = true;
						}
						break;
					}
				}
			}
			// sletting: utvid delvis-treff til hele markøren (frem til stabil)
			let stabil = false;
			while (!stabil) {
				stabil = true;
				for (const m of skjul) {
					const overlap = Math.max(c.from, m.from) < Math.min(c.to, m.to);
					const full = c.from <= m.from && c.to >= m.to;
					if (overlap && !full) {
						c.from = Math.min(c.from, m.from);
						c.to = Math.max(c.to, m.to);
						endret = true;
						stabil = false;
					}
					// ERSTATNING ved grensen: en ikke-tom endring som starter
					// nøyaktig ved en ÅPNINGs slutt (eller slutter ved en LUKKINGs
					// start) etterlater ellers en foreldreløs wrapper — {{r}}d
					// (brukerrapport cm6: erstattet rollemerket tekst, åpningstag
					// ble liggende som rå tekst). Svelg markøren med i endringen.
					// (Tom innsetting er håndtert av justerPos over; denne grenen
					// er bare for ikke-tomme endringer.)
					else if (c.from === m.to && skjulType(tekst, m) === 'aapning') {
						c.from = m.from;
						endret = true;
						stabil = false;
					}
					else if (c.to === m.from && skjulType(tekst, m) === 'lukking') {
						c.to = m.to;
						endret = true;
						stabil = false;
					}
				}
			}
		}
	}
	return { endringer: ut, posMap, endret };
}

// —— rolle-markering av utvalg (CM6-verktøylinjen) ——

/** Rolle på et UTVALG: fjern eksisterende {{r}}…{{/r}} innenfor utvalget
 *  (og hengende wrappers rett utenfor grensene), så pakk ALT markert i én
 *  rolle. «A» er allerede rolle, brukeren markerer «A synger:» og velger
 *  rolle → én markering over hele utvalget, ingen {{r}} inni.
 *  Tomt utvalg (s === ev) → null (komponenten gjør linje-toggle da). */
export function rolleMarkering(v, s, ev) {
	if (s === ev) return null;
	let fra = s, til = ev;
	// Hengende ÅPNINGS-wrapper rett før utvalget: '{{r}}A' + utvalg ' synger:'
	// — wrapperen ville stått igjen utenfor den nye rollen (dobbel åpning).
	// Utvides bakover så lenge det ikke finnes lukking/imellomliggende wrapper.
	for (let vokt = 0; vokt < 4; vokt++) {
		const m = /(\{\{\s*r\s*\}\})([^\n]*)$/.exec(v.slice(0, fra));
		if (m && !/\{\{/.test(m[2])) { fra -= m[0].length; continue; } // hele matchen (wrapper + mellomliggende) fjernes
		break;
	}
	// hengende LUKKINGS-wrapper rett etter utvalget — samme logikk
	const etter = v.slice(til).match(/^\{\{\s*\/\s*r\s*\}\}/);
	if (etter) til += etter[0].length;
	// alle rolle-wrappers i utvidet område fjernes — så pakk alt i én rolle
	const ren = v.slice(fra, til).replace(/\{\{\s*\/?\s*r\s*\}\}/g, '');
	return { tekst: '{{r}}' + ren + '{{/r}}', selStart: fra + 5, selSlutt: fra + 5 + ren.length, fra, til };
}

/** Rydding av enslige merker (plan §5, docs/cm6-riktekst-plan.md): finner
 *  * / ** / ^{-tokens som ikke inngår i et gyldig par på linjen, og
 *  {{r}}-wrappers uten motsvarighet («ødelagte rester» — kilden til
 *  «merker fremdeles synlige»). Skal ALDRI kjøres automatisk: UI-en viser
 *  funnene og brukeren godkjenner. Returneres per funn: {fra, til, txt,
 *  type} — fiks = slette fra..til. Renter i dokumentrekkefølge. */
export function ryddMerketeKst(tekst) {
	const funn = [];
	if (!tekst) return funn;
	let off = 0;
	for (const linje of tekst.split('\n')) {
		const tokens = [];
		for (const m of linje.matchAll(/\{\{\s*r\s*\}\}|\{\{\s*\/\s*r\s*\}\}|\*\*|\*|\^\{/g)) {
			const t = m[0].startsWith('{{') ? (m[0].includes('/') ? 'lukk-wrapper' : 'apen-wrapper')
				: m[0] === '**' ? 'fet' : m[0] === '^{' ? 'sup' : 'kursiv';
			tokens.push({ type: t, fra: off + m.index, til: off + m.index + m[0].length, txt: m[0] });
		}
		// par opp per kategori (i rekkefølge); restene er funn
		for (const kat of ['apen-wrapper', 'fet', 'kursiv', 'sup']) {
			if (kat === 'sup') {
				// ^{ pares med en } ETTERPÅ på linjen (innholdet kan ikke inneholde })
				for (const t of tokens) {
					if (t.type !== 'sup') continue;
					if (!linje.slice(t.til - off).includes('}'))
						funn.push({ fra: t.fra, til: t.til, txt: t.txt, type: 'enslig-^{' });
				}
				continue;
			}
			let venter = null;
			for (const t of tokens) {
				if (kat === 'apen-wrapper') {
					if (t.type === 'apen-wrapper') venter = t;
					else if (t.type === 'lukk-wrapper' && venter) venter = null; // gyldig par
					else if (t.type === 'lukk-wrapper') funn.push({ fra: t.fra, til: t.til, txt: t.txt, type: 'wrapper-uten-apning' });
				} else if (t.type === kat) {
					if (!venter) venter = t;
					else venter = null; // gyldig par
				}
			}
			if (venter) {
				const type = kat === 'apen-wrapper' ? 'wrapper-uten-lukking' : 'enslig-' + (kat === 'fet' ? '**' : '*');
				funn.push({ fra: venter.fra, til: venter.til, txt: venter.txt, type });
			}
		}
		off += linje.length + 1;
	}
	return funn.sort((a, b) => a.fra - b.fra);
}

/**
 * KRAV 19.12: inline-md spans (posisjonsbasert) — samme syntaks og prioritet
 * som lit.js mdInline: ^{hevet}, **fet**, *kursiv* (kursiv må ikke følge
 * etter '*'). Enkeltslinje (md er enkeltslinje i lit-formatet).
 * Returnerer doc-koordinerte spans: [{ fra, til, indreFra, indreTil, type,
 * fet, kursiv, hevet }] der fra..til inkluderer railsene — ikke-overlappende,
 * ytre format vinner ved nestingsforsøk.
 */
export function mdRails(tekst) {
	const ut = [];
	const linjer = tekst.split('\n');
	let linjeStart = 0;
	for (const linje of linjer) {
		// ferske regexer per kall (modul-globale /g-regexer holder lastIndex over kall)
		const prioritet = [
			{ type: '^{', re: /\^\{[^}]+\}/g },
			{ type: '**', re: /\*\*[^*]+\*\*/g },
			{ type: '*', re: /(^|[^*\n])\*[^*\n]+\*/g },
		];
		const treff = [];
		for (const p of prioritet) {
			p.re.lastIndex = 0;
			let m;
			while ((m = p.re.exec(linje)) != null) {
				let fra = m.index;
				if (p.type === '*' && m[1]) fra += m[1].length; // for-tegnet hører ikke til span-et
				treff.push({ fra, raa: m[0], foran: m[1] || '', type: p.type, pri: prioritet.indexOf(p) });
				if (m.index === p.re.lastIndex) p.re.lastIndex++;
			}
		}
		for (const t of treff) {
			t.til = t.fra + t.raa.length - t.foran.length; // kursivens for-tegn ligger i raa men ikke i span-et
			t.indreFra = t.fra + t.type.length;
			t.indreTil = t.til - (t.type === '^{' ? 1 : t.type.length);
		}
		treff.sort((a, b) => a.pri - b.pri || a.fra - b.fra);
		const tatt = [];
		for (const t of treff) {
			if (tatt.some((x) => t.fra < x.til && x.fra < t.til)) continue; // overlapp: ytre format vinner
			tatt.push(t);
			ut.push({
				fra: t.fra + linjeStart, til: t.til + linjeStart,
				indreFra: t.indreFra + linjeStart, indreTil: t.indreTil + linjeStart,
				type: t.type, fet: t.type === '**', kursiv: t.type === '*', hevet: t.type === '^{',
			});
		}
		linjeStart += linje.length + 1;
	}
	return ut.sort((a, b) => a.fra - b.fra);
}
