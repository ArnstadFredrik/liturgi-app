import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formaterSalme, salmeAlts, saniterSalmeStjerner } from '../../src/lib/lit.js';

test('formaterSalme: både Refreng- og Omkved-linjer pakkes i {{refreng}}', () => {
	const raa = [
		'T: Børn og unge',
		'M: Tekst og melodi: Noen',
		'',
		'1. Første vers her',
		'2. Andre vers her',
		'Refreng',
		'Her er refrenget',
		'',
		'3. Tredje vers',
		'Omkved:',
		'Her er omkvedet',
		'© Noen'
	].join('\n');
	const f = formaterSalme(raa);
	assert.ok(f.includes('{{refreng}}\nHer er refrenget\n{{/refreng}}'), f);
	assert.ok(f.includes('{{refreng}}\nHer er omkvedet\n{{/refreng}}'), f);
	// versene utenfor blokkene
	assert.ok(!f.includes('{{refreng}}\n2.'), f);
});

test('formaterSalme: (Omkved) med parentes gjenkjennes', () => {
	const f = formaterSalme('1. Vers\n(Omkved)\nRefrengtekst');
	assert.ok(f.includes('{{refreng}}\nRefrengtekst\n{{/refreng}}'), f);
});

test('formaterSalme: idempotent på allerede formatert salme', () => {
	const f1 = formaterSalme('1. Vers\nOmkved\nTekst');
	const f2 = formaterSalme(f1);
	assert.equal(f2, f1);
});

test('formaterSalme: NOS13-flerspråklig salme — hodeløs primårseksjon får ' + '«## Bokmål»-header (ingen tekst forsvinner)', () => {
	// eksakt struktur fra gudstjeneste.no for NOS13 nr 48 «Deilig er jorden»:
	// bokmål UTEN overskrift først, så tekstlinje-overskrifter for alternativene
	const raa = [
		'T: 1850 B.S. Ingemann',
		'O: 1906 Hilja Haahti, 2011 Terje Aronsen',
		'M: Breslau 1842',
		'',
		'1 Deilig er jorden,',
		'prektig er Guds himmel,',
		'skjønn er sjelenes pilgrimsgang!',
		'',
		'Nordsamisk',
		'1 Hávski lea eanan,',
		'hávski Ipmil albmi,',
		'',
		'Sørsamisk',
		'1 Eatneme tjaebpies,',
		'',
		'Kvensk',
		'1 Maa oon niin kaunis,',
		'',
		'© O: Terje Aronsen, Bierna Leine Bientie'
	].join('\n');
	const f = formaterSalme(raa);
	// bokmål = egen ## -seksjon (var sprunget ut i copyright-hodet før)
	assert.ok(f.includes('## Bokmål\n1 Deilig er jorden'), f);
	assert.ok(f.includes('## Nordsamisk'), f);
	assert.ok(f.includes('## Sørsamisk'), f);
	assert.ok(f.includes('## Kvensk'), f); // kvensk manglet i SPRÅK-listen før
	const d = salmeAlts(f);
	assert.equal(d.alts.length, 4);
	assert.equal(d.alts[0].label, 'Bokmål');
	assert.ok(d.alts[0].text.startsWith('1 Deilig er jorden'));
	assert.equal(d.alts[3].label, 'Kvensk');
	assert.ok(d.alts[3].text.includes('Maa oon niin kaunis'));
	assert.ok(d.text.startsWith('@COPYRIGHT'), d.text); // hodet = kun copyright
	// idempotent (## -linjene røres ikke av re-run)
	assert.equal(formaterSalme(f), f);
});

// --- '*'-merker fra salmedatabasen (22.12) ---
test('saniterSalmeStjerner: "*ord*" i verset -> ord + hevet referansestjerne', () => {
	const ut = saniterSalmeStjerner(['Det hev *ei* rose sprunge.']);
	assert.deepEqual(ut, ['Det hev ei^{*} rose sprunge.']);
});

test('saniterSalmeStjerner: forklaringslinje i bunnen -> FOTNOTE-linje', () => {
	const ut = saniterSalmeStjerner([
		'Det hev ei rose sprunge.',
		'* *ei* = ho som eig rosehagen*',
	]);
	assert.equal(ut[1], 'FOTNOTE | ei = ho som eig rosehagen');
});

test('saniterSalmeStjerner: enlige stjerner fjernes (uavsluttede merker)', () => {
	const ut = saniterSalmeStjerner(['og *det hev eit namn']);
	assert.equal(ut[0], 'og det hev eit namn');
});

test('formaterSalme: salme med ordforklaringer renderes uten odde *-tall', () => {
	const raa = [
		'T: Tekstforfatter',
		'Det hev *ei* rose sprunge.',
		'',
		'* Forklaring: ei = den som',
	].join('\n');
	const f = formaterSalme(raa);
	// ingen linjer med odde antall '*' (eksportens flyt-logikk slår ellers sammen versene)
	for (const linje of f.split('\n')) {
		// '^{*}' (hevet referansestjerne) er et ferdig lukket merke — teller ikke
		const antall = (linje.replace(/\^\{\*\}/g, '').match(/\*/g) || []).length;
		assert.equal(antall % 2, 0, 'odde * på linjen: ' + linje);
	}
	assert.ok(f.includes('ei^{*}'), 'referansestjerne beholdt');
	assert.ok(f.includes('FOTNOTE | Forklaring: ei = den som'), 'forklaring som fotnote');
});

test('formaterSalme: "*refreng*"-markør fra salmedb gjenkjennes fortsatt', () => {
	const raa = ['Vers 1', '*refreng*', 'Herreful herlighet'].join('\n');
	const f = formaterSalme(raa);
	assert.ok(f.includes('{{refreng}}'), 'refreng-blokk åpnet: ' + JSON.stringify(f));
});
