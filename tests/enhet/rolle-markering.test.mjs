import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rolleMarkering } from '../../src/lib/lit-widgets.js';

test('rolle: gammel rolle inne i utvalget fjernes, \u00e9n rolle over alt markert', () => {
	const v = '{{r}}A |{{/r}} synger: Herren er min hyrde.';
	// brukeren markerer fra starten av 'A' (etter {{r}}) gjennom 'synger:'
	const s = 6, ev = v.indexOf(':') + 1; // 'A | synger:'
	const r = rolleMarkering(v, s, ev);
	assert.ok(r);
	const ny = v.slice(0, r.fra) + r.tekst + v.slice(r.til);
	assert.equal(ny, '{{r}}A | synger:{{/r}} Herren er min hyrde.');
	// struktur: nøyaktig én åpning og én lukking, ingen wrappers inni innholdet
	assert.equal((ny.match(/\{\{r\}\}/g) ?? []).length, 1);
	assert.equal((ny.match(/\{\{\/r\}\}/g) ?? []).length, 1);
	// seleksjonen dekker innholdet inni wrapperen
	assert.equal(ny.slice(r.selStart, r.selSlutt), 'A | synger:');
});

test('rolle: hengende wrappers like utenfor utvalget ryddes med', () => {
	const v = '{{r}}A |{{/r}} synger: Herren.';
	// utvalg starter P\u00c5 '{{r}}' (markerer hele wrapperen + mer)
	const s = 0, ev = v.indexOf(':') + 1;
	const r = rolleMarkering(v, s, ev);
	const ny = v.slice(0, r.fra) + r.tekst + v.slice(r.til);
	assert.equal(ny, '{{r}}A | synger:{{/r}} Herren.');
	assert.equal((ny.match(/\{\{r\}\}/g) ?? []).length, 1, 'n\u00f8yaktig \u00e9n \u00e5pning');
	assert.equal((ny.match(/\{\{\/r\}\}/g) ?? []).length, 1, 'n\u00f8yaktig \u00e9n lukking');
});

test('rolle: flere rollemerker i utvalget flates ut til \u00e9n', () => {
	const v = '{{r}}L |{{/r}} Ord. {{r}}M |{{/r}} Svar.';
	const s = 0, ev = v.length;
	const r = rolleMarkering(v, s, ev);
	const ny = v.slice(0, r.fra) + r.tekst + v.slice(r.til);
	assert.equal((ny.match(/\{\{r\}\}/g) ?? []).length, 1);
	assert.equal((ny.match(/\{\{\/r\}\}/g) ?? []).length, 1);
	assert.ok(ny.includes('Ord. Svar.') || ny.includes('Ord. {{r}}') === false);
});

test('rolle: tomt utvalg returnerer null (linje-toggle h\u00e5ndteres i komponenten)', () => {
	assert.equal(rolleMarkering('tekst {{r}}A |{{/r}}', 3, 3), null);
});

test('rolle: markering uten eksisterende rolle fungerer som f\u00f8r', () => {
	const v = 'Vanlig tekst her.';
	const r = rolleMarkering(v, 0, 6);
	const ny = v.slice(0, r.fra) + r.tekst + v.slice(r.til);
	assert.equal(ny, '{{r}}Vanlig{{/r}} tekst her.');
});
