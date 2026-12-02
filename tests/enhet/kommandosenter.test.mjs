import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sok, sistEtikett, sistKategori, gaTilNeste, gaTilbake } from '../../src/lib/kommandosenter.js';

test('sok: tom s\u00f8ke\u00e5estring returnerer lista uendret', () => {
	const liste = [{ navn: 'Lagre', kategori: 'Fil' }, { navn: 'Tema', kategori: 'Visning' }];
	assert.deepEqual(sok(liste, '   '), liste);
});

test('sok: delstreng i navn, uf\u00f8lsom for store/sm\u00e5 bokstaver', () => {
	const liste = [{ navn: 'Ny gudstjeneste \u2026', kategori: 'Fil' }, { navn: 'Eksport', kategori: 'Gudstjeneste' }];
	assert.equal(sok(liste, 'GUDS').length, 2);
	assert.equal(sok(liste, 'eksp').length, 1);
});

test('sok: treffer ogs\u00e5 kategorien', () => {
	const liste = [{ navn: 'Tema', kategori: 'Visning' }, { navn: 'Lagre', kategori: 'Fil' }];
	assert.deepEqual(sok(liste, 'visning').map((k) => k.navn), ['Tema']);
});

test('sistEtikett: foretrekker name, faller tilbake p\u00e5 filnavn fra path', () => {
	assert.equal(sistEtikett({ name: 'Gyland - Skolegudstjeneste', path: '/tmp/x.liturgi' }), 'Gyland - Skolegudstjeneste');
	assert.equal(sistEtikett({ path: '/home/u/Gudstjeneste 19. desember.liturgi' }), 'Gudstjeneste 19. desember.liturgi');
	assert.equal(sistEtikett(null), '');
});

test('sistKategori: kirke\u00e5r og dato samlet, tomme felt hoppes over', () => {
	assert.equal(sistKategori({ kirkeaar: 'Julaften', date: '2026-12-18' }), 'Julaften 2026-12-18');
	assert.equal(sistKategori({ date: '2026-12-18' }), '2026-12-18');
	assert.equal(sistKategori({}), '');
});

test('niv\u00e5-stack: push/pop originale', () => {
	const stak = [{ navn: 'Fil', items: [1] }];
	const neste = gaTilNeste(stak, { navn: '\u00c5pne sist brukte \u2026' }, [2]);
	assert.equal(neste.length, 2);
	assert.equal(neste[1].navn, '\u00c5pne sist brukte \u2026');
	assert.deepEqual(gaTilbake(neste), stak); // pop gir innholdet tilbake
	assert.equal(gaTilbake([]).length, 0);
});
