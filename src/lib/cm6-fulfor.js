// cm6-fulfor.js — fullføring av liturgi-markører i CM6 (fase 9.7).
// Bruker @codemirror/autocomplete (CompletionSource) og er REN logikk:
// context trenger bare { pos, state.doc.lineAt(pos) } — node-testbar.
//
// VIKTIG (14.12): bruk ALDRI snippet-maler med liturgi-klammene `{{r}}` —
// CM6s snippet-parser tolker { } som placeholder-syntaks og spiser klammene
// ({{r}} ble {{r}, og endringen landet på feil linje når replace-slutt falt
// sammen med markøren). Maler med klammer er derfor FUNKSJON-applyer som
// setter inn ren tekst selv og plasserer markøren.
//
// Triggere:
//   '@'                → @NOTAT / @n / @COPYRIGHT / @c
//   '{{'               → refreng-blokk / rolle-wrapper
//   'BIB…' / 'FOT…'    → BIBELREF |  / FOTNOTE |
//   '#'                → # Overskrift / ## Underoverskrift
//   '-' (linjestart)   → '- ' listepunkt
//   stor bokstav m/k-  → rolle-prefiks ({{r}}R |{{/r}} …), kun på linjestart

// KRAV 14.12: roller kommer fra lit-widgets (én kilde — samme liste driver
// parsing, verktøylinje og denne menyen). Dedupliser (ML sto dobbelt).
import { ROLLER_UNIKE, FELT_RE } from './lit-widgets.js';
const ROLLER = ROLLER_UNIKE;

/** Lage ett CompletionResult med from/to + options (null hvis tomt). */
function fra(context, from, options) {
	if (!options.length) return null;
	return { from, to: context.pos, options, validFor: null };
}

/**
 * Lag en apply-funksjon som erstatter [from, to) med `insert` og plasserer
 * markøren `caret` tegn inn i den innsatte teksten (-1 = slutten).
 * Funksjon-apply: ingen snippet-parsing av klammene.
 */
function settInn(insert, caret = -1) {
	return (view, _completion, from, to) => {
		const til = to == view.state.selection.main.from ? view.state.selection.main.to : to;
		view.dispatch({
			changes: { from, to: til, insert },
			selection: { anchor: from + (caret < 0 ? insert.length : caret) },
			scrollIntoView: true,
			userEvent: 'input.complete',
		});
	};
}

/** Tekst og caret-bakse for rolle-prefikset (node-testbar). */
export function rolleMal(rolle) {
	return '{{r}}' + rolle + ' |{{/r}} ';
}
export function rolleSnippet(rolle) {
	return settInn(rolleMal(rolle));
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

	// '{{felt:' → felter som allerede finnes i dokumentet (26.12)
	m = foran.match(/\{\{felt:([\wæøå]*)$/);
	if (m) {
		const navne = [...new Set([...context.state.doc.toString().matchAll(new RegExp(FELT_RE.source, FELT_RE.flags))].map((x) => x[1].trim()))]
			.filter((x) => x.startsWith(m[1]) && x !== m[1]);
		if (navne.length) return fra(context, context.pos - m[1].length, navne.map((nv) => ({
			label: nv,
			apply: settInn('{{felt:' + nv + '}}', -1),
			detail: 'Dynamisk felt',
		})));
	}

	// '{{' → refreng-blokk / rolle-wrapper / dynamisk felt
	m = foran.match(/\{\{(\w*)$/);
	if (m) {
		return fra(context, m.index, [
			{
				label: 'refreng',
				apply: settInn('{{refreng}}\n\n{{/refreng}}\n', '{{refreng}}\n'.length),
				detail: 'Refrengblokk (kursiv)',
			},
			{ label: 'r', apply: rolleSnippet(''), detail: 'Rollemarke rundt linjen' },
			{ label: 'felt', apply: settInn('{{felt:}}', '{{felt:'.length), detail: 'Dynamisk felt (fylles fra dokumentet)' },
		]);
	}

	// BIB… / FOT… → linjeprefiks med verdi-caret
	m = foran.match(/(BIB\w*|FOT\w*)$/);
	if (m) {
		const f = m.index;
		return fra(context, f, m[1].startsWith('BIB')
			? [{ label: 'BIBELREF |', apply: 'BIBELREF | ', detail: 'Bibelreferanse (liten linje)' }]
			: [{ label: 'FOTNOTE |', apply: 'FOTNOTE | ', detail: 'Tekstnotis (liten linje)' }]);
	}

	// '#' → overskrifter (KRAV 14.12: flere merker i menyen)
	m = foran.match(/^#{1,2}$/);
	if (m) {
		return fra(context, context.pos - foran.length, [
			{ label: '# Overskrift', apply: settInn('# '), detail: 'Overskrift (stor linje)' },
			{ label: '## Underoverskrift', apply: settInn('## '), detail: 'Underoverskrift' },
		]);
	}

	// '-' (kun på linjestart) → listepunkt
	if (/^-$/.test(foran)) {
		return fra(context, context.pos - 1, [
			{ label: '- listepunkt', apply: settInn('- '), detail: 'Listepunkt' },
		]);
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
