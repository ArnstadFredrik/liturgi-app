/**
 * Enhetstest: litHybridMerker (fase 7.3 — hybrid i CM6).
 * Detaljene kommer fra lit-widgets.js; her kontraktskopien av analysen.
 */
import assert from 'node:assert/strict';
import { test as it } from 'node:test';
import { litHybridMerker, litDekorasjoner } from '../../src/lib/lit-widgets.js';

const tekst = [
	'– Nå, når det',
	'BIBELREF | Jes 61,1-3',
	'Tekst **med fet** og *kursiv* og vers ^{1}',
	'## Overskrift',
	'[[F7]]', // ukjent syntaks — uendret
].join('\n');

// --- aktivLinje = -1 (alt skjult-art / ingen markør): bare ikke-aktiv
const a = litHybridMerker(tekst, -1);
const skjul = a.filter((x) => x.klasse === 'lit-skjul');
// '**'-delimiterne er skjult: 4 tegn
assert.equal(a.filter(x => x.klasse === 'lit-skjul' && tekst.slice(x.from, x.to) === '**').length, 2, 'fett tfyller 2 delimitere');
// '*' for kursiv er skjult (2 stk)
assert.equal(a.filter(x => x.klasse === 'lit-skjul' && tekst.slice(x.from, x.to) === '*').length, 2, 'kursiv har 2 delimitere');
// hevet: '^{' + '}' er skjult
assert.equal(a.filter(x => x.klasse === 'lit-skjul' && tekst.slice(x.from, x.to) === '^{').length, 1, 'sup Opening');
assert.equal(a.filter(x => x.klasse === 'lit-skjul' && tekst.slice(x.from, x.to) === '}').length, 1, 'sup closing');
// '# ' i overskrift skjules
assert.equal(a.filter(x => x.klasse === 'lit-skjul' && tekst.slice(x.from, x.to) === '## ').length, 1, 'overskrift-prefix ##');
// innholdet i **fett** har klassen lit-fet
const fet = a.find(x => x.klasse === 'lit-fet');
assert.ok(fet, 'lit-fet finnes');
assert.equal(tekst.slice(fet.from, fet.to), 'med fet', 'indre fet tekst');

// --- aktiv linje = linje 2 (0-basert): inline-områdene inkluderer delimitere (rå)
const b = litHybridMerker(tekst, 2);
const fetB = b.find(x => x.klasse === 'lit-fet');
assert.equal(tekst.slice(fetB.from, fetB.to), '**med fet**', 'aktiv linje viser rå syntaks + stil');
// og det er ingen skjul-områder øverst på aktive linje
const skB = b.filter(x => x.klasse === 'lit-skjul' && x.from >= 41 - 6 && x.to <= 41 + 60); // per nåværende text offset
assert.ok(skB.every(x => tekst.slice(x.from, x.to).includes('**') === false), 'ingen skjul på aktive (**-tegns område)');

// --- ingen tekst: tom liste
assert.deepEqual(litHybridMerker('', 0), []);
assert.equal(litDekorasjoner('BIBELREF | Jes 61,1-3').some(x => x.klasse === 'lit-bibel'), true, 'vanlig dekorasjon fortsatt like');

console.log('litHybridMerker: OK');

// --- WYSIWYG (fase 8): prefiksene skjules og verdien beholder fargen
const wTekst = 'ML | Justicen\nBIBELREF | Jes 61,1-3\n@NOTAT klokkeringing\n- punkt et\n';
{
  const w = litHybridMerker(wTekst, 0, true); // wysiwyg: skjul på ALLE linjer
  const skjulte = w.filter((x) => x.klasse === 'lit-skjul').map((x) => wTekst.slice(x.from, x.to));
  // 22.12: rolle-prefix vises nå som lit-rolle (lik visningen), ikke skjult
  assert.ok(!skjulte.includes('ML | '), 'rolle-prefix ikke lenger skjult');
  assert.ok(w.some((x) => x.klasse === 'lit-rolle' && wTekst.slice(x.from, x.to) === 'ML | '), 'rolle-prefix synlig som lit-rolle');
  assert.ok(skjulte.includes('BIBELREF | '), 'bibelref-prefix skjules');
  assert.ok(skjulte.some((s) => s.startsWith('@')), '@NOTAT skjules');
  // 22.12: liste-prefix skjules Nå med '–'-chip-erstatning (samme mønster
  // som de semantiske prefiksene) — rendringen matcher visningen
  assert.ok(skjulte.includes('- '), 'liste-prefix skjules med chip-erstatning');
  // verdien bærer fortsatt klasse
  const bibel = w.find((x) => x.klasse === 'lit-bibel');
  assert.ok(bibel && wTekst.slice(bibel.from, bibel.to).startsWith('Jes'), 'bibelverdi beholdt');
}
{
  // uten wysiwyg (vanlig hybrid): linje 0 er aktiv — prefiksene låter står
  const h = litHybridMerker(wTekst, 0, false);
  assert.ok(!h.some((x) => x.klasse === 'lit-skjul' && wTekst.slice(x.from, x.to) === 'ML |'), 'hybrid: aktiv linje beholder rolle-prefix');
}
console.log('wysiwyg-prefixes: OK');

// --- rolle-markering {{r}}L |{{/r}} (lit.js-serialiseringen)
{
  const rw = '{{r}}L |{{/r}} Det står skrevet';
  const a = litHybridMerker(rw, -1, true);
  const skj = a.filter((x) => x.klasse === 'lit-skjul').map((x) => rw.slice(x.from, x.to));
  assert.ok(skj.includes('{{r}}') && skj.includes('{{/r}}'), '{{r}}-wrappers skjules i WYSIWYG');
  const rl = a.find((x) => x.klasse === 'lit-rolle');
  assert.ok(rl && rw.slice(rl.from, rl.to) === 'L |', 'L | får lit-rolle');
}
console.log('rolle-spans: OK');

it('multilinje fet og kursiv formateres over linjeskift (22.12)', () => {
	const t = 'Første **fet over\nto linjer** her. *kursiv over\nlinjer* slutt.';
	const m = litDekorasjoner(t);
	const fet = m.filter((x) => x.klasse === 'lit-fet');
	const kur = m.filter((x) => x.klasse === 'lit-kursiv');
	assert.ok(fet.some((x) => t.slice(x.from, x.to).includes('\n')), 'fet over linjer: ' + JSON.stringify(fet));
	assert.ok(kur.some((x) => t.slice(x.from, x.to).includes('\n')), 'kursiv over linjer: ' + JSON.stringify(kur));
});

it('hybrid utenChips: chips skjult, ren stilsatt tekst (22.12)', () => {
	const t = '@NOTAT | Husk \u00e5 ringe\nBIBELREF | 2 Kor 5\n- punkt\n{{r}}Prest |{{/r}}\n**fet**';
	const hyb = litHybridMerker(t, -1, true, null, true);
	assert.ok(!hyb.some((m) => m.chip), 'ingen chip-felter i hybrid: ' + JSON.stringify(hyb.filter((m) => m.chip)));
	// prefiksene (BIBELREF | / @NOTAT | / - / {{r}}-tokens) er skjult
	const skj = hyb.filter((m) => m.klasse === 'lit-skjul');
	assert.ok(skj.length >= 5, 'prefikser/tokens skjult: ' + skj.length);
	// innholdet er stilsatt (rolle nedtonet, fet)
	assert.ok(hyb.some((m) => m.klasse === 'lit-notat'), 'notat-stil');
	assert.ok(hyb.some((m) => m.klasse === 'lit-rolle'), 'rolle-stil');
	assert.ok(hyb.some((m) => m.klasse === 'lit-fet'), 'fet-stil');
	// wysiwyg beholder chips
	const wy = litHybridMerker(t, -1, true, null, false);
	assert.ok(wy.some((m) => m.chip), 'chips i wysiwyg');
});

it('hybrid: refreng-tokens rå på markørlinjen (reveal), skjult ellers (22.12)', () => {
	const t = '{{refreng}}\nRefreng-linje\n{{/refreng}}\n\nVers';
	// markør på token-linjen (0-10): tokenet vises rå (cm-md-revealed)
	const hyb = litHybridMerker(t, -1, true, [{ from: 0, to: 10 }], true);
	assert.ok(hyb.some((m) => m.klasse === 'cm-md-revealed' && m.from <= 0 && m.to >= 10), 'token-linje rå i reveal-sonen: ' + JSON.stringify(hyb));
	// markør ellers: tokenene skjult (linjeskift inkludert), ingen chip i hybrid
	const hyb2 = litHybridMerker(t, -1, true, [{ from: t.indexOf('Vers'), to: t.length }], true);
	const skj = hyb2.filter((m) => m.klasse === 'lit-skjul');
	assert.ok(skj.length >= 2, 'åpnings- og lukkingstoken skjult: ' + JSON.stringify(skj));
	assert.ok(skj.every((m) => m.to > m.from), 'skjul-områdene krysser linjeskiftene');
	assert.ok(!hyb2.some((m) => m.chip), 'ingen chip i hybrid');
	// wysiwyg beholder chips
	const wy = litHybridMerker(t, -1, true, [{ from: t.indexOf('Vers'), to: t.length }], false);
	assert.ok(wy.some((m) => m.chip), 'chips i wysiwyg');
});

it('hybrid: ufullstendig refreng-par = begge ender ren tekst (22.12)', () => {
	// begynt sletting av åpningen: verken åpning eller lukking skjules
	const t2 = '{{refre\nRefreng-linje\n{{/refreng}}\n\nVers';
	const b = litHybridMerker(t2, -1, true, [{ from: 40, to: 44 }], true);
	assert.ok(!b.some((m) => m.klasse === 'lit-skjul' || m.klasse === 'cm-md-revealed'), 'ingen skjul/reveal ved ufullstendig åpning: ' + JSON.stringify(b));
	// begynt sletting av lukkingen: samme
	const t3 = '{{refreng}}\nRefreng-linje\n{{/refre\n\nVers';
	const c = litHybridMerker(t3, -1, true, [{ from: 40, to: 44 }], true);
	assert.ok(!c.some((m) => m.klasse === 'lit-skjul' || m.klasse === 'cm-md-revealed'), 'ingen skjul/reveal ved ufullstendig lukking');
	// komplett par: fortsatt skjult/reveal som før
	const t1 = '{{refreng}}\nRefreng-linje\n{{/refreng}}\n\nVers';
	const a = litHybridMerker(t1, -1, true, [{ from: 40, to: 44 }], true);
	assert.equal(a.filter((m) => m.klasse === 'lit-skjul').length, 2, 'komplett par: begge tokens skjult');
});
