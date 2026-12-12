// Regresjon: erstatter man merket tekst som inneholder rollemerker, ble
// åpningstagen {{r}} liggende igjen som rå tekst («{{r}}d») — utmarkeringens
// doc-range starter nøyaktig på {{r}}-slutten, og justerMotSkjul utvidet bare
// OVERLAPPENDE endringer, ikke grensetreff (brukerrapport cm6 12.2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { litHybridMerker, justerMotSkjul } from '../../src/lib/lit-widgets.js';

const UT = '{{r}}M | Menighetssvar{{/r}} og la oss alle';
// 0-5 {{r}} | 5-22 «M | Menighetssvar» | 22-28 {{/r}} | 28+ « og la …»

/** skjul-områdene for WYSIWYG (som LitCm lagBeskyttelse): */
const skjul = (tekst) =>
	litHybridMerker(tekst, -1, true)
		.filter((m) => m.klasse === 'lit-skjul')
		.map((m) => ({ from: m.from, to: m.to }));

test('brukerens tilfelle: erstatt merket tekst (som også slukte {{/r}}) — {{r}} skal ikke ligge igjen', () => {
	const r = justerMotSkjul(UT, [{ from: 5, to: 28, insert: 'd' }], skjul(UT));
	assert.ok(r.endret, 'endringen skal justeres');
	const c = r.endringer[0];
	assert.deepEqual([c.from, c.to], [0, 28], 'hele wrapperen svelges: fra 0 ({{r}}-start) til 28');
	const ny = UT.slice(0, c.from) + c.insert + UT.slice(c.to);
	assert.equal(ny, 'd og la oss alle', 'ingen {{r}}-rest');
});

test('erstatter bare rolleinnholdet — begge merkene svelges', () => {
	const r = justerMotSkjul(UT, [{ from: 5, to: 22, insert: 'N | Nyttesvar' }], skjul(UT));
	const c = r.endringer[0];
	assert.deepEqual([c.from, c.to], [0, 28]);
	const ny = UT.slice(0, c.from) + c.insert + UT.slice(c.to);
	assert.equal(ny, 'N | Nyttesvar og la oss alle');
});

test('sletting av rolleinnholdet fjerner hele wrapperen', () => {
	const r = justerMotSkjul(UT, [{ from: 5, to: 22, insert: '' }], skjul(UT));
	const c = r.endringer[0];
	assert.deepEqual([c.from, c.to], [0, 28]);
	const ny = UT.slice(0, c.from) + UT.slice(c.to);
	assert.equal(ny, ' og la oss alle');
});

test('tom innsetting ved grensen følger eksisterende regel (før markøren)', () => {
	const r = justerMotSkjul(UT, [{ from: 5, to: 5, insert: 'x' }], skjul(UT));
	assert.equal(r.endringer[0].from, 0, 'justerPos: pos === åpningens slutt → markørens start');
});

test('grenseregelen slukker ikke baklengs: slett tekst ETTER lukkemarkøren', () => {
	const r = justerMotSkjul(UT, [{ from: 28, to: 31, insert: '' }], skjul(UT));
	const c = r.endringer[0];
	assert.deepEqual([c.from, c.to], [28, 31], '« og» slettes, wrapperen røres ikke');
	const ny = UT.slice(0, c.from) + UT.slice(c.to);
	assert.equal(ny, '{{r}}M | Menighetssvar{{/r}} la oss alle');
});
