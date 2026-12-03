import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

test('vedlegg: alle ipcMain.handle ligger på topp-nivå i main.cjs', () => {
	const fil = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'electron', 'main.cjs');
	const src = readFileSync(fil, 'utf8');
	const linjer = src.split('\n');
	const feil = linjer.filter((l) => l.includes("ipcMain.handle(") && (l.startsWith('\t') || l.startsWith('  ')));
	assert.deepEqual(feil, [], "handler(e) innbakt i annet scope (registreres ikke ved oppstart): " + feil.map((f) => f.trim().slice(0, 70)).join(' | '));
});
