import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dagForTjeneste, kirkeaarDager, forbRekkeForDag } from '../../src/lib/kirkeaar.js';

test('dagForTjeneste: manuelt valgt kirkeårsdag vinner over datoens nærmeste dag', () => {
	// 18. des 2026 peker normalt på 4. søndag i advent, men tjenesten er
	// manuelt satt til Julaften (for å bruke dens evangelietekst)
	const svc = { date: '2026-12-18', kirkeaar: { name: 'Julaften' } };
	const k = dagForTjeneste(svc);
	assert.equal(k?.name, 'Julaften');
	assert.ok(k?.day?.id, 'dagen skal ha day-referanser (til hentTekster)');
	assert.equal(k?.day?.years, '2026-2027');
	assert.ok(k?.L1 || k?.E, 'dagen skal ha tekstepreferanser');
});

test('dagForTjeneste: uten manuelt valg gir datoens nærmeste dag (uendret)', () => {
	const k = dagForTjeneste({ date: '2026-12-18' });
	assert.equal(k?.name, '4. Søndag i Advent');
});

test('dagForTjeneste: Julaften ligger i samme kirkeår som 18. des', () => {
	const dager = kirkeaarDager('2026-12-18');
	assert.ok(dager.some((d) => d.name === 'Julaften'), 'Julaften finnes i kirkeåret');
});

test('dagForTjeneste: manuell dag som ikke finnes i kirkeåret - datoens dag brukes', () => {
	// navn som ikke kan matches (lesbar skrivefelle-vakt: alltid runtime-bygde navn)
	const svc = { date: '2026-12-18', kirkeaar: { name: 'Nonsensdag' } };
	const k = dagForTjeneste(svc);
	assert.equal(k?.name, '4. Søndag i Advent');
});

test('forbRekkeForDag: Julaften (alternativ dag, rekke F) ligger i nærmeste hovedrekkers mappe', () => {
	const dager = kirkeaarDager('2026-12-18');
	const jul = dager.find((d) => d.name === 'Julaften');
	assert.ok(jul, 'sanity: Julaften i listen');
	const rekke = forbRekkeForDag(jul, dager);
	assert.ok(['Første', 'Andre', 'Tredje'].includes(rekke), 'rekke: ' + rekke);
});
