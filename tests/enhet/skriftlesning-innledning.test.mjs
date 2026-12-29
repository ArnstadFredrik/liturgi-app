import { test } from 'node:test';
import assert from 'node:assert/strict';
import { oppdaterSkriftlesningInnledning, SKRIFTLESNING_INTRO_DYN } from '../../src/lib/lit.js';

const tgI = {
	id: 'gf-tg-tekstgruppe-i',
	heading: 'Tekstgruppe I',
	alts: [
		{ label: 'A — Job 19,25-27a.[27b]', text: 'Jeg vet at min gjenløser lever.\nBIBELREF | Job 19,25-27a.[27b]' },
		{ label: 'B — Sal 23', text: 'Herren er min hyrde.\nBIBELREF | Sal 23' },
	],
	selAlt: 0
};

test('tekstgruppe: dynamisk innledning opprettes ut fra valgt alts BIBELREF', () => {
	const it = structuredClone(tgI);
	assert.equal(oppdaterSkriftlesningInnledning(it), 1);
	assert.equal(it.introAlts.length, 1);
	assert.equal(it.introAlts[0].dyn, SKRIFTLESNING_INTRO_DYN);
	assert.equal(it.introAlts[0].text, '{{r}}L |{{/r}} Det står skrevet i Job, kapittel 19:');
	assert.equal(it.selIntro, 0);
});

test('tekstgruppe: bytte av alternativ BYTTER UT innholdet (samme dyn-id, aldri nye)', () => {
	const it = structuredClone(tgI);
	oppdaterSkriftlesningInnledning(it);
	it.selAlt = 1; // Sal 23
	oppdaterSkriftlesningInnledning(it);
	assert.equal(it.introAlts.length, 1);
	assert.equal(it.introAlts[0].text, '{{r}}L |{{/r}} Det står skrevet i Salmenes bok, kapittel 23:');
});

test('tekstgruppe: manuell innledning beholdes ved siden av, dyn-innledningen settes aktivt', () => {
	const it = structuredClone(tgI);
	it.introAlts = [{ label: 'Egen', text: '{{r}}L |{{/r}} La oss høre.' }];
	it.selIntro = 0;
	oppdaterSkriftlesningInnledning(it);
	assert.equal(it.introAlts.length, 2);
	assert.equal(it.introAlts[0].dyn, SKRIFTLESNING_INTRO_DYN);
	assert.equal(it.selIntro, 0); // dyn-innledningen aktiv
});

test("'Teksgruppe'-stavemåten (eldre konverterte dokumenter) fanges også (26.12)", () => {
	const it = structuredClone(tgI);
	it.heading = 'Teksgruppe I';
	assert.equal(oppdaterSkriftlesningInnledning(it), 1);
	assert.equal(it.introAlts[0].text, '{{r}}L |{{/r}} Det står skrevet i Job, kapittel 19:');
});

test('ikke-tekstgruppe-ledd røres ikke; manglende BIBELREF gir ingenting', () => {
	const annen = { heading: 'Inngangssalme', alts: [{ text: 'x\nBIBELREF | Sal 23' }], selAlt: 0 };
	assert.equal(oppdaterSkriftlesningInnledning(annen), 0);
	const utenRef = { heading: 'Tekstgruppe II', alts: [{ text: 'ingen referanse her' }], selAlt: 0 };
	assert.equal(oppdaterSkriftlesningInnledning(utenRef), 0);
});
