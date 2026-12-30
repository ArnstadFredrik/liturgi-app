import { test } from 'node:test';
import assert from 'node:assert/strict';

const lagring = new Map();
globalThis.localStorage = {
	getItem: (k) => (lagring.has(k) ? lagring.get(k) : null),
	setItem: (k, v) => lagring.set(k, String(v)),
	removeItem: (k) => lagring.delete(k)
};
const { forberedAngre, angrePlan, flettHistorikk, pushHistorikk, peekHistorikk, popHistorikk } = await import('../../src/lib/historikk.svelte.js');

test('forberedAngre: pop FØRST — forrige er tilstanden før siste endring', () => {
	lagring.clear();
	pushHistorikk('k', { v: 1 });
	pushHistorikk('k', { v: 2 });
	pushHistorikk('k', { v: 3 });
	const { nyeste, forrige } = forberedAngre(popHistorikk, peekHistorikk, 'k');
	assert.equal(nyeste?.v, 3, 'nyeste = siste endring');
	assert.equal(forrige?.v, 2, 'forrige = tilstanden før siste endring');
});

test('angrePlan: tom stack -> tom + tilbakelegg', () => {
	const plan = angrePlan({ v: 3 }, null, [], {});
	assert.equal(plan.tom, true);
	assert.equal(plan.tilbake?.v, 3);
});

test('angrePlan: tjeneste i services -> erstatt på indeks', () => {
	const a = { navn: 'gammel' }, b = { navn: 'annet' };
	const plan = angrePlan({ navn: 'nyeste' }, { navn: 'forrige' }, [a, b], a);
	assert.equal(plan.tom, false);
	assert.equal(plan.inPlace, false);
	assert.equal(plan.idx, 0);
	assert.equal(plan.tilstand?.navn, 'forrige');
});

test('angrePlan: fil-tjeneste (ikke i services) -> in-place-erstattning', () => {
	const fil = { navn: 'gammel', filePath: '/x/yo.liturgi' };
	const plan = angrePlan({ v: 3 }, { navn: 'forrige' }, [ { navn: 'annen' } ], fil);
	assert.equal(plan.tom, false);
	assert.equal(plan.inPlace, true);
	assert.equal(plan.tilstand?.navn, 'forrige');
});

test('flettHistorikk: union, sortert på tid, trimmet til maks, dubletter fjernet', () => {
	const a = [
		{ id: 'x', tid: 100, data: { v: 1 } },
		{ id: 'x', tid: 300, data: { v: 3 } }
	];
	const b = [
		{ id: 'x', tid: 200, data: { v: 2 } },
		{ id: 'x', tid: 300, data: { v: 3 } }, // dublett
		{ id: 'y', tid: 50, data: { v: 0 } }
	];
	const flettet = flettHistorikk(a, b, 3);
	assert.deepEqual(flettet.map((x) => x.tid), [100, 200, 300], 'sortert, dublett fjernet, eldre enn maks kastet');
});
