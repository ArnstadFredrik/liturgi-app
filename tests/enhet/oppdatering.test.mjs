import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseSemver, erNyere, APP_VERSJON } from '../../src/lib/oppdatering.js';

describe('oppdateringssjekk', () => {
	it('parseSemver tolker tagger med og uten v', () => {
		assert.deepEqual(parseSemver('v0.0.10'), [0, 0, 10]);
		assert.deepEqual(parseSemver('0.1.2'), [0, 1, 2]);
		assert.equal(parseSemver('unnamed'), null);
		assert.equal(parseSemver(''), null);
	});

	it('erNyere sammenligner semver riktig', () => {
		assert.equal(erNyere([0, 0, 10], [0, 0, 8]), true);
		assert.equal(erNyere([0, 1, 0], [0, 0, 99]), true);
		assert.equal(erNyere([1, 0, 0], [0, 9, 9]), true);
		assert.equal(erNyere([0, 0, 8], [0, 0, 8]), false);
		assert.equal(erNyere([0, 0, 7], [0, 0, 8]), false);
	});

	it('APP_VERSJON er satt (injisert av vite / fallback i enhetstest)', () => {
		// enhetstesten kjører uten vite-define: fallbacken '0.0.0' er gyldig,
		// men hvis define-en finnes m\u00e5 det v\u00e6re en semver-streng
		assert.match(APP_VERSJON, /^(\d+\.\d+\.\d+|0\.0\.0)$/);
	});

	it('lokal bygg med samme versjon er ikke utdatert', () => {
		// «Versjon 0.0.8 · bygg 20261217.0713» — byggnummeret er irrelevante
		// for sjekken: sammenligningen ser kun p\u00e5 semver-delen
		const egen = parseSemver('0.0.8');
		assert.equal(erNyere(parseSemver('v0.0.8'), egen), false);
	});
});
