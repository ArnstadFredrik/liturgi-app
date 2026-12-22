import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Regresjon 22.12: 'ilDB' (skrivefeil for tilDb) og manglende
// formaterSalme-import gav ReferenceError i dev-konsollen først i
// runtime — svelte-check fanget dem ikke. Lås de kjente feilene.
const rot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const kilde = readFileSync(join(rot, 'src/lib/Salmer.svelte'), 'utf8');

describe('Salmer.svelte kilde', () => {
	it('har ingen kjente skrivefeil-identifikatorer (ilDB osv.)', () => {
		assert.ok(!/\bilDB\b/.test(kilde), 'ilDB er en skrivefeil for tilDb');
	});
	it('importerer alt den bruker: formaterSalme', () => {
		const bruker = /formaterSalme\(/.test(kilde);
		const importerer = /import\s*\{[^}]*formaterSalme[^}]*\}\s*from/.test(kilde);
		if (bruker) assert.ok(importerer, 'formaterSalme brukes men er ikke importert');
	});
});
