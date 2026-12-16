import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sifferKolonner, SIFFER_REKKE } from '../../src/lib/rolltall.js';

test('sifferKolonner: vanlig tall deles i sifferkolonner', () => {
	assert.deepEqual(sifferKolonner(45), [
		{ type: 'siffer', verdi: 4 },
		{ type: 'siffer', verdi: 5 },
	]);
});

test('sifferKolonner: tom/ugyldig inngang gir 0', () => {
	assert.deepEqual(sifferKolonner(''), [{ type: 'siffer', verdi: 0 }]);
	assert.deepEqual(sifferKolonner(undefined), [{ type: 'siffer', verdi: 0 }]);
	assert.deepEqual(sifferKolonner(null), [{ type: 'siffer', verdi: 0 }]);
});

test('sifferKolonner: ikke-sifre passeres urørt som tegn', () => {
	assert.deepEqual(sifferKolonner('1,5'), [
		{ type: 'siffer', verdi: 1 },
		{ type: 'tegn', ch: ',' },
		{ type: 'siffer', verdi: 5 },
	]);
	assert.deepEqual(sifferKolonner('3 min'), [
		{ type: 'siffer', verdi: 3 },
		{ type: 'tegn', ch: ' ' },
		{ type: 'tegn', ch: 'm' },
		{ type: 'tegn', ch: 'i' },
		{ type: 'tegn', ch: 'n' },
	]);
});

test('sifferKolonner: alle sifferverdier ligger i 0-9', () => {
	for (let t = 0; t <= 999; t++) {
		for (const kol of sifferKolonner(t)) {
			if (kol.type === 'siffer') assert.ok(kol.verdi >= 0 && kol.verdi <= 9);
		}
	}
});

test('SIFFER_REKKE er komplet 0-9-stabel for rullekolonnen', () => {
	assert.equal(SIFFER_REKKE.length, 10);
	assert.deepEqual(SIFFER_REKKE, ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
});
