import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimerTid, antallStrofer, ordTall } from '../../src/lib/tidsestimat.js';

test('strofer: teller blokker, dropper salmeinfo og @-linjer, refreng teller', () => {
	const t = [
		'@COPYRIGHT T: noen',
		'',
		'1 Første strofe',
		'med to linjer',
		'',
		'2 Andre strofe',
		'',
		'{{refreng}}',
		'Omkvedet',
		'{{/refreng}}',
	].join('\n');
	assert.equal(antallStrofer(t), 3);
});

test('ordTall: markørene teller ikke som ord', () => {
	const t = '{{r}}L |{{/r}} Herren velsigne deg.\nBIBELREF | 4 Mos 6,24\n@NOTAT klokkeslag';
	// 'Herren velsigne deg.' = 3 ord (BIBELREF-linjen og @NOTAT fjernes)
	assert.equal(ordTall(t), 3);
});

test('tom tale gir 10 min + advarsel; tomt salmeledd gir 0 + advarsel', () => {
	const svc = { sections: [{ items: [
		{ type: 'tekst', heading: 'Tale', text: '', enabled: true },
		{ type: 'salme', heading: 'Postludium', text: '', salmeNr: '', salmeTittel: '', enabled: true },
	] }] };
	const e = estimerTid(svc);
	assert.equal(e.sekunder, 600); // tom salme teller 0
	assert.equal(e.advarsler.length, 2);
	assert.ok(e.advarsler[0].includes('Tale/preken'));
	assert.ok(e.advarsler[1].includes('Tomt salmeledd'));
});

test('salme med nummer men uten tekst antas 3 strofer (2:05)', () => {
	const svc = { sections: [{ items: [
		{ type: 'salme', heading: 'Inngangssalme', text: '', salmeNr: '280', salmeTittel: 'X', enabled: true },
	] }] };
	const e = estimerTid(svc);
	assert.equal(e.sekunder, 3 * 45 + 20);
});

test('fjernede ledd (enabled: false) er ikke med i estimatet', () => {
	const svc = { sections: [{ items: [
		{ type: 'tekst', heading: 'Minnes de døde', text: 'Noen ord her.', enabled: false },
		{ type: 'tekst', heading: 'Hilsen', text: '{{r}}L |{{/r}} Kjære menighet.', enabled: true },
	] }] };
	const e = estimerTid(svc);
	// bare Hilsen (2 ord → 1 s + 15 s) — 'Minnes de døde' er utelatt
	assert.equal(e.sekunder, 16);
});

test('lesning: ordtelling / 130 ord-min + 10 s', () => {
	const ord = 'ord '.repeat(130).trim();
	const svc = { sections: [{ items: [
		{ type: 'lesning', heading: 'Første lesning', text: ord + '\nBIBELREF | Jes 61', enabled: true },
	] }] };
	assert.equal(estimerTid(svc).sekunder, 70);
});

test('alternativvalg styres av selAlt (valgt tekst teller, ikke de andre)', () => {
	const svc = { sections: [{ items: [
		{ type: 'tekst', heading: 'Hilsen', alts: [
			{ label: 'kort', text: 'Kjære menighet.' },
			{ label: 'lang', text: 'lang '.repeat(230).trim() }, // 230 ord → 2 min + 15
		], selAlt: 1, enabled: true },
	] }] };
	const e = estimerTid(svc);
	assert.equal(e.sekunder, Math.round(230 / 115 * 60) + 15);
});

test('tale/preken/andakt med KUN avslutning er fremdeles tomt (brukerkrav 12.2026: hoveddelen styrer)', () => {
	const svc = { sections: [{ items: [
		// Tale: tom hoveddel, men avslutning (Lovprisning) med ord — fremdeles «tom»
		{ type: 'tekst', heading: 'Tale', text: '', enabled: true,
			avslutningAlts: [{ label: 'Lovprisning', text: '{{r}}L |{{/r}} Ære være Faderen og Sønnen og Den hellige ånd.' }], selAvsl: 0 },
		// Andakt-tittel skal fanges av samme regel
		{ type: 'tekst', heading: 'Andakt', text: '', enabled: true },
		// Preken med hoveddel er IKKE tom
		{ type: 'tekst', heading: 'Preken', text: 'En prekentekst med mange ord her.', enabled: true },
	] }] };
	const e = estimerTid(svc);
	// to tale-ledd à 10 min + preken (6 ord / 115 * 60 + 15)
	const preken = Math.round((6 / 115) * 60) + 15;
	assert.equal(e.sekunder, 600 + 600 + preken);
	assert.ok(e.advarsler.some((a) => a.includes('Tale')));
	assert.ok(e.advarsler.some((a) => a.includes('Andakt')));
	assert.ok(!e.advarsler.some((a) => a.includes('Preken')));
});

test('tekst-ledd uten tittel-match (f.eks. Lovprisning) med kun avslutning er IKKE tom-tale', () => {
	const svc = { sections: [{ items: [
		{ type: 'tekst', heading: 'Lovprisning', text: '', enabled: true,
			avslutningAlts: [{ label: 'Lovprisning', text: '{{r}}L |{{/r}} Gud være lovet. Halleluja.' }], selAvsl: 0 },
	] }] };
	const e = estimerTid(svc);
	// vanlig tekst-estimat på avslutningsteksten (3 ord + 15 s), ingen advarsel
	assert.equal(e.sekunder, Math.round((3 / 115) * 60) + 15);
	assert.equal(e.advarsler.length, 0);
});
