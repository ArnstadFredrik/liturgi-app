import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sok, sokMedPos, fuzzyScore, sistEtikett, sistKategori, gaTilNeste, gaTilbake } from '../../src/lib/kommandosenter.js';

test('sok: tom s\u00f8kestreng returnerer lista uendret', () => {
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

test('fuzzy: delsekvens trenger ikke være sammenhengende', () => {
	const liste = [{ navn: 'Ny gudstjeneste …', kategori: 'Fil' }];
	// 'nygs' = N-y-g-s i rekkefølge utover ordet
	assert.equal(sok(liste, 'nygs').length, 1);
	assert.equal(sok(liste, 'gny').length, 0); // feil rekkefølge
});

test('fuzzy: ranking — delstreng slår spredt delsekvens', () => {
	const liste = [{ navn: 'Eksport: bytt profil …', kategori: 'Eksport' }, { navn: 'Eksporter til …', kategori: 'Eksport' }];
	// 'eksp': delstreng i begge navn? 'Eksport: ...' har 'eksp', 'Eksporter til' også — ordstart treffer først
	const rekke = sok(liste, 'eksp').map((k) => k.navn);
	assert.equal(rekke[0], 'Eksport: bytt profil …');
	// 'ettt' = delsekvens kun i 'Eksport: bytt profil' (E-t-t-t)
	assert.deepEqual(sok(liste, 'ettt').map((k) => k.navn), ['Eksport: bytt profil …']);
});

test('fuzzy: kategoritreff kan få frem rader navnet ikke matcher', () => {
	const liste = [{ navn: 'Tema', kategori: 'Visning' }];
	assert.deepEqual(sok(liste, 'visn').map((k) => k.navn), ['Tema']);
});

test('sokMedPos: gir tegnindekser for utheving i navnet', () => {
	const r = sokMedPos([{ navn: 'Lagre som …', kategori: 'Fil' }], 'lag')[0];
	assert.deepEqual(r.pos, [0, 1, 2]);
	// bare kategorien treffet → ingen pos i navnet
	const r2 = sokMedPos([{ navn: 'Tema', kategori: 'Visning' }], 'visn')[0];
	assert.equal(r2.pos, null);
	// tom søkestreng: pos null, alle med
	const r3 = sokMedPos([{ navn: 'A', kategori: 'B' }], '')[0];
	assert.equal(r3.pos, null);
});

test('fuzzyScore: sammenhengende tegn poengsætteres høyere enn spredte', () => {
	const samm = fuzzyScore('Sist brukte: fjern fra lista', 'sist');
	const sprd = fuzzyScore('Sist brukte: fjern fra lista', 'slt');
	assert.ok(samm.score > sprd.score);
});
