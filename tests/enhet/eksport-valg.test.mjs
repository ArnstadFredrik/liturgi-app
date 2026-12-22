import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tilKode, lesKode, standardFor, kodeFor, skrivKode, nesteKode, erPreken, speilInnhold } from '../../src/lib/eksport-valg.js';
import { buildOutline } from '../../src/lib/export.js';

const preken = { id: 'p1', heading: 'Preken', type: 'tekst', text: 'A | Lang tale{{r}}M |{{/r}}' };
const salme = { id: 's1', heading: 'Inngangssalme', type: 'salme' };

test('tilKode mapper tri-state riktig (gamle booler beholder betydningen)', () => {
	assert.equal(tilKode(true), 'alt');
	assert.equal(tilKode('hode'), 'hode');
	assert.equal(tilKode(false), 'borte');
	assert.equal(tilKode(0), 'borte');
});

test('standardFor: Medarbeider gir preken kun overskrift, andre alt', () => {
	assert.equal(standardFor('Medarbeider', preken), 'hode'); // brukerens ønske: hode, ikke helt borte
	assert.equal(standardFor('Medarbeider', salme), true);
	// 22.12: salmer er ALLTID i fulltekst — også med 'tale'/'andakt' i tittelen
	const salmeEtterTalen = { id: 's2', heading: 'Sang etter talen', type: 'salme', text: '1 Verdensånd…' };
	assert.equal(standardFor('Medarbeider', salmeEtterTalen), true);
	const andaktsSang = { id: 's3', heading: 'Andaktssang', type: 'salme' };
	assert.equal(standardFor('Medarbeider', andaktsSang), true);
	assert.equal(standardFor('Prest', preken), true);
	// Menighet: ledd uten A/M-rolle i teksten er borte (uendret)
	assert.equal(standardFor('Menighet', { id: 'x', heading: 'Notis', type: 'tekst', text: 'bare notis' }), false);
	assert.equal(standardFor('Menighet', salme), true);
});

test('kodeFor: eksplisitt verdi vinner over standard, fravarende gir standard', () => {
	assert.equal(kodeFor({ p1: false }, 'Medarbeider', preken), 'borte');
	assert.equal(kodeFor({ p1: true }, 'Medarbeider', preken), 'alt');
	assert.equal(kodeFor({ p1: 'hode' }, 'Prest', preken), 'hode');
	assert.equal(kodeFor({}, 'Medarbeider', preken), 'hode'); // standard
	assert.equal(kodeFor(undefined, 'Medarbeider', preken), 'hode');
});

test('lesKode skiller eksplisitt fra fraværende', () => {
	assert.equal(lesKode({ p1: 'hode' }, preken), 'hode');
	assert.equal(lesKode({ p1: false }, preken), 'borte');
	assert.equal(lesKode({}, preken), undefined);
});

test('skrivKode: tre tilstander + "standard" fjerner eksplisitt valg', () => {
	const v = {};
	skrivKode(v, preken, 'hode'); assert.deepEqual(v, { p1: 'hode' });
	skrivKode(v, preken, 'borte'); assert.deepEqual(v, { p1: false });
	skrivKode(v, preken, 'alt'); assert.deepEqual(v, { p1: true });
	skrivKode(v, preken, 'standard'); assert.deepEqual(v, {});
	skrivKode(v, preken, null); assert.deepEqual(v, {});
});

test('nesteKode sykler alt -> hode -> borte -> alt', () => {
	assert.equal(nesteKode('alt'), 'hode');
	assert.equal(nesteKode('hode'), 'borte');
	assert.equal(nesteKode('borte'), 'alt');
});

test('speilInnhold: innhold tatt bort («alt») vises som hode, ellers uendret', () => {
	assert.equal(speilInnhold('alt', true), 'alt');
	assert.equal(speilInnhold('alt', false), 'hode'); // «Innhold uten»/bibelref: bare overskriften kommer ut
	assert.equal(speilInnhold('hode', true), 'hode');
	assert.equal(speilInnhold('hode', false), 'hode');
	assert.equal(speilInnhold('borte', true), 'borte');
	assert.equal(speilInnhold('borte', false), 'borte');
});

test('erPreken fanger varianter i malene', () => {
	assert.ok(erPreken({ heading: 'Preken' }));
	assert.ok(erPreken({ heading: 'Andakt fra Kirken i Kristiansand' }));
	assert.ok(!erPreken({ heading: 'Bibellesning' }));
});

test('kun-overskrift-ledd: overskrift med, innhold uten, i Word-utkastet (Tri-state motoren)', () => {
	const svc = { name: 'T', sections: [{ title: 'I. Samling', items: [
		{ id: 'p1', heading: 'Preken', type: 'tekst', text: 'Lang tale om noe', enabled: true, __visOverskrift: true, __visInnhold: false },
	]}]};
	const ut = buildOutline(svc);
	assert.ok(ut.some((u) => u.text === 'Preken'), 'overskriften skal være med');
	assert.ok(!ut.some((u) => (u.text ?? '').includes('Lang tale')), 'innholdet skal ikke være med');
});
