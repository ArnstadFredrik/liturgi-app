import { test } from 'node:test';
import assert from 'node:assert/strict';
import { erSkriftlesningKilde, finnSkriftlesningSeksjon, erVigsel } from '../../src/lib/skriftlesning.js';

const vigsel = { liturgiType: 'vigsel', sections: [
	{ title: '4 Skriftlesning', items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }] },
	{ title: 'Vigsel', items: [{ id: 'f' }] }
] };
const gravferd = { liturgiType: 'gravferd', sections: [
	{ title: 'Skriftlesninger', items: [{ id: '1' }, { id: '2' }, { id: '3' }] }
] };
const gudstjeneste = { liturgiType: 'gudstjeneste', sections: [
	{ title: 'F\u00f8rste lesning', items: [{ id: 'x' }] }
] };

test('vigsel: skriftlesning-kilden finnes via heuristikken', () => {
	assert.equal(erVigsel(vigsel), true);
	assert.equal(erSkriftlesningKilde(vigsel, '4 Skriftlesning'), true);
	assert.deepEqual(finnSkriftlesningSeksjon(vigsel)?.title, '4 Skriftlesning');
});

test('gravferd: \u00abSkriftlesninger\u00bb gir ALDRI velg-tekster-modalen (brukerkrav: tre tekster, \u00e9n fra hver tekstgruppe)', () => {
	assert.equal(erSkriftlesningKilde(gravferd, 'Skriftlesninger'), false);
	assert.equal(finnSkriftlesningSeksjon(gravferd), null);
	// eksplisitt skriftlesningKilde p\u00e5 gravferd ignoreres like fullt
	const medKilde = { ...gravferd, skriftlesningKilde: 'Skriftlesninger' };
	assert.equal(erSkriftlesningKilde(medKilde, 'Skriftlesninger'), false);
	assert.equal(finnSkriftlesningSeksjon(medKilde), null);
});

test('gudstjeneste: aldri skriftlesning-kilde', () => {
	assert.equal(erSkriftlesningKilde(gudstjeneste, 'F\u00f8rste lesning'), false);
	assert.equal(finnSkriftlesningSeksjon(gudstjeneste), null);
});

test('vigsel: eksplisitt skriftlesningKilde vinner over heuristikken', () => {
	const eksplisitt = { ...vigsel, skriftlesningKilde: 'Vigsel' };
	assert.equal(erSkriftlesningKilde(eksplisitt, 'Vigsel'), true);
	assert.equal(erSkriftlesningKilde(eksplisitt, '4 Skriftlesning'), false);
	assert.deepEqual(finnSkriftlesningSeksjon(eksplisitt)?.title, 'Vigsel');
});

test('vigsels-seksjon med under 5 items gir ingen finnSkriftlesningSeksjon (heuristikken)', () => {
	const kort = { liturgiType: 'vigsel', sections: [{ title: 'Skriftlesning', items: [{ id: 'a' }] }] };
	assert.equal(finnSkriftlesningSeksjon(kort), null);
});
