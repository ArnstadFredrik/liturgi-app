import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mdRails } from '../../src/lib/lit-widgets.js';

const spans = (tekst) => mdRails(tekst).map((s) => ({ fra: s.fra, til: s.til, indre: tekst.slice(s.indreFra, s.indreTil), type: s.type }));

test('mdRails: fet, kursiv og hevet dekkes med indre-omr\u00e5de', () => {
	const t = 'A **fet** og *kursiv* og ^{hevet}.';
	const s = spans(t);
	assert.deepEqual(s, [
		{ fra: 2, til: 9, indre: 'fet', type: '**' },
		{ fra: 13, til: 21, indre: 'kursiv', type: '*' },
		{ fra: 25, til: 33, indre: 'hevet', type: '^{' },
	]);
});

test('mdRails: kursiv etter fet (m\u00e5 ikke f\u00e5 for-tegnet fra **)', () => {
	// '**fett** og *kursiv*' — kursivens for-tegn er space
	const s = spans('**fett** og *kursiv*');
	assert.equal(s.length, 2);
	assert.equal(s[0].type, '**');
	assert.equal(s[1].type, '*');
	assert.equal(s[1].indre, 'kursiv');
});

test('mdRails: flere linjer — posisjonene er doc-koordinerte', () => {
	const t = '*f\u00f8rste*\nplain\n**andre**';
	const s = mdRails(t);
	assert.equal(s.length, 2);
	assert.equal(t.slice(s[0].indreFra, s[0].indreTil), 'f\u00f8rste');
	assert.equal(s[0].fra, 0);
	assert.equal(t.slice(s[1].indreFra, s[1].indreTil), 'andre');
	assert.equal(t.slice(s[1].fra, s[1].til), '**andre**');
});

test('mdRails: enslig * inne i en tekst forhindrer ytre fet (samme regel som mdInline)', () => {
	// '**…*…**' matcher aldri som fet ([^*]+-innhold) — den indre *…*-matchen
	// er det eneste span-et
	const s = spans('**fet med *stjerne* inni**');
	assert.equal(s.length, 1);
	assert.equal(s[0].type, '*');
	assert.equal(s[0].indre, 'stjerne');
});

test('mdRails: enslig * er ikke kursiv, og ** er ikke fet (tom indre)', () => {
	assert.deepEqual(spans('et * tegn'), []);
	assert.deepEqual(spans('tva stjerner ** her'), []);
});

test("mdRails: regresjon — '*tekst* mer' finner kursiv-span som slutter før \" mer\"", () => {
	// fusjonskanten: span-et (0,7) slutter der " mer" begynner
	const s = spans('*tekst* mer');
	assert.deepEqual(s, [{ fra: 0, til: 7, indre: 'tekst', type: '*' }]);
});

test('mdRails: kursiv inni rolle-tekst — wrapper er skjul, ikke md (spans uavhengig)', () => {
	const t = '{{r}}ML |{{/r}} *englene synger*';
	const s = spans(t);
	assert.equal(s.length, 1);
	assert.equal(s[0].indre, 'englene synger');
});
