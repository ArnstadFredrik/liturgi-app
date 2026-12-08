import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// egen throwaway-db for testen
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liturgi-salme-cache-'));
process.env.LITURGI_DB_DIR = dir;
const { cacheNoekkel, gyldighet, registrerBruk, cacheTekst, cacheTreff, gyldigTreff, lesCache, lesBruk, erLiteBrukt, ryddCache } =
	await import('../../electron/salme-cache.cjs');
const { dbSet } = await import('../../electron/db.cjs');
const nDager = (dager) => {
	const d = new Date(Date.now() - dager * 24 * 60 * 60 * 1000);
	const pad = (x) => String(x).padStart(2, '0');
	return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
};
const datoFor = nDager;

const valgt = {
	title: 'Herren er min hyrde', title2: '', tekst: 'T: Noen', melodi: 'M: Noen',
	rettighet: 'TONO', mediaid: 12345
};

test('cacheNoekkel: nummer fregr tittel og er stabil', () => {
	assert.equal(cacheNoekkel({ nr: ' 280 ', tittel: 'Noe' }), 'nr:280');
	assert.equal(cacheNoekkel({ tittel: '  Min  Salme ' }), 't:min salme');
});

test('cacheTreff: cachen gjelder i ubestemt tid', () => {
	// gamle hentinger forblir gyldige (ryddes frst nr de er lite brukt i 3 mnd)
	cacheTekst({ nr: '280' }, valgt, 'TEKST');
	assert.ok(cacheTreff({ nr: '280' }), 'treff uansett alder');
	assert.ok(cacheTreff({ nr: 'ikke-cachet' }) === null, 'ingen treff');
});

test('gyldighet: gudstjenestedato + dagen', () => {
	assert.equal(gyldighet('2026-11-29'), '2026-11-29');
	// tommel: gyldigheten er ikke fr datoen
	const g = gyldighet('');
	assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(g));
});

test('registrerBruk: antall telles, ofte brukte (3+) flagges', () => {
	const q = { nr: '999' };
	const n = (dager) => {
		const d = new Date(Date.now() - dager * 24 * 60 * 60 * 1000);
		const pad = (x) => String(x).padStart(2, '0');
		return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
	};
	assert.equal(registrerBruk(q, n(80)), false, 'frste gang');
	assert.equal(registrerBruk(q, n(50)), false, 'andre gang');
	assert.equal(registrerBruk(q, n(10)), true, 'tredje gang i 3 mnd = ofte');
	const b = lesBruk()['nr:999'];
	assert.equal(b.antall, 3);
});

test('rydding: lite brukte salmer fjernes etter 3 mnd, brukte beholdes', () => {
	// lite brukt: cachet for lenge siden, ingen bruk de siste 3 mnd
	cacheTekst({ nr: '997' }, valgt, 'GAMMEL');
	const c0 = lesCache();
	c0['nr:997'].hentet = '2020-01-01'; // simulr gammel
	dbSet('salmeCache', c0);
	ryddCache();
	assert.equal(lesCache()['nr:997'], undefined, 'lite brukt og gammel => ryddet');
	// nylig brukt med gammel hentet beholdes
	cacheTekst({ nr: '995' }, valgt, 'BRUKT');
	const c1 = lesCache();
	c1['nr:995'].hentet = '2020-01-01';
	dbSet('salmeCache', c1);
	registrerBruk({ nr: '995' }, datoFor(5)); // brukt for 5 dager siden
	ryddCache();
	assert.ok(lesCache()['nr:995'], 'nylig brukt beholdes');
});

test('erLiteBrukt: uten bruk = lite brukt, med ny bruk = ikke', () => {
	assert.equal(erLiteBrukt(null), true);
	assert.equal(erLiteBrukt({ datoer: [], sist: '' }), true);
	assert.equal(erLiteBrukt({ datoer: [datoFor(5)], sist: datoFor(5) }), false);
});

test('gyldigTreff: feil-cached entry fra gamle prefix-søket avvises (48 som hadde 348s tekst)', () => {
	// reelt funn: 48 fikk teksten til 70348 «Armon lapset kaikki täällä (Kv)»
	const feil48 = { tekst: 'KVENSK-TEKST', tittel: 'Armon lapset kaikki täällä (Kv)', productno: '70348', mediaid: 38156 };
	assert.equal(gyldigTreff({ nr: '48' }, feil48), false, '348 er ikke 48');
	// arrangerings-varianter av riktig salme godtas
	assert.equal(gyldigTreff({ nr: '48' }, { tekst: 'X', tittel: 'Deilig er jorden', productno: '70048', mediaid: 37849 }), true);
	assert.equal(gyldigTreff({ nr: '48' }, { tekst: 'X', tittel: 'Deilig er jorden', productno: '70048II', mediaid: 38936 }), true);
	// entry uten productno (før 328a2bc) kan ikke verifiseres → utdatert
	assert.equal(gyldigTreff({ nr: '48' }, { tekst: 'X', tittel: 'Deilig er jorden', mediaid: 37849 }), false);
	// tittelspørringer kan ikke sjekkes mot nummer → godtas
	assert.equal(gyldigTreff({ tittel: 'Deilig er jorden' }, feil48), true);
	assert.equal(gyldigTreff({ nr: '48' }, null), false);
});

test('ledende nuller i salmenummer: samme cache-nøkkel og gyldighet', () => {
	assert.equal(cacheNoekkel({ nr: '048' }), 'nr:48');
	assert.equal(cacheNoekkel({ nr: '005' }), 'nr:5');
	assert.equal(cacheNoekkel({ nr: '0948.1' }), 'nr:948.1');
	// cachen treffes uansett oppgitt form
	cacheTekst({ nr: '048' }, { ...valgt, productno: '70048', title: 'Deilig er jorden' }, 'DEILIG');
	assert.ok(cacheTreff({ nr: '48' }), '048 cachet, hentet med 48');
	assert.ok(cacheTreff({ nr: '0048' }), 'hentet med 0048');
	// gyldighet: normalisert nr mot productno
	assert.equal(gyldigTreff({ nr: '048' }, { tekst: 'X', productno: '70048' }), true);
	assert.equal(gyldigTreff({ nr: '005' }, { tekst: 'X', productno: '70348' }), false);
	// '000' endres ikke (tom normalisering ville vært ulovlig spørring)
	assert.equal(cacheNoekkel({ nr: '000' }), 'nr:000');
});
