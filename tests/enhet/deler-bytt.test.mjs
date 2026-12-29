import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byttDelGruppe } from '../../src/lib/deler-logikk.js';

const mal = [
	{ id: 'a', type: 'tekst', heading: 'A', delGruppe: 'gravferd', text: 'A-tekst' },
	{ id: 'n', type: 'tekst', heading: 'Nøytral', text: 'nøytral' },
	{ id: 'b', type: 'tekst', heading: 'B', delGruppe: 'bisettelse', text: 'B-tekst' },
];
const inst = (m) => ({ id: 'x' + Math.random().toString(36).slice(2), tplId: m.id, heading: m.heading, text: m.text, enabled: true });

test('byttDelGruppe: deaktiverer gammel variant i stedet for å slette (26.12)', () => {
	const dok = [inst(mal[0]), inst(mal[1])];
	const ut = byttDelGruppe(dok, mal, 'bisettelse', inst);
	const gammel = ut.find((x) => x.tplId === 'a');
	assert.ok(gammel, 'gammel variant ligger fortsatt i filen');
	assert.equal(gammel.enabled, false, 'gammel variant er deaktivert');
	const ny = ut.find((x) => x.tplId === 'b');
	assert.equal(ny?.enabled, true, 'ny variant er aktiv');
	const noytral = ut.find((x) => x.tplId === 'n');
	assert.equal(noytral?.enabled, true, 'nøytrale ledd røres ikke');
});

test('byttDelGruppe: bytter tilbake — deaktivert variant gjenopprettes aktiv', () => {
	let dok = [inst(mal[0]), inst(mal[1])];
	dok = byttDelGruppe(dok, mal, 'bisettelse', inst);
	dok = byttDelGruppe(dok, mal, 'gravferd', inst);
	const a = dok.find((x) => x.tplId === 'a');
	assert.equal(a.enabled, true, 'gravferd-varianten er aktiv igjen');
	const b = dok.find((x) => x.tplId === 'b');
	assert.equal(b.enabled, false, 'bisettelse-varianten er deaktivert');
});
