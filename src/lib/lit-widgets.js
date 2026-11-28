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

const ROLLE = /^((?:ML|P|KA|K|M|A|Prek|L)\s*\|)/;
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
		if (linje.startsWith('#')) ut.push({ from: off, to: slutt, klasse: 'lit-overskrift' });
		else if (/^\s*[-*+]\s/.test(linje) || /^\s*\d+[.)]\s/.test(linje)) ut.push({ from: off, to: slutt, klasse: 'lit-liste' });
		off = slutt + 1;
	}
	return ut;
}

/** Inline-merker i EN linje (fet/kursiv/hevet versnummer). */
export function litInline(tekst, off = 0) {
	const ut = [];
	for (const m of tekst.matchAll(/\*\*([^*\n]+)\*\*/g)) {
		ut.push({ from: off + m.index, to: off + m.index + m[0].length, klasse: 'lit-fet' });
	}
	for (const m of tekst.matchAll(/(?<!\*)\*([^*\n]+?)\*(?!\*)/g)) {
		const fra = off + m.index, til = fra + m[0].length;
		const iFet = ut.some((u) => fra >= u.from && til <= u.to);
		if (!iFet) ut.push({ from: fra, to: til, klasse: 'lit-kursiv' });
	}
	for (const m of tekst.matchAll(/\^\{(\d+)\}/g)) {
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
	const linjer = tekst.split('\n');
	let off = 0;
	for (const linje of linjer) {
		const slutt = off + linje.length;
		const merket = ut.some((u) => u.from >= off && u.to <= slutt && uskip.has(u.klasse));
		if (!merket) ut.push(...litInline(linje, off));
		off = slutt + 1;
	}
	ut.sort((x, y) => x.from - y.from || y.to - x.to);
	return ut;
}

/** Bakoverkompatiblitet med Cm6Kilde.svelte sin tidligere import. */
export const finnMerker = litDekorasjoner;
