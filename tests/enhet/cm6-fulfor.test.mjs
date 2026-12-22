import { test } from 'node:test';
import assert from 'node:assert/strict';
import { litMerker, litHybridMerker } from '../../src/lib/lit-widgets.js';
import { litFulfor, rolleSnippet, rolleMal } from '../../src/lib/cm6-fulfor.js';
import { justerMotSkjul } from '../../src/lib/lit-widgets.js';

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
	const k = litMerker('ML/L | Velsignelsen');
	assert.deepEqual(k, [{ from: 0, to: 6, klasse: 'lit-rolle' }]);
});

test('lange roller fra ROLLER-listen (Klokker/Alle/Prest) parses som rollemerke', () => {
	const klokker = litMerker('Klokker | Ring med kirkene');
	assert.ok(klokker.some((m) => m.klasse === 'lit-rolle' && m.from === 0 && m.to === 9), JSON.stringify(klokker));
	const alle = litMerker('Alle | Synger refrengen');
	assert.ok(alle.some((m) => m.klasse === 'lit-rolle' && m.from === 0 && m.to === 6), JSON.stringify(alle));
	const prest = litMerker('Prest | Velsignelsen');
	assert.ok(prest.some((m) => m.klasse === 'lit-rolle' && m.from === 0 && m.to === 7), JSON.stringify(prest));
});

test('sammensatt rolleprefiks vises i WYSIWYG (22.12 — lik visningen)', () => {
	// før: bare rolle-prefiks (uten {{r}}-wrapper) ble HELT skjult i wysiwyg
	// mens visningen viste det rødt — rollen 'forsvant' fra redigeringen
	const r = litHybridMerker('L/ML | Teksten', -1, true);
	const merke = r.find((x) => x.klasse === 'lit-rolle' && x.from === 0);
	assert.ok(merke && merke.to === 7, 'prefiks + mellomrom synlig som lit-rolle: ' + JSON.stringify(r));
	assert.ok(!r.some((x) => x.klasse === 'lit-skjul' && x.from === 0), 'ikke skjult lenger');
});

test('chips: Bibelref/Notis/Instruks/\u00a9/Refreng flyter ved prefikset (ikke ren tekst)', () => {
	const hent = (tekst) => litHybridMerker(tekst, -1, true).filter((x) => x.chip);
	// plassert ved linjestart (der prefiksen skjules) med hover-tittel
	assert.deepEqual(hent('BIBELREF | Joh 3,16'), [{ from: 0, to: 0, chip: 'Bibelref', cklasse: 'lit-bibel', tittel: 'Bibelreferanse \u2014 lagres som BIBELREF | linje' }]);
	assert.deepEqual(hent('FOTNOTE | liten tekst'), [{ from: 0, to: 0, chip: 'Notis', cklasse: 'lit-fotnote', tittel: 'Tekstnotis \u2014 lagres som FOTNOTE | linje' }]);
	assert.deepEqual(hent('@NOTAT Klokkeringing'), [{ from: 0, to: 0, chip: 'Instruks', cklasse: 'lit-notat', tittel: 'Instruksjon \u2014 lagres som @NOTAT-linje' }]);
	// copyright har ingen chip (visningen viser bare copyright-stil — 22.12-paritet)
	assert.equal(hent('@COPYRIGHT | \u00a9 2020').length, 0);
	// 22.12: chipene erstatter token-linjene (replace med widget) — chipen
	// flyter inline på forrige/neste linje i stedet for egne linjer
	const ref = litHybridMerker('{{refreng}}\nHerre, forbarm deg\n{{/refreng}}', -1, true).filter((x) => x.chip);
	assert.deepEqual(ref.map((x) => x.chip), ['Refreng \u2193', 'Refreng slutt \u2191']);
	assert.deepEqual(ref.map((x) => [x.from, x.to, x.klasse]), [[0, 12, 'lit-skjul'], [30, 43, 'lit-skjul']]); // inkl. linjeskiftene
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

test('rolleMal plasserer caret-bakse og lukker merket (apply m\u00e5 v\u00e6re snippet)', () => {
	// KRAV 14.12 pkt 4: ingen snippet-syntaks i malen — {{r}}-klammene spises
	// av CM6s snippet-parser; apply er en funksjon som setter inn ren tekst
	assert.equal(rolleMal('L'), '{{r}}L |{{/r}} ');
	assert.ok(!rolleMal('L').includes('$'), 'malen m\u00e5 ikke inneholde snippet-syntaks');
	assert.equal(typeof rolleSnippet('L'), 'function', 'apply m\u00e5 v\u00e6re funksjon-apply');
});

// —— merkebeskyttelse: skjulte markører er atommessige (fase 9.8) ——

const ROLLE_LINJE = '{{r}}L/ML |{{/r}} Gode Gud,';
const SKJUL = (tekst) => litHybridMerker(tekst, -1, true).filter((m) => m.klasse === 'lit-skjul').map((m) => ({ from: m.from, to: m.to }));

test('fullf\u00f8ring: rolle-menyen kjenner lange roller (Klokker) hele veien', () => {
	const r = litFulfor(ctx('Klokke'));
	assert.ok(r && r.options.some((o) => o.label === 'Klokker |'), JSON.stringify(r && r.options));
	const hel = litFulfor(ctx('Klokker'));
	assert.ok(hel && hel.options.length === 1 && hel.options[0].label === 'Klokker |');
	// duplikat-ML i listen gir ikke dobbelt forslag
	const ml = litFulfor(ctx('ML'));
	assert.equal(ml.options.filter((o) => o.label === 'ML |').length, 1);
});

test('beskyttelse: Enter ved verdistart flyttes F\u00d8R \u00e5pningsmark\u00f8ren', () => {
	const skjul = SKJUL(ROLLE_LINJE); // [0,5) '{{r}}' og [11,17) '{{/r}}'
	const r = justerMotSkjul(ROLLE_LINJE, [{ from: 5, to: 5, insert: '\n' }], skjul);
	assert.ok(r.endret);
	assert.deepEqual(r.endringer, [{ from: 0, to: 0, insert: '\n' }]);
	assert.equal(r.posMap.get(5), 0);
});

test('beskyttelse: Enter før lukkemarkøren flyttes ETTER den', () => {
	const skjul = SKJUL(ROLLE_LINJE);
	const r = justerMotSkjul(ROLLE_LINJE, [{ from: 11, to: 11, insert: '\n' }], skjul);
	assert.deepEqual(r.endringer, [{ from: 17, to: 17, insert: '\n' }]);
});

test('beskyttelse: backspace som treffer markøren delvis sletter HELE markøren', () => {
	const skjul = SKJUL(ROLLE_LINJE);
	// backspace ved verdistart (pos 5): sletter siste tegn av '{{r}}'
	const r = justerMotSkjul(ROLLE_LINJE, [{ from: 4, to: 5, insert: '' }], skjul);
	assert.deepEqual(r.endringer, [{ from: 0, to: 5, insert: '' }]);
});

test('beskyttelse: vanlig redigering i verdien røres ikke', () => {
	const skjul = SKJUL(ROLLE_LINJE);
	const r = justerMotSkjul(ROLLE_LINJE, [{ from: 8, to: 9, insert: '' }], skjul);
	assert.ok(!r.endret);
	// innsetting midt i verdien
	const r2 = justerMotSkjul(ROLLE_LINJE, [{ from: 7, to: 7, insert: 'X' }], skjul);
	assert.ok(!r2.endret);
});

test('beskyttelse: BIBELREF-prefiks er atomisk (Enter ved verdistart → før prefikset)', () => {
	const t = 'BIBELREF | Joh 3,16';
	const skjul = SKJUL(t);
	const r = justerMotSkjul(t, [{ from: 11, to: 11, insert: '\n' }], skjul);
	assert.deepEqual(r.endringer, [{ from: 0, to: 0, insert: '\n' }]);
});

test('beskyttelse: backspace ved verdistart slår sammen med linjen over (beholder merket)', () => {
	const t = 'Forrige linje\n' + ROLLE_LINJE; // '{{r}}L/ML |{{/r}} Gode Gud,'
	const skjul = SKJUL(t);
	const start = t.indexOf('{{r}}');
	// caret ved verdistart = {{r}}-markørens slutt; backspace sletter tegnet før
	const r = justerMotSkjul(t, [{ from: start + 4, to: start + 5, insert: '' }], skjul);
	// forventet: linjeskiftet FØR linjen slettes (merge opp), markørene beholdes
	assert.deepEqual(r.endringer, [{ from: start - 1, to: start, insert: '' }]);
});

test('beskyttelse: backspace ved verdistart i første linje faller tilbake til hel-markør-sletting', () => {
	const skjul = SKJUL(ROLLE_LINJE);
	const r = justerMotSkjul(ROLLE_LINJE, [{ from: 4, to: 5, insert: '' }], skjul);
	assert.deepEqual(r.endringer, [{ from: 0, to: 5, insert: '' }]);
});
