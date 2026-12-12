/**
 * Enhetstest: ryddMerketeKst (plan §5, docs/cm6-riktekst-plan.md) — finner
 * enslige * / ** / ^{ og u-lukkede {{r}}-wrappers («ødelagte rester»).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ryddMerketeKst } from '../../src/lib/lit-widgets.js';

test('rent dokument: ingen funn', () => {
	assert.deepEqual(ryddMerketeKst('{{r}}L |{{/r}} La oss be.\nTekst **med fet** og *kursiv* og vers ^{1}\nBIBELREF | Jes 61,1-3'), []);
});

test('enslig * flagges, gyldige par ikke', () => {
	const f = ryddMerketeKst('Tekst med enslig * stjerne\nog *gyldig kursiv* her');
	assert.equal(f.length, 1);
	assert.equal(f[0].type, 'enslig-*');
	assert.equal(f[0].txt, '*');
});

test('enslig ** flagges', () => {
	const f = ryddMerketeKst('Fet ** uten lukking');
	assert.equal(f.length, 1);
	assert.equal(f[0].type, 'enslig-**');
});

test('enslig ^{ uten } flagges; med } ikke', () => {
	assert.equal(ryddMerketeKst('vers ^{1 uten lukking').length, 1);
	assert.deepEqual(ryddMerketeKst('vers ^{1} med lukking'), []);
});

test('{{r}} uten lukking og {{/r}} uten åpning flagges hver for seg', () => {
	const t = '{{r}}ML | La oss be.\nmer tekst\n{{/r}} slutt';
	const f = ryddMerketeKst(t);
	assert.equal(f.length, 2);
	assert.deepEqual(f.map((x) => x.type), ['wrapper-uten-lukking', 'wrapper-uten-apning']);
	assert.equal(t.slice(f[0].fra, f[0].til), '{{r}}');
	assert.equal(t.slice(f[1].fra, f[1].til), '{{/r}}');
});

test('gyldig wrapper-par gir ingen funn', () => {
	assert.deepEqual(ryddMerketeKst('{{r}}L/ML |{{/r}} La oss høre.'), []);
});

test('funn har stigende fra, fiks = slette fra..til', () => {
	const t = 'a * b\n** c';
	const f = ryddMerketeKst(t);
	assert.ok(f[0].fra < f[1].fra);
	let v = t;
	for (const x of [...f].sort((p, q) => q.fra - p.fra)) v = v.slice(0, x.fra) + v.slice(x.til);
	assert.equal(v, 'a  b\n c');
});
