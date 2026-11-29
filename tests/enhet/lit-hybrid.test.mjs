/**
 * Enhetstest: litHybridMerker (fase 7.3 — hybrid i CM6).
 * Detaljene kommer fra lit-widgets.js; her kontraktskopien av analysen.
 */
import assert from 'node:assert/strict';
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
