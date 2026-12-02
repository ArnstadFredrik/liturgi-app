import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nos13Nr, filtrerPaaNummer } from '../../electron/salme-cache.cjs';

test('nos13Nr: productno 70xxx gir NOS13-nummeret (II/III = arrangementer)', () => {
	assert.equal(nos13Nr('70048'), '48');   // Deilig er jorden
	assert.equal(nos13Nr('70048II'), '48');
	assert.equal(nos13Nr('70048III'), '48');
	assert.equal(nos13Nr('70348'), '348');  // Armon lapset — nr-feilens kilderad
	assert.equal(nos13Nr('70148'), '148');
	assert.equal(nos13Nr('70948.1N'), '948.1');
	assert.equal(nos13Nr(''), '');
	assert.equal(nos13Nr(null), '');
});

test('filtrerPaaNummer: 48 må ikke treffe 348/148/948 (reelt funn)', () => {
	const treff = [
		{ mediaid: 38156, productno: '70348', title: 'Armon lapset' },       // 348
		{ mediaid: 37849, productno: '70048', title: 'Deilig er jorden' },   // 48
		{ mediaid: 38936, productno: '70048II', title: 'Deilig er jorden' }, // 48 (arr)
		{ mediaid: 37951, productno: '70148', title: 'Jesus rid no inn' },   // 148
		{ mediaid: 38849, productno: '70948', title: 'Spill for Herren' },   // 948
	];
	const eks = filtrerPaaNummer(treff, '48');
	assert.deepEqual(eks.map((t) => t.mediaid), [37849, 38936]);
	assert.equal(filtrerPaaNummer(treff, '348').length, 1);
	assert.equal(filtrerPaaNummer(treff, '948').length, 1);
	// ingenting eksakt → tom liste (så tittelfallback kan ta over)
	assert.deepEqual(filtrerPaaNummer(treff, '777'), []);
	// med null/blank nr → hele listen (tittelsøk-fanen filtrerer ikke)
	assert.equal(filtrerPaaNummer(treff, '').length, 5);
	assert.equal(filtrerPaaNummer(null, '48').length, 0);
});

test('filtrerPaaNummer: innledende nuller (048 = 48)', () => {
	const treff = [{ mediaid: 1, productno: '70048' }];
	assert.equal(filtrerPaaNummer(treff, '048').length, 1);
	assert.equal(filtrerPaaNummer(treff, '48').length, 1);
});
