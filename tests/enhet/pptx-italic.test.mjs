import assert from 'node:assert/strict';
import { test as it } from 'node:test';
import { roleSegments } from '../../src/lib/export.js';

it('pptx-kanalen: refreng-innhold får italics i roleSegments (26.12)', () => {
	const t = '1.\nFørste vers\n\n{{refreng}}\nHerre miskunn\n{{/refreng}}\n\n2.\nAndre vers';
	const segs = roleSegments(t);
	const ref = segs.find((s) => s.text === 'Herre miskunn');
	assert.ok(ref, 'refreng-innholdet er eget segment: ' + JSON.stringify(segs));
	assert.equal(ref.italics, true, 'italics-flagget som PPTX-runs bruker');
	const vers = segs.find((s) => s.text.includes('Første vers'));
	assert.equal(vers.italics, false, 'versene er uendret (ikke kursiv)');
});

it('pptx-kanalen: notater og fotnoter får italics (26.12)', () => {
	const segs = roleSegments('@NOTAT | Husk dette\nFOTNOTE | 68 Forklaring');
	const notat = segs.find((x) => x.text === 'Husk dette');
	assert.equal(notat.italics, true, 'notat i kursiv');
	const fot = segs.find((x) => x.text === '68 Forklaring');
	assert.equal(fot.small, true, 'fotnote small (PPTX: italics || small gir kursiv)');
});
