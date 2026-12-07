import { test } from 'node:test';
import assert from 'node:assert/strict';
import { litMerker, litHybridMerker } from '../../src/lib/lit-widgets.js';
import { litFulfor, rolleSnippet } from '../../src/lib/cm6-fulfor.js';

/** Falsk CompletionContext: bare det litFulfor trenger. */
function ctx(linje, pos = linje.length) {
	return {
		pos,
		state: { doc: { lineAt: () => ({ text: linje, from: 0 }) } },
	};
}

test('@COPYRIGHT f\u00e5r lit-copyright-linjemerke (salmeinfo)', () => {
	const r = litMerker('@COPYRIGHT | Text: Nils; Melodi: Oslo; \u00a9 2020');
	assert.deepEqual(r, [{ from: 0, to: 45, klasse: 'lit-copyright' }]);
	const k = litMerker('@c 2020 Some');
	assert.deepEqual(k, [{ from: 0, to: 12, klasse: 'lit-copyright' }]);
});

test('@n-kortformen skjules i WYSIWYG (som @NOTAT)', () => {
	const r = litHybridMerker('@n Bare kort', -1, true);
	assert.ok(r.some((x) => x.klasse === 'lit-skjul' && x.from === 0 && x.to === 3), JSON.stringify(r));
});

test('@COPYRIGHT-prefikset skjules i WYSIWYG, verdien beholder fargen', () => {
	const r = litHybridMerker('@COPYRIGHT | \u00a9 2020', -1, true);
	const skjul = r.find((x) => x.klasse === 'lit-skjul' && x.from === 0);
	assert.ok(skjul && skjul.to === '@COPYRIGHT | '.length, JSON.stringify(r));
});

test('sammensatt rolle L/ML | f\u00e5r lit-rolle over hele prefikset', () => {
	const r = litMerker('L/ML | Bar dem til Jesus');
	assert.deepEqual(r, [{ from: 0, to: 6, klasse: 'lit-rolle' }]);
	const k = litMerker('KA/L | Velsignelsen');
	assert.deepEqual(k, [{ from: 0, to: 6, klasse: 'lit-rolle' }]);
});

test('sammensatt rolleprefiks skjules i WYSIWYG', () => {
	const r = litHybridMerker('L/ML | Teksten', -1, true);
	const skjul = r.find((x) => x.klasse === 'lit-skjul' && x.from === 0);
	assert.ok(skjul && skjul.to === 7, 'prefiks + mellomrom skjult: ' + JSON.stringify(r));
});

test('chips: Bibelref/Notis/Instruks/\u00a9/Refreng ved linjeslutt (parallell lit.js)', () => {
	const hent = (tekst) => litHybridMerker(tekst, -1, true).filter((x) => x.chip);
	assert.deepEqual(hent('BIBELREF | Joh 3,16'), [{ from: 19, to: 19, chip: 'Bibelref', cklasse: 'lit-bibel' }]);
	assert.deepEqual(hent('FOTNOTE | liten tekst'), [{ from: 21, to: 21, chip: 'Notis', cklasse: 'lit-fotnote' }]);
	assert.deepEqual(hent('@NOTAT Klokkeringing'), [{ from: 20, to: 20, chip: 'Instruks', cklasse: 'lit-notat' }]);
	assert.deepEqual(hent('@COPYRIGHT | \u00a9 2020'), [{ from: 19, to: 19, chip: '\u00a9', cklasse: 'lit-copyright' }]);
	const ref = litHybridMerker('{{refreng}}\nHerre, forbarm deg\n{{/refreng}}', -1, true).filter((x) => x.chip);
	assert.deepEqual(ref.map((x) => x.chip), ['Refreng \u2193', 'Refreng slutt \u2191']);
});

test('chips uteblir p\u00e5 r\u00e5 mark\u00f8rlinjen i hybrid-modus', () => {
	const r = litHybridMerker('@NOTAT Klokkeringing', 0, false).filter((x) => x.chip);
	assert.equal(r.length, 0);
});

test('fullf\u00f8ring: @ gir de semantiske prefiksene', () => {
	const r = litFulfor(ctx('@'));
	assert.ok(r && r.options.some((o) => o.label === '@NOTAT'));
	assert.ok(r.options.some((o) => o.label === '@COPYRIGHT'));
	assert.equal(r.from, 1);
});

test('fullf\u00f8ring: {{ gir refreng-blokk og rolle-wrapper', () => {
	const r = litFulfor(ctx('{{'));
	assert.ok(r && r.options.some((o) => o.label === 'refreng'));
	assert.ok(r.options.some((o) => o.label === 'r'));
	assert.equal(r.from, 0);
});

test('fullf\u00f8ring: BIB/FOT gir linjeprefiks, stor bokstav gir rolle', () => {
	const bib = litFulfor(ctx('BIB'));
	assert.ok(bib && bib.options[0].label === 'BIBELREF |');
	assert.equal(bib.from, 0);
	const rolle = litFulfor(ctx('L'));
	assert.ok(rolle && rolle.options.some((o) => o.label === 'L |'));
	assert.ok(rolle.options.some((o) => o.label === 'L/ML |'), 'sammensatt rolle foresl\u00e5s');
	// et vanlig ord skal IKKE gi rolle-forslag
	assert.equal(litFulfor(ctx('Vanlig tekst')), null);
});

test('rolleSnippet plasserer caret-bakse', () => {
	assert.equal(rolleSnippet('L'), '{{r}}L | ${}${/r}');
});
