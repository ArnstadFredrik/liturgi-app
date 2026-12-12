/**
 * Enhetstest: reveal-on-cursor i litHybridMerker (plan R1/R4,
 * docs/cm6-riktekst-plan.md). Konstruksjonsenheten: hele {{r}}…{{/r}}-paret,
 * hele md-paret (*…*, **…**, ^{…}), linjen for prefiks-prefikser.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { litHybridMerker } from '../../src/lib/lit-widgets.js';

const TEKST = '{{r}}L/ML |{{/r}} La oss be.\nTekst **med fet** her\nBIBELREF | Jes 61,1-3';
// linje 1: 0-16 wrapper (skjul 0-5 og 10-16), 17+ tekst
// linje 2: fet-paret **…**
// linje 3: BIBELREF-prefiks

const skjulRanges = (ut, t) => ut.filter((x) => x.klasse === 'lit-skjul').map((x) => t.slice(x.from, x.to));
const revealed = (ut) => ut.filter((x) => x.klasse === 'cm-md-revealed');

test('uten reveal: alt skjules som før (bakoverkompatibelt)', () => {
	const ut = litHybridMerker(TEKST, -1, true);
	const s = skjulRanges(ut, TEKST);
	assert.ok(s.includes('{{r}}'), 'åpnings-wrapper skjult');
	assert.ok(s.includes('{{/r}}'), 'lukke-wrapper skjult');
	assert.ok(s.includes('**'), 'fet-skille skjult');
	assert.ok(s.includes('BIBELREF | '), 'bibelref-prefiks skjult');
	assert.equal(revealed(ut).length, 0, 'ingen reveal uten sone');
});

test('utvalg inntil {{r}}: hele wrapperen revealed, rolle-mark finnes fortsatt', () => {
	// utvalg på 6-9 ('L/ML'-området) ± 1 → 5-10 → berører begge wrapper-tokenene
	const ut = litHybridMerker(TEKST, -1, true, [{ from: 5, to: 10 }]);
	assert.equal(skjulRanges(ut, TEKST).filter((s) => s === '{{r}}' || s === '{{/r}}').length, 0,
		'ingen lit-skjul for wrapperne');
	const rv = revealed(ut);
	// KRAV 13.12: bare MARKENE dimmes — teksten (L/ML |) formateres riktig, aldri tonet ned
	assert.deepEqual(rv.map((x) => TEKST.slice(x.from, x.to)), ['{{r}}', '{{/r}}'],
		'begge wrapper-tokenene revealed hver for seg');
	assert.ok(ut.some((x) => x.klasse === 'lit-rolle'), 'rolle-mark finnes fortsatt');
	assert.ok(!rv.some((x) => TEKST.slice(x.from, x.to).includes('L/ML')), 'rolleteksten er ikke dimmet');
});

test('utvalg 2+ tegn unna: lit-skjul er tilbake', () => {
	// utvalg på 'La oss' (17-24) ± 1 → 16-25 — wrapperen slutter på 16,
	// sonen 16-25 berører IKKE 10-16 (fra <= r.to && til >= r.from → 10 <= 25 && 16 >= 16 SANT!)
	// — bruk 18-24 så det er klart unna: 10 <= 25 ... wrapper-til = 16 >= 18? NEI → ikke berørt
	const ut = litHybridMerker(TEKST, -1, true, [{ from: 18, to: 24 }]);
	const s = skjulRanges(ut, TEKST);
	assert.ok(s.includes('{{r}}'), 'åpnings-wrapper skjult igjen');
	assert.ok(s.includes('{{/r}}'), 'lukke-wrapper skjult igjen');
	assert.equal(revealed(ut).length, 0);
});

test('utvalg inntil én `*` i et par: BEGGE `*` revealed (paret er enheten)', () => {
	const linje = 'Tekst **med fet** her';
	const off = TEKST.indexOf(linje);
	// første '*' av paret: off+6..off+8; sonen dekker begynnelsen
	const ut = litHybridMerker(TEKST, -1, true, [{ from: off + 6, to: off + 9 }]);
	const rv = revealed(ut);
	assert.deepEqual(rv.map((x) => TEKST.slice(x.from, x.to)), ['**', '**'], 'begge **-tokenene revealed hver for seg');
	assert.ok(ut.some((x) => x.klasse === 'lit-fet'), 'lit-fet innholdet beholdes');
	assert.ok(!rv.some((x) => TEKST.slice(x.from, x.to).includes('med fet')), 'fet-teksten er ikke dimmet');
	assert.ok(!skjulRanges(ut, TEKST).includes('**'), 'ingen **-skjul igjen');
	assert.ok(ut.some((x) => x.klasse === 'lit-fet'), 'lit-fet innholdet beholdes');
});

test('prefiks-linje med cursor på linjen: prefiks revealed, resten av linjen ikke dimmet', () => {
	const off = TEKST.indexOf('BIBELREF |');
	const linjeSlutt = off + 'BIBELREF | Jes 61,1-3'.length;
	const ut = litHybridMerker(TEKST, -1, true, [{ from: off + 15, to: off + 16 }]);
	assert.ok(!skjulRanges(ut, TEKST).includes('BIBELREF | '), 'prefiks ikke skjult');
	const rv = revealed(ut);
	assert.equal(rv.length, 1);
	assert.equal(TEKST.slice(rv[0].from, rv[0].to), 'BIBELREF | ', 'bare tokenet dimmes, ikke hele linjen');
	assert.ok(rv[0].to < linjeSlutt, 'dimmen dekker ikke linjeteksten');
});

test('hybrid-modus (aktiv linje) sender ikke reveal — urørt atferd', () => {
	const ut = litHybridMerker(TEKST, 0, false, [{ from: 0, to: 30 }]);
	// aktiv linje (0) bruker litInline — ingen skjul for den; andre linjer skjules normalt
	assert.ok(skjulRanges(ut, TEKST).includes('**'), 'andre linjer skjules som før');
});
