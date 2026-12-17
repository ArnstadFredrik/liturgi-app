import { test } from 'node:test';
import assert from 'node:assert/strict';
import { litMerker, litInline, litDekorasjoner, litHybridMerker, finnMerker } from '../../src/lib/lit-widgets.js';

test('@NOTAT-linje blir lit-notat som dekker hele linjen', () => {
	const r = litMerker('@NOTAT Klokkeslag');
	assert.deepEqual(r, [{ from: 0, to: 17, klasse: 'lit-notat' }]);
});

test('rollemerket L | (og ML |) faar lit-rolle over merket', () => {
	const r = litMerker('L | optimisme');
	assert.deepEqual(r, [{ from: 0, to: 3, klasse: 'lit-rolle' }]);
	const r2 = litMerker('ML | ord');
	assert.equal(r2[0].klasse, 'lit-rolle');
});

test('BIBELREF-verdien faar lit-bibel (taggen med)', () => {
	const r = litMerker('BIBELREF | Jes 61,1-3');
	assert.deepEqual(r, [{ from: 11, to: 21, klasse: 'lit-bibel' }]);
});

test('FOTNOTE-linje faar lit-fotnote over verdien', () => {
	const r = litMerker('FOTNOTE | jf. Mt 5');
	assert.deepEqual(r, [{ from: 10, to: 18, klasse: 'lit-fotnote' }]);
});

test('overskrift og punktliste helelinjer (## fr md-h2-varianten)', () => {
	const r = litMerker('## Forberedelse\n- pkt');
	assert.equal(r[0].klasse, 'lit-overskrift md-h2');
	assert.equal(r[1].klasse, 'lit-liste');
});

test('refreng-blokken merkes fra start-til-slutt-mark', () => {
	const r = litMerker('{{refreng}}\nKj\u00e6rlighet\n{{/refreng}}');
	assert.deepEqual(r, [{ from: 12, to: 22, klasse: 'lit-refreng' }]);
});

test('inline: fet, kursiv (ikke i fet) og sup', () => {
	const r = litInline('**Aa** og *Bb* og ^{1}');
	assert.deepEqual(r, [
		{ from: 0, to: 6, klasse: 'lit-fet' },
		{ from: 10, to: 14, klasse: 'lit-kursiv' },
		{ from: 18, to: 22, klasse: 'lit-sup' },
	]);
});

test('litDekorasjoner: inline hoppes over p merke-linjer og sorteres', () => {
	const r = litDekorasjoner('BIBELREF | Jes 61\n**fest**');
	assert.equal(r[0].klasse, 'lit-bibel');
	assert.equal(r[1].klasse, 'lit-fet');
});

test('linje-offsets summerer linjeskift', () => {
	const r = litDekorasjoner('F\u00f8rste linje\nL | andre linje');
	assert.deepEqual(r, [{ from: 13, to: 16, klasse: 'lit-rolle' }]);
});

test('finnMerker er aliasset til litDekorasjoner', () => {
	assert.equal(finnMerker, litDekorasjoner);
});

test('litMerker: ## får md-h2-varianten (paritet med visningens 1.05em)', () => {
	const m = litMerker('# Overskrift\n## Underoverskrift');
	const h1 = m.filter((x) => x.klasse.includes('lit-overskrift') && x.from === 0);
	const h2 = m.filter((x) => x.klasse.includes('lit-overskrift') && x.from === 13);
	assert.ok(h1.length && !h1[0].klasse.includes('md-h2'), 'h1 uten md-h2');
	assert.ok(h2.length && h2[0].klasse.includes('md-h2'), 'h2 med md-h2');
});

test('litHybridMerker WYSIWYG: listeprefiks skjules med chip-erstatning (22.12 — lik rendring aktiv/inaktiv)', () => {
	// '- ' skjules og erstattes av '–'-chipen (samme mønster som de
	// semantiske prefiksene) — rendringen matcher visningen (md-li + '–')
	for (const linje of ['- punkt linje', '* punkt']) {
		const m = litHybridMerker(linje, -1, true);
		assert.ok(m.some((x) => x.klasse === 'lit-skjul' && x.from === 0), 'prefiks skjult for: ' + linje);
		assert.ok(m.some((x) => x.chip === '–'), '–-chip for: ' + linje);
	}
	// '1. punkt' (tallliste) har ingen chip i visningen — ingen skjuling
	const t = litHybridMerker('1. punkt', -1, true);
	assert.equal(t.filter((x) => x.klasse === 'lit-skjul').length, 0, 'tallliste urørt');
	// semantiske prefikser skjules fortsatt (chips erstatter)
	const n = litHybridMerker('@NOTAT klokkeslag', -1, true);
	assert.ok(n.some((x) => x.klasse === 'lit-skjul'), '@NOTAT-prefiks fortsatt skjult');
});
