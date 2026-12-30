import { test } from 'node:test';
import assert from 'node:assert/strict';
import { litHybridMerker, FELT_RE } from '../../src/lib/lit-widgets.js';
import { litHtml } from '../../src/lib/lit.js';

const TEKST = 'Velkommen til {{felt:avdøde}} sin gravferd.';

test('cm6 wysiwyg: chipen viser FELTETS INNHOLD, ikke variabelnavnet (26.12)', () => {
	const merker = litHybridMerker(TEKST, -1, true, null, false, { 'avdøde': 'Nils Nilsen' });
	const skjul = merker.filter((m) => m.klasse === 'lit-skjul' && m.chip);
	assert.equal(skjul.length, 1, 'ett token: ' + JSON.stringify(merker));
	assert.equal(skjul[0].chip, 'Nils Nilsen', 'innholdet i pillen');
	assert.equal(skjul[0].cklasse, 'lit-felt', 'fylt felt: ingen tom-klasse');
	assert.ok(skjul[0].tittel.includes('avdøde'), 'tittelen viser variabelnavnet');
	const fra = TEKST.indexOf('{{'), til = TEKST.indexOf('}}') + 2;
	assert.equal(skjul[0].from, fra);
	assert.equal(skjul[0].to, til);
});

test('cm6: ufylt felt viser navnet med lit-felt-tom (demmet)', () => {
	const merker = litHybridMerker(TEKST, -1, true, null, false, {});
	const skjul = merker.find((m) => m.klasse === 'lit-skjul' && m.chip);
	assert.equal(skjul.chip, 'avdøde', 'navnet som plassholder');
	assert.ok(skjul.cklasse.includes('lit-felt-tom'), 'tom-klasse: ' + skjul.cklasse);
	assert.ok(skjul.tittel.includes('ikke fylt ut'));
});

test('cm6 hybrid (utenChips): felt-token erstattes av innholds-chip, aldri bar skjul (KRAV 21.12)', () => {
	// chipen ER innholdet i hybrid også (utenChips dropper bare BADGES) —
	// uten erstatning ville tokenet forsvunnet helt
	const merker = litHybridMerker(TEKST, -1, false, null, true, { 'avdøde': 'Nils Nilsen' });
	const skjul = merker.filter((m) => m.klasse === 'lit-skjul' && m.chip);
	assert.equal(skjul.length, 1, 'chip-erstatning: ' + JSON.stringify(merker));
	assert.equal(skjul[0].chip, 'Nils Nilsen');
});

test('cm6 hybrid: felt-token på markørlinjen vises rå (cm-md-revealed)', () => {
	// hybrid kaller alltid med aktivLinje -1 — reveal-sonene styrer avsløringen
	const merker = litHybridMerker(TEKST, -1, false, [{ from: 0, to: TEKST.length }], true);
	const revealed = merker.find((m) => m.klasse === 'cm-md-revealed');
	assert.ok(revealed, 'reveal-sonen avslører tokenet');
	assert.equal(merker.some((m) => m.klasse === 'lit-felt'), false, 'ingen pill samtidig med reveal');
});

test('visning (litHtml): pillen viser innholdet når felter er oppgitt', () => {
	const html = litHtml(TEKST, { 'avdøde': 'Nils Nilsen' });
	assert.ok(html.includes('>Nils Nilsen</span>'), html);
	assert.ok(html.includes('title="{{felt:avdøde}}"'), 'tittel med tokenet');
	const tom = litHtml(TEKST);
	assert.ok(tom.includes('felt-token-tom') && tom.includes('>avdøde</span>'), tom);
	assert.ok(!litHtml(TEKST, { 'avdøde': 'Nils Nilsen' }).includes('felt-token-tom'), 'fylt: ingen tom-klasse');
});

test('visning: felt-token inni rollemerke og refreng overlever mdInline-passet', () => {
	const html = litHtml('{{r}}L |{{/r}} Det står skrevet i {{felt:kapittel}}:\n{{refreng}}\nFor {{felt:navn}}\n{{/refreng}}');
	assert.equal((html.match(/class="felt-token/g) ?? []).length, 2, html);
});

test('FELT_RE: navn uten krøller/rør/klammer — paritet lit-widgets ↔ lit.js', () => {
	assert.equal('{{felt:a|b}}'.match(FELT_RE), null);
	assert.equal('{{felt:a{{b}}'.match(FELT_RE), null);
	const m = FELT_RE.exec('{{felt:avdøde}}');
	assert.equal(m[1], 'avdøde');
	FELT_RE.lastIndex = 0;
});
