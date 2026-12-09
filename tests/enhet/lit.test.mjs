import { test } from 'node:test';
import assert from 'node:assert/strict';
import { salmeTittelLik } from '../../src/lib/lit.js';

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
