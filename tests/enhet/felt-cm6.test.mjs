import { test } from 'node:test';
import assert from 'node:assert/strict';
import { litHybridMerker, FELT_RE } from '../../src/lib/lit-widgets.js';
import { litHtml } from '../../src/lib/lit.js';

const TEKST = 'Velkommen til {{felt:avdøde}} sin gravferd.';

test('cm6 wysiwyg: felt-token skjules og erstattes av chip med feltnavnet (26.12)', () => {
	const merker = litHybridMerker(TEKST, -1, true);
	const skjul = merker.filter((m) => m.klasse === 'lit-skjul' && m.chip);
	assert.equal(skjul.length, 1, 'ett token: ' + JSON.stringify(merker));
	assert.equal(skjul[0].chip, 'avdøde');
	assert.equal(skjul[0].cklasse, 'lit-felt');
	const fra = TEKST.indexOf('{{'), til = TEKST.indexOf('}}') + 2;
	assert.equal(skjul[0].from, fra);
	assert.equal(skjul[0].to, til);
});

test('cm6 hybrid (utenChips): felt-token er synlig lit-felt-pill, aldri bar skjul (KRAV 21.12)', () => {
	const merker = litHybridMerker(TEKST, -1, false, null, true);
	const skjul = merker.filter((m) => m.klasse === 'lit-skjul');
	assert.equal(skjul.length, 0, 'ingen bar skjul: ' + JSON.stringify(merker));
	const pill = merker.find((m) => m.klasse === 'lit-felt');
	assert.ok(pill, 'lit-felt-pill');
	assert.equal(pill.from, TEKST.indexOf('{{'));
});

test('cm6 hybrid: felt-token på markørlinjen vises rå (cm-md-revealed)', () => {
	// hybrid kaller alltid med aktivLinje -1 — reveal-sonene styrer avsløringen
	const merker = litHybridMerker(TEKST, -1, false, [{ from: 0, to: TEKST.length }], true);
	const revealed = merker.find((m) => m.klasse === 'cm-md-revealed');
	assert.ok(revealed, 'reveal-sonen avslører tokenet');
	assert.equal(merker.some((m) => m.klasse === 'lit-felt'), false, 'ingen pill samtidig med reveal');
});

test('visning (litHtml): felt-token rendres som .felt-token-span', () => {
	const html = litHtml(TEKST);
	assert.ok(html.includes('<span class="felt-token">avdøde</span>'), html);
	assert.ok(!html.includes('{{felt:'), 'rå token borte: ' + html);
});

test('visning: felt-token inni rollemerke og refreng overlever mdInline-passet', () => {
	const html = litHtml('{{r}}L |{{/r}} Det står skrevet i {{felt:kapittel}}:\n{{refreng}}\nFor {{felt:navn}}\n{{/refreng}}');
	assert.equal((html.match(/class="felt-token"/g) ?? []).length, 2, html);
});

test('FELT_RE: navn uten krøller/rør/klammer — paritet lit-widgets ↔ lit.js', () => {
	assert.equal('{{felt:a|b}}'.match(FELT_RE), null);
	assert.equal('{{felt:a{{b}}'.match(FELT_RE), null);
	const m = FELT_RE.exec('{{felt:avdøde}}');
	assert.equal(m[1], 'avdøde');
	FELT_RE.lastIndex = 0;
});
