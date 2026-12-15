// cm6-fulfor.js — fullføring av liturgi-markører i CM6 (fase 9.7).
// Bruker @codemirror/autocomplete (CompletionSource) og er REN logikk:
// context trenger bare { pos, state.doc.lineAt(pos) } — node-testbar.
//
// VIKTIG (13.12): apply-strenger med snippet-syntaks (${…}) tolkes IKKE når
// de settes inn som vanlig tekst — insertCompletionText setter bokstavelig
// «${}» inn i dokumentet. Alle maler med caret-plassering må pakkes inn i
// snippet() fra @codemirror/autocomplete.
//
// Triggere:
//   '@'                → @NOTAT / @n / @COPYRIGHT / @c
//   '{{'               → refreng-blokk / rolle-wrapper (snippets)
//   'BIB…' / 'FOT…'    → BIBELREF |  / FOTNOTE |
//   stor bokstav m/k-  → rolle-prefiks ({{r}}R |{{/r}} …), kun på linjestart

import { snippet } from '@codemirror/autocomplete';

// KRAV 14.12: roller kommer fra lit-widgets (én kilde — samme liste driver
// parsing, verktøylinje og denne menyen). Dedupliser (ML sto dobbelt).
import { ROLLER_UNIKE } from './lit-widgets.js';
const ROLLER = ROLLER_UNIKE;

/** Lage ett CompletionResult med from/to + options (null hvis tomt). */
function fra(context, from, options) {
	if (!options.length) return null;
	return { from, to: context.pos, options, validFor: null };
}

/** Snippet-mal (node-testbar): ${} = caret-bakse; lukketaggen er {{/r}}. */
export function rolleMal(rolle) {
	return '{{r}}' + rolle + ' |{{/r}} ${}';
}

/** apply som faktisk tolker malen (insertCompletionText setter ellers rå ${}). */
export function rolleSnippet(rolle) {
	return snippet(rolleMal(rolle));
}

export function litFulfor(context) {
	const linje = context.state.doc.lineAt(context.pos);
	const foran = linje.text.slice(0, context.pos - linje.from);

	// '@' → semantiske linjeprefiks
	let m = foran.match(/@(\w*)$/);
	if (m) {
		const f = m.index + 1;
		return fra(context, f, [
			{ label: '@NOTAT', apply: '@NOTAT ', detail: 'Instruksjon (r\u00f8d kursiv)' },
			{ label: '@n', apply: '@n ', detail: 'Instruksjon, kortform' },
			{ label: '@COPYRIGHT', apply: '@COPYRIGHT | ', detail: 'Salmeinfo (\u00a9)' },
			{ label: '@c', apply: '@c ', detail: 'Salmeinfo, kortform' },
		]);
	}

	// '{{' → refreng-blokk / rolle-wrapper
	m = foran.match(/\{\{(\w*)$/);
	if (m) {
		return fra(context, m.index, [
			{ label: 'refreng', apply: snippet('{{refreng}}\n${}\n{{/refreng}}\n'), detail: 'Refrengblokk (kursiv)' },
			{ label: 'r', apply: snippet('{{r}} |{{/r}} ${}'), detail: 'Rollemarke rundt linjen' },
		]);
	}

	// BIB… / FOT… → linjeprefiks med verdi-caret
	m = foran.match(/(BIB\w*|FOT\w*)$/);
	if (m) {
		const f = m.index;
		return fra(context, f, m[1].startsWith('BIB')
			? [{ label: 'BIBELREF |', apply: snippet('BIBELREF | ${}'), detail: 'Bibelreferanse (liten linje)' }]
			: [{ label: 'FOTNOTE |', apply: snippet('FOTNOTE | ${}'), detail: 'Tekstnotis (liten linje)' }]);
	}

	// Stor-bokstav-prefiks på linjestart → rolle-prefiks ({0,8}: 'Klokker'
	// er 7 tegn og må rekke å trigge menyen hele veien)
	if (/^[A-Z][A-Za-z\/]{0,8}$/.test(foran) && !/\S/.test(linje.text.slice(foran.length))) {
		const treff = ROLLER.filter((r) => r.startsWith(foran));
		if (treff.length) {
			return fra(context, linje.from, treff.map((r) => ({
				label: r + ' |',
				apply: rolleSnippet(r),
				detail: 'Rollemarke (' + r + ')',
			})));
		}
	}
	return null;
}
