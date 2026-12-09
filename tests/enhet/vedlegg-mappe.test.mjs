import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { VEDLEGG_MAPPE_NAVN, tmpMappe, vedleggMappe, ledigNavn, flyttVedleggFiler, samleVedleggFiler } from '../../electron/vedlegg-mappe.cjs';

const basis = fs.mkdtempSync(path.join(os.tmpdir(), 'liturgi-vedmap-'));
const tmp = path.join(basis, 'liturgi-vedlegg');

test('vedleggMappe: fast \u00abvedlegg\u00bb-mappe ved siden av .liturgi-fila', () => {
	// plattformn\u00f8ytral sti — path.join gir bakslashes p\u00e5 Windows
	const sti = path.join(path.sep, 'brukere', 'meg', 'Tjenester', 'Min samling-test.liturgi');
	assert.equal(vedleggMappe(sti), path.join(path.dirname(sti), 'vedlegg'));
	assert.equal(VEDLEGG_MAPPE_NAVN, 'vedlegg');
});

test('vedleggMappe: ulagret dokument (\u00e5n tom sti) \u2192 tmp-mappen', () => {
	assert.equal(vedleggMappe('', basis), tmpMappe(basis));
	assert.ok(tmpMappe('').includes('liturgi-vedlegg'));
});

test('flyttVedleggFiler: tmp-filer FLYTTES til m\u00e5lmappen', () => {
	fs.mkdirSync(tmp, { recursive: true });
	const mal = path.join(basis, 'tjeneste');
	fs.mkdirSync(mal, { recursive: true });
	fs.writeFileSync(path.join(tmp, 'bilde1.png'), 'A');
	const r = flyttVedleggFiler(mal, [{ mappe: tmp, kopi: false }], ['bilde1.png', 'finnes-ikke.png']);
	assert.deepEqual(r.oppdatert, ['bilde1.png']);
	assert.equal(r.flyttet['bilde1.png'], 'bilde1.png');
	assert.ok(fs.existsSync(path.join(mal, 'bilde1.png')), 'flyttet til m\u00e5let');
	assert.ok(!fs.existsSync(path.join(tmp, 'bilde1.png')), 'borte fra tmp');
});

test('flyttVedleggFiler: kollidernavn g\u00e5r ikke tapt \u2014 \u00abnavn (2)\u00bb-m\u00f8nster', () => {
	const mal = path.join(basis, 'tjeneste2');
	fs.mkdirSync(mal, { recursive: true });
	fs.writeFileSync(path.join(mal, 'bilde.png'), 'finnes fra f\u00f8r');
	fs.writeFileSync(path.join(tmp, 'bilde.png'), 'B');
	const r = flyttVedleggFiler(mal, [{ mappe: tmp, kopi: false }], ['bilde.png']);
	assert.equal(r.flyttet['bilde.png'], 'bilde (2).png');
	assert.equal(fs.readFileSync(path.join(mal, 'bilde (2).png'), 'utf8'), 'B');
	assert.equal(fs.readFileSync(path.join(mal, 'bilde.png'), 'utf8'), 'finnes fra f\u00f8r');
});

test('flyttVedleggFiler: kopi-modus (lagre-som) \u2014 kilden beholder filen', () => {
	const gammel = path.join(basis, 'gammel');
	fs.mkdirSync(gammel, { recursive: true });
	fs.writeFileSync(path.join(gammel, 'film.mp4'), 'M');
	const mal = path.join(basis, 'tjeneste3');
	const r = flyttVedleggFiler(mal, [{ mappe: gammel, kopi: true }], ['film.mp4']);
	assert.equal(r.flyttet['film.mp4'], 'film.mp4');
	assert.ok(fs.existsSync(path.join(mal, 'film.mp4')), 'kopiert til m\u00e5let');
	assert.ok(fs.existsSync(path.join(gammel, 'film.mp4')), 'originalen finnes fortsatt');
});

test('flyttVedleggFiler: stier sikres til basename (aldri traversering)', () => {
	const mal = path.join(basis, 'tjeneste4');
	const r = flyttVedleggFiler(mal, [{ mappe: tmp, kopi: false }], ['../../hemmelig.png']);
	assert.deepEqual(r.oppdatert, []); // aldri ut av mappene
});

test('samleVedleggFiler: alle ledd-vedleggsfiler samles', () => {
	const svc = { sections: [{ items: [
		{ vedlegg: [{ fil: 'a.png' }, { fil: 'b.mp4' }] },
		{ vedlegg: [] },
	] }, { items: [{ vedlegg: [{ fil: 'c.pdf' }, { fil: '' }] }] }] };
	assert.deepEqual(samleVedleggFiler(svc), ['a.png', 'b.mp4', 'c.pdf']);
});

test('ledigNavn: uskadte navn passerer ur\u00f8rt', () => {
	const mal = path.join(basis, 'tjeneste5');
	fs.mkdirSync(mal, { recursive: true });
	assert.equal(ledigNavn(mal, 'ny.png'), 'ny.png');
});
