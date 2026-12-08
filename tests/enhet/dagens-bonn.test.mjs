import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	DAGENS_BONN_DYN, DAGENS_BONN_LABEL,
	formaterBønn, bønnTekstFor, finnDynAlt,
	oppdaterBønnLedd, erBønnLedd, oppdaterDagensBønn
} from '../../src/lib/dagens-bonn.js';

const K = { name: '3. søndag i advent', prayer: 'Gud, vårt håp,\ndu sendte Johannes Døperen.\nAmen.' };

test('formaterBønn: rollemerke på første linje og Amen', () => {
	const f = formaterBønn(K.prayer);
	assert.ok(f.startsWith('{{r}}L |{{/r}} Gud, vårt håp,'));
	assert.ok(f.includes('{{r}}M |{{/r}} Amen.'));
});

test('bønnTekstFor: innledning «La oss alle be.» først', () => {
	assert.ok(bønnTekstFor(K).startsWith('{{r}}L |{{/r}} La oss alle be.\n{{r}}L |{{/r}} Gud'));
});

test('tomt ledd: bønnen i tekstfeltet', () => {
	const it = { id: 'x1', heading: 'Dagens bønn', text: '', alts: [] };
	assert.equal(oppdaterBønnLedd(it, K), 1);
	assert.ok(it.text.startsWith('{{r}}L |{{/r}} La oss alle be.'));
});

test('ledd med alternativer: dyn-alternativ opprettes forrest og settes aktivt', () => {
	const it = { id: 'x2', heading: 'Bønn', text: '', alts: [
		{ label: 'Samlingsbønn 1', text: 'Egen bønn.' },
		{ label: 'Samlingsbønn 2', text: 'Annen bønn.' }
	], selAlt: 1 };
	oppdaterBønnLedd(it, K);
	assert.equal(it.alts.length, 3);
	assert.equal(it.alts[0].dyn, DAGENS_BONN_DYN);
	assert.equal(it.alts[0].label, DAGENS_BONN_LABEL);
	assert.equal(it.selAlt, 0);
	assert.equal(it.alts[1].text, 'Egen bønn.'); // lokale urørt
});

test('gjenhenting: SAMME dyn-alternativ byttes ut — aldri nye alternativer', () => {
	const it = { id: 'x3', heading: 'Dagens bønn', text: '', alts: [
		{ label: 'Lokal', text: 'Lokal bønn.' }
	], selAlt: 0 };
	oppdaterBønnLedd(it, K);
	assert.equal(it.alts.length, 2);
	const K2 = { name: 'Jul', prayer: 'Nytt bønneinnhold.\nAmen.' };
	oppdaterBønnLedd(it, K2);
	assert.equal(it.alts.length, 2, 'ingen nytt alternativ ved gjenhenting');
	assert.ok(it.alts[0].text.includes('Nytt bønneinnhold.'));
	assert.equal(it.alts[0].dyn, DAGENS_BONN_DYN);
	assert.equal(it.alts[1].text, 'Lokal bønn.'); // lokalt alternativ urørt
	assert.equal(it.selAlt, 0);
});

test('bakoverkompatibilitet: alternativ med gammel etikett (uten dyn) gjenbrukes', () => {
	const it = { id: 'x4', heading: 'Dagens bønn', text: '', alts: [
		{ label: DAGENS_BONN_LABEL, text: 'Gammel tekst.' },
		{ label: 'Lokal', text: 'Lokal.' }
	], selAlt: 0 };
	oppdaterBønnLedd(it, K);
	assert.equal(it.alts.length, 2, 'gjenbrukt — ikke duplisert');
	assert.ok(finnDynAlt(it.alts).text.includes('Gud, vårt håp,'));
	assert.equal(finnDynAlt(it.alts).dyn, DAGENS_BONN_DYN);
});

test('plassholder [Dagens bønn] i teksten erstattes på stedet', () => {
	const it = { id: 'x5', heading: 'Dagens bønn', text: 'La oss be.\n[Dagens bønn]\n{{r}}M |{{/r}} Amen.', alts: [] };
	oppdaterBønnLedd(it, K);
	assert.ok(it.text.includes('Gud, vårt håp,'));
	assert.ok(!it.text.includes('[Dagens bønn]'));
	assert.ok(!/Amen\.\s*\n*M \| ?Amen\.?/.test(it.text), 'ikke dobbel Amen');
});

test('erBønnLedd: tittel-heuristikk + kobling, aldri ingress', () => {
	const svc = { dagensBønn: [{ leddId: 'bound' }] };
	assert.ok(erBønnLedd(svc, { id: 'u1', heading: 'Dagens bønn/Samlingsbønn' }));
	assert.ok(erBønnLedd(svc, { id: 'bound', heading: 'Bønn før ordet' }));
	assert.ok(!erBønnLedd(svc, { id: 'u2', heading: 'Ingress Dagens bønn' }));
});

test('oppdaterDagensBønn: alle mål-ledd oppdateres, bare ett kall trengs', () => {
	const svc = {
		dagensBønn: [{ leddId: 'bound' }],
		sections: [{ title: 'I', items: [
			{ id: 'a', heading: 'Dagens bønn/Samlingsbønn', text: '', alts: [] },
			{ id: 'bound', heading: 'Bønn', text: '', alts: [] },
			{ id: 'c', heading: 'Annet', text: '', alts: [] }
		] }]
	};
	assert.equal(oppdaterDagensBønn(svc, K), 2);
	assert.ok(svc.sections[0].items[0].text.includes('Gud, vårt håp,'));
	assert.ok(svc.sections[0].items[1].text.includes('Gud, vårt håp,'));
	assert.equal(svc.sections[0].items[2].text, '');
	// idempotent: nytt kall (gjenhenting) bytter ut, oppretter ikke dobbelt
	assert.equal(oppdaterDagensBønn(svc, K), 2);
});
