import { test } from 'node:test';
import assert from 'node:assert/strict';

// localStorage-shim før import
const lagring = new Map();
globalThis.localStorage = {
	getItem: (k) => (lagring.has(k) ? lagring.get(k) : null),
	setItem: (k, v) => lagring.set(k, String(v)),
	removeItem: (k) => lagring.delete(k)
};
const { pushHistorikk, peekHistorikk, popHistorikk, tømHistorikk } = await import('../../src/lib/historikk.svelte.js');

test('historikk: push + peek + pop i omvendt rekkefølge', () => {
	lagring.clear();
	pushHistorikk('a', { navn: 'v1' });
	pushHistorikk('a', { navn: 'v2' });
	assert.equal(peekHistorikk('a')?.navn, 'v2', 'siste snapshot');
	const f1 = popHistorikk('a');
	assert.equal(f1?.navn, 'v2');
	const f2 = popHistorikk('a');
	assert.equal(f2?.navn, 'v1');
	assert.equal(popHistorikk('a'), null);
});

test('historikk: dublett (angre etter gjenoppretting) ignoreres', () => {
	lagring.clear();
	pushHistorikk('a', { navn: 'base' });
	pushHistorikk('a', { navn: 'v1' });
	// gjenopprett v1 igjen (samme objekt) — skal IKKE stable dublett
	assert.equal(pushHistorikk('a', { navn: 'v1' }), false);
	assert.equal(peekHistorikk('a')?.navn, 'v1');
	assert.equal(popHistorikk('a')?.navn, 'v1');
	assert.equal(peekHistorikk('a')?.navn, 'base');
});

test('historikk: ids er uavhengige, tøm fjerner bare én id, maks-begrensning', () => {
	lagring.clear();
	pushHistorikk('a', { navn: 'a1' });
	pushHistorikk('b', { navn: 'b1' });
	tømHistorikk('a');
	assert.equal(peekHistorikk('a'), null);
	assert.equal(peekHistorikk('b')?.navn, 'b1');
	pushHistorikk('c', { i: 0 });
	for (let i = 1; i <= 50; i++) pushHistorikk('c', { i });
	assert.equal(peekHistorikk('c')?.i, 50, 'siste beholdes');
	const resterende = JSON.parse(lagring.get('liturgi-historikk-v1'));
	assert.ok(resterende.length <= 40, 'maks 40 snapshots totalt: ' + resterende.length);
});

test('historikk: __dirty-feltet filtreres ut (proxy-artefakt)', () => {
	lagring.clear();
	pushHistorikk('a', { navn: 'x', __dirty: true });
	const data = popHistorikk('a');
	assert.equal(data.__dirty, undefined);
});

test('historikk: Mac-app (db) — dbSet kalles med historikk-nøkkelen', async () => {
	lagring.clear();
	const dbSkriv = [];
	globalThis.window = { liturgi: { dbSet: (k, v) => dbSkriv.push([k, v]) } };
	try {
		const mod = await import('../../src/lib/historikk.svelte.js?t=' + Date.now());
		mod.pushHistorikk('db1', { navn: 'db-test' });
		assert.ok(dbSkriv.length > 0, 'dbSet ble kalt');
		assert.equal(dbSkriv.at(-1)[0], 'historikk');
		const rad = JSON.parse(dbSkriv.at(-1)[1]);
		assert.ok(rad.some((x) => x.id === 'db1' && x.data?.navn === 'db-test'));
	} finally { delete globalThis.window; }
});
