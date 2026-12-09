import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { flyttPakke } from '../../electron/vedlegg-mappe.cjs';

const basis = mkdtempSync(join(tmpdir(), 'lurg-flytt-'));

test('flyttPakke: fil og vedlegg-mappe flyttes sammen', () => {
  const kilde = join(basis, 'kilde1');
  mkdirSync(kilde, { recursive: true });
  mkdirSync(join(kilde, 'vedlegg'), { recursive: true });
  const fil = join(kilde, 'a.liturgi');
  writeFileSync(fil, '{}');
  writeFileSync(join(kilde, 'vedlegg', 'tegning.pdf'), 'PDFDATA');
  const mal = join(basis, 'mal1');
  mkdirSync(mal, { recursive: true });
  const r = flyttPakke(fil, mal);
  assert.equal(r.ok, true);
  assert.equal(r.nySti, join(mal, 'a.liturgi'));
  assert.ok(existsSync(r.nySti));
  assert.ok(existsSync(join(mal, 'vedlegg', 'tegning.pdf')));
  assert.ok(!existsSync(fil));
  assert.ok(!existsSync(join(kilde, 'vedlegg', 'tegning.pdf')));
});

test('flyttPakke: eksisterende vedlegg-mappe i m\u00e5let sl\u00e5s sammen (filer som finnes beholdes)', () => {
  const kilde = join(basis, 'kilde2');
  mkdirSync(kilde, { recursive: true });
  mkdirSync(join(kilde, 'vedlegg'), { recursive: true });
  const fil = join(kilde, 'b.liturgi');
  writeFileSync(fil, '{}');
  writeFileSync(join(kilde, 'vedlegg', 'a.pdf'), 'A');
  writeFileSync(join(kilde, 'vedlegg', 'b.pdf'), 'B');
  const mal = join(basis, 'mal2');
  mkdirSync(join(mal, 'vedlegg'), { recursive: true });
  writeFileSync(join(mal, 'vedlegg', 'a.pdf'), 'ANNEN-A'); // finnes fra f\u00f8r — beholdes
  const r = flyttPakke(fil, mal);
  assert.equal(r.ok, true);
  assert.deepEqual(r.vedFlyttet, ['b.pdf']);
  assert.equal(readFileSyncSafe(join(mal, 'vedlegg', 'a.pdf')), 'ANNEN-A');
  assert.equal(readFileSyncSafe(join(mal, 'vedlegg', 'b.pdf')), 'B');
});

test('flyttPakke: navnekollisjon i m\u00e5let avvises', () => {
  const kilde = join(basis, 'kilde3');
  mkdirSync(kilde, { recursive: true });
  const fil = join(kilde, 'c.liturgi');
  writeFileSync(fil, '{}');
  const mal = join(basis, 'mal3');
  mkdirSync(mal, { recursive: true });
  writeFileSync(join(mal, 'c.liturgi'), '{}');
  const r = flyttPakke(fil, mal);
  assert.equal(r.ok, false);
  assert.match(r.feil, /navnet/);
});

function readFileSyncSafe(p) {
  return readFileSync(p, 'utf8');
}
