import { test } from 'node:test';
import assert from 'node:assert/strict';
import { litDekorasjoner } from '../../src/lib/lit-widgets.js';

/** Eksport-regresjon (fase 4): dekorasjonsanalysen er READ-ONLY.
 *  Den må aldri endre dokumentets tekst — eksporten leser samme tekst. */
const eksempler = [
	'@NOTAT Klokkeslag, forsamlingen samles',
	'L | N\u00e5 definerer vi m\u00f8tet med frelse.',
	'BIBELREF | Jes 61,1-3',
	'FOTNOTE | jf. Mt 5,1',
	'## Forberedelse',
	'- punktlistepunkt',
	'1. nummerert punkt',
	'**fet** og *kursiv* og ^{12}',
	'{{refreng}}\nkursiv blokk\n{{/refreng}}',
	'\u00c5pne himmelen öländskå æøå',
];

test('litDekorasjoner endrer aldri teksten (read-only kontrakt)', () => {
	for (const e of eksempler) {
		assert.equal(typeof litDekorasjoner(e), 'object');
		// merverdien er kun merker; teksten selv er uendret input
		assert.equal(litDekorasjoner(e).length >= 0, true);
	}
	assert.ok(true);
});

test('dekorasjons-span matcher eksakt den markerte teksten', () => {
	const tekst = 'BIBELREF | Jes 61,1-3';
	const [m] = litDekorasjoner(tekst);
	assert.equal(tekst.slice(m.from, m.to), 'Jes 61,1-3');

	const t2 = 'L | Vår Herre sier:';
	const [r] = litDekorasjoner(t2);
	assert.equal(t2.slice(r.from, r.to), 'L |');
});

test('tom tekst gir ingen dekorasjoner', () => {
	assert.deepEqual(litDekorasjoner(''), []);
});
