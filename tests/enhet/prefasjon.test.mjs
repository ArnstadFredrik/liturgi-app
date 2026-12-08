import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	prefTittel, aktuellTittel, prefGruppe, sorterPrefasjoner, prefasjonSeksjoner,
	oppdaterPrefasjonLedd, erPrefasjonLedd,
} from '../../src/lib/prefasjon.js';
import { BUILTIN_TEMPLATES } from '../../src/lib/data.js';

/** Ekte prefasjons-alternativer fra malen (demonstrasjonsdata). */
function prefasjonAlts() {
	for (const t of BUILTIN_TEMPLATES) {
		for (const sec of t.sections ?? []) {
			for (const it of sec.items ?? []) {
				if (it.id === 'nattverd-prefasjon') return it.alts.map((a) => ({ ...a }));
			}
		}
	}
	throw new Error('nattverd-prefasjon ikke funnet i BUILTIN_TEMPLATES');
}

test('prefTittel: kirkeårs-titler, nattverdbønn er generell, treenighet beholder subperiode', () => {
	assert.equal(prefTittel('Advent'), 'Advent');
	assert.equal(prefTittel('Treenighetstiden 2'), 'Treenighetstiden 2');
	assert.equal(prefTittel('Treenighetstiden 4'), 'Treenighetstiden 4');
	assert.equal(prefTittel('Nattverdbønn c (paulinske tekster)'), null);
	assert.equal(prefTittel('Allehelgensdag, martyrdager'), 'Allehelgensdag, martyrdager');
});

test('aktuellTittel: period-nøkkel og periodInfo-tekst (inkl. treenighet 1–4)', () => {
	assert.equal(aktuellTittel({ period: 'advent' }), 'Advent');
	assert.equal(aktuellTittel({ period: 'trinity', periodInfo: 'Treenighetstiden 2 går fra …' }), 'Treenighetstiden 2');
	assert.equal(aktuellTittel({ period: 'trinity' }), 'Treenighetstiden');
	assert.equal(aktuellTittel({ period: 'trinity', periodInfo: 'Allehelgensdagen …' }), 'Allehelgensdag, martyrdager');
});

test('sortering: aktuell kirkeår → Nattverdsbønner → andre kirkeårs prefasjoner', () => {
	const alts = prefasjonAlts();
	const k = { period: 'trinity', periodInfo: 'Treenighetstiden 3 går fra …' };
	const sortert = sorterPrefasjoner(alts, k);
	assert.equal(sortert[0].label, 'Treenighetstiden 3');
	assert.ok(sortert[1].label.startsWith('Nattverdbønn a'));
	assert.equal(sortert[1 + 7].label, 'Advent'); // første «andre» (original rekkefølge i gruppen)
	assert.ok(sortert[sortert.length - 1].label.startsWith('Allehelgen'));
	// original-listen røres ikke av sorteringen
	assert.equal(alts[0].label, 'Advent');
});

test('seksjoner: Aktuelt kirkeår / Nattverdsbønner / Andre kirkeårs prefasjoner', () => {
	const k = { period: 'advent', periodInfo: 'Advent går fra …' };
	const sortert = sorterPrefasjoner(prefasjonAlts(), k);
	const seksjoner = prefasjonSeksjoner(sortert, k);
	assert.deepEqual(seksjoner.map((s) => s.tittel),
		['Aktuelt kirkeår (Advent)', 'Nattverdsbønner', 'Andre kirkeårs prefasjoner']);
	assert.deepEqual(seksjoner[0].idx, [sortert.findIndex((o) => o.label === 'Advent')]);
	// seksjons-indeksene dekker alle alternativene nøyaktig én gang
	const alle = seksjoner.flatMap((s) => s.idx).sort((a, b) => a - b);
	assert.deepEqual(alle, sortert.map((_, i) => i));
});

test('oppdaterPrefasjonLedd: sorterer dokument-listen og velger aktuell prefasjon', () => {
	const it = { alts: prefasjonAlts(), selAlt: 12 };
	const k = { period: 'epiphany', periodInfo: 'Åpenbaringstiden går fra …' };
	const r = oppdaterPrefasjonLedd(it, k);
	assert.ok(r.endret);
	assert.equal(r.valgt, 'Åpenbaringstiden');
	assert.equal(it.alts[0].label, 'Åpenbaringstiden');
	assert.equal(it.alts[1].label, 'Nattverdbønn a (omarbeidet fra høymessen 1977)');
	assert.equal(it.selAlt, 0);
	// idempotent: nytt kall uten endring
	const r2 = oppdaterPrefasjonLedd(it, k);
	assert.ok(!r2.valgt);
});

test('oppdaterPrefasjonLedd: døve ledd røres ikke', () => {
	const it = { alts: [{ label: 'a', text: 'x' }, { label: 'b', text: 'y' }], selAlt: 0 };
	assert.equal(oppdaterPrefasjonLedd(it, { period: 'advent' }).valgt, null);
	assert.deepEqual(it.alts.map((a) => a.label), ['a', 'b']);
});

test('erPrefasjonLedd gjenkjenner malens ledd', () => {
	for (const t of BUILTIN_TEMPLATES) {
		for (const sec of t.sections ?? []) {
			for (const it of sec.items ?? []) {
				if (it.id === 'nattverd-prefasjon') assert.ok(erPrefasjonLedd(it));
			}
		}
	}
	assert.ok(!erPrefasjonLedd({ alts: [{ label: 'Bokmål', text: 'x' }] }));
});
