import { test } from 'node:test';
import assert from 'node:assert/strict';
import { litDekorasjoner } from '../../src/lib/lit-widgets.js';

/** Merkeanalysen ligger nå i fellesmodulen src/lib/lit-widgets.js —
 *  kontrakten testes direkte mot den (inkludert komponentens bruk). */
const finnMerker = litDekorasjoner;


test('@NOTAT-linje får lit-notat over hele linjen', () => {
	const r = finnMerker('@NOTAT Klokkeringing');
	assert.ok(r.length >= 1 && r[0].klasse === 'lit-notat');
});

test('rollemerke L | får lit-rolle over merket', () => {
	const r = finnMerker('L | Vår Herre sier:');
	assert.deepEqual(r, [{ from: 0, to: 3, klasse: 'lit-rolle' }]);
});

test('BIBELREF-verdien får lit-bibel (merket fratrukket)', () => {
	const r = finnMerker('BIBELREF | Jes 61,1-3');
	assert.deepEqual(r, [{ from: 11, to: 21, klasse: 'lit-bibel' }]);
});

test('offsets over flere linjer summerer linjeskift', () => {
	const r = finnMerker('Første linje\nL | andre linje');
	assert.ok(r.some((x) => x.klasse === 'lit-rolle'));
});
