import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fyllFelter, dynamiskeFeltNavn, samleFeltNavn, FELT_RE } from '../../src/lib/lit.js';

test('fyllFelter: erstatter {{felt:navn}} med verdi fra dokumentets felter', () => {
	const t = 'Vi er samlet her i {{felt:kirke}} for \u00e5 ta avskjed med {{felt:avd\u00f8de}}.';
	const ut = fyllFelter(t, { 'avd\u00f8de': 'Nils Nilsen', 'kirke': 'Nordre kirke' });
	assert.equal(ut, 'Vi er samlet her i Nordre kirke for \u00e5 ta avskjed med Nils Nilsen.');
});

test('fyllFelter: ufylte felt løses til feltnavnet i eksporten (26.12)', () => {
	const t = 'Minneord over {{felt:avdøde}} i {{felt:kirke}}.';
	assert.equal(fyllFelter(t, {}), 'Minneord over avdøde i kirke.');
	assert.equal(fyllFelter(t, { 'avdøde': '' }), 'Minneord over avdøde i kirke.');
});

test('fyllFelter: navn normaliseres (store/sm\u00e5 bokstaver like)', () => {
	assert.equal(fyllFelter('{{felt:Avd\u00f8de}}', { 'avd\u00f8de': 'X' }), 'X');
});

test('dynamiskeFeltNavn + samleFeltNavn: unike navn i m\u00f8terekkef\u00f8lge', () => {
	assert.deepEqual(dynamiskeFeltNavn('{{felt:Avd\u00f8de}} og {{felt:avd\u00f8de}} og {{felt:kirke}}'), ['avd\u00f8de', 'kirke']);
	const secs = [{ items: [{ text: '{{felt:kirke}}' }, { instr: '{{felt:avd\u00f8de}}', alts: [{ text: 'x' }] }] }];
	assert.deepEqual(samleFeltNavn(secs), ['kirke', 'avd\u00f8de']);
});

test('FELT_RE: navn uten kr\u00f8ller og r\u00f8r', () => {
	assert.equal('[[]]'.match(FELT_RE), null);
	assert.equal('{{felt:avd\u00f8de}}'.replace(FELT_RE, '$1'), 'avd\u00f8de');
});
