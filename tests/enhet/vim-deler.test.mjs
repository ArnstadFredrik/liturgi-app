import { test } from 'node:test';
import assert from 'node:assert/strict';
const { sorterVimDeler, VIM_DEL_REKKE } = await import('../../src/lib/vim-deler.js');

test('vim-deler: sorteres i brukerens rekkefølge uavhengig av DOM-rekkefølgen', () => {
	const el = (navn) => ({ dataset: { vimDel: navn } });
	const domRekkefolge = [
		{ el: el('instruks'), navn: 'instruks' },
		{ el: el('hoveddel'), navn: 'hoveddel' },
		{ el: el('innledning'), navn: 'innledning' },
		{ el: el('avslutning'), navn: 'avslutning' }
	];
	const ut = sorterVimDeler(domRekkefolge);
	assert.deepEqual(ut.map((x) => x.dataset.vimDel), ['innledning', 'hoveddel', 'avslutning', 'instruks']);
});

test('vim-deler: ukjente navn droppes, lik navn bevarer DOM-rekkefølgen', () => {
	const a = { navn: 'hoveddel' }, b = { navn: 'hoveddel' }, c = { navn: 'tittel' };
	const ut = sorterVimDeler([{ el: c, navn: 'tittel' }, { el: b, navn: 'hoveddel' }, { el: a, navn: 'hoveddel' }]);
	assert.deepEqual(ut, [b, a], 'ukjent droppet, stabil innen navn');
});

test('vim-deler: tom/undefined trygt', () => {
	assert.deepEqual(sorterVimDeler([]), []);
	assert.deepEqual(sorterVimDeler(undefined), []);
	assert.ok(VIM_DEL_REKKE.length === 4);
});
