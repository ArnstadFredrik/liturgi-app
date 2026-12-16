import { test } from 'node:test';
import assert from 'node:assert/strict';
import { salmeTittelLik, datoTekst } from '../../src/lib/lit.js';

test('salmeTittelLik: tittelsøk i biblioteket — «ganske godt»-empare', () => {
	// eksakt etter normalisering
	assert.equal(salmeTittelLik('Deilig er jorden', 'deilig  er jorden.'), true);
	// den ene inneholder den andre (minst 5 tegn)
	assert.equal(salmeTittelLik('Vær meg nær', 'Vær meg nær, å Gud'), true);
	assert.equal(salmeTittelLik('Kum ba yah', 'Kum ba yah, my Lord'), true);
	// for kort / ingen overlap
	assert.equal(salmeTittelLik('Amen', 'Amen, amen.'), false); // 4 tegn < 5
	assert.equal(salmeTittelLik('Tenn lys', 'Et barn er født i Betlehem'), false);
	// tomme titler
	assert.equal(salmeTittelLik('', 'noe'), false);
});

test('datoTekst: nb-NO lang dato, tidssone-sikker, tom for tomt', () => {
	const t = datoTekst('2026-12-20');
	assert.ok(/søndag/.test(t), 'ukedag med: ' + t);
	assert.ok(/20\. desember 2026/.test(t), 'lang dato: ' + t);
	assert.equal(datoTekst(''), '');
	assert.equal(datoTekst(null), '');
});
