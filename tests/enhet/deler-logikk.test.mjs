import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	secAlternativer, erStyrt, includeItem, includeSection,
	malAlternativer, filterTemplateItems, markValgtBorte, valgLeddStandard, byttDelGruppe } from '../../src/lib/deler-logikk.js';

/** Alternativ/variasjon-logikk for hoveddeler OG enkeltledd:
 *  - hoveddel styrt av alternativ/variasjon → ALLE ledd følger med
 *  - hoveddel uten merke → alternativ/variasjon gjelder per ledd
 *  - valgfrie ledd (optional) tas bare med når de er valgt i «Opprett» */

const mal = {
	alternativer: ['dåp', 'konfirmasjon'],
	delGrupper: ['kirke', 'kapell'],
	sections: [
		{ // styrt hoveddel: alle ledd følger
			title: 'I. Samling', alternativer: ['dåp'],
			items: [{ id: 'a1', heading: 'Inngang' }, { id: 'a2', heading: 'Valgfri', optional: true }]
		},
		{ // ustyrta hoveddel: leddene merkes hver for seg
			title: 'II. Ordning',
			items: [
				{ id: 'b1', heading: 'Fast ledd' },
				{ id: 'b2', heading: 'Alternativt ledd', alternativer: ['konfirmasjon'] },
				{ id: 'b3', heading: 'Kapell-ledd', delGruppe: 'kapell' },
				{ id: 'b4', heading: 'Valgfritt ledd', optional: true }
			]
		}
	]
};

test('secAlternativer støtter array og gammel enkelt-streng', () => {
	assert.deepEqual(secAlternativer({ alternativer: ['dåp', ''] }), ['dåp']);
	assert.deepEqual(secAlternativer({ alternativ: 'dåp' }), ['dåp']);
	assert.deepEqual(secAlternativer({}), []);
	assert.deepEqual(secAlternativer(null), []);
});

test('erStyrt: merke med alternativ eller delGruppe styrer hoveddelen', () => {
	assert.equal(erStyrt({ alternativer: ['dåp'] }), true);
	assert.equal(erStyrt({ delGruppe: 'kapell' }), true);
	assert.equal(erStyrt({}), false);
	assert.equal(erStyrt({ alternativ: 'dåp' }), true); // bakoverkompatibelt
});

test('styrt hoveddel: alle ledd følger, ustyrt: leddene filtreres hver for seg', () => {
	const include = { dåp: true, konfirmasjon: true };
	// styrt hoveddel — ingen ledd-filtrering (filterTemplateItems brukes ikke)
	const valgt = 'kapell';
	const ustyrt = mal.sections[1];
	assert.deepEqual(
		filterTemplateItems(ustyrt.items, include, valgt).map((i) => i.id),
		['b1', 'b2', 'b3', 'b4'] // b2 med (konfirmasjon på), b3 med (kapell valgt); optional håndteres av filterValgfrie
	);
});

test('alternativ av ved oppretting fjerner merkede enkeltledd', () => {
	const include = { dåp: true, konfirmasjon: false };
	const ustyrt = mal.sections[1];
	assert.deepEqual(
		filterTemplateItems(ustyrt.items, include, 'kirke').map((i) => i.id),
		['b1', 'b4'] // b2 ut (alternativ av), b3 ut (annen variasjon); optional håndteres av filterValgfrie
	);
});

test('markValgtBorte: valgfrie ledd som ikke er valgt markeres valgt bort (enabled=false)', () => {
	// instansierte kopier (som newServiceFromTemplate lager): tplId + optional
	const instansiert = mal.sections[1].items.map((it) => ({
		id: 'i' + it.id, tplId: it.id, optional: !!it.optional, enabled: true, heading: it.heading
	}));
	markValgtBorte(instansiert, new Set(['b4']));
	assert.ok(instansiert[3].enabled, 'b4 valgt — med');          // b4 = Valgfritt ledd
	assert.equal(instansiert[0].enabled, true, 'b1 er ikke optional');
	assert.equal(instansiert[1].enabled, true, 'b2 er ikke optional');
});

test('markValgtBorte: uten valgLedd-sett kommer alle valgfrie ledd valgt bort', () => {
	const instansiert = mal.sections[1].items.map((it) => ({
		id: 'i' + it.id, tplId: it.id, optional: !!it.optional, enabled: true, heading: it.heading
	}));
	markValgtBorte(instansiert, null);
	assert.equal(instansiert[3].enabled, false, 'b4 valgt bort');
	// styrt hoveddel: a2 er valgfri der — samme logikk
	const a = [{ id: 'x', tplId: 'a2', optional: true, enabled: true }];
	markValgtBorte(a, new Set());
	assert.equal(a[0].enabled, false, 'a2 valgt bort i styrt hoveddel også');
});

test('malAlternativer samler merker fra hoveddeler OG enkeltledd', () => {
	const kat = malAlternativer(mal);
	for (const t of ['dåp', 'konfirmasjon']) assert.ok(kat.includes(t), t);
	assert.ok(kat.includes('nattverd') === false);
	// tittel-regler fortsatt med
	assert.ok(malAlternativer({ sections: [{ title: 'Dåp', items: [] }] }).includes('dåp'));
});

test('includeSection: tittel-reglene (Dåp/nattverd) gjelder fortsatt hoveddeler', () => {
	assert.equal(includeSection({ title: 'Dåp' }, { dåp: false }), false);
	assert.equal(includeSection({ title: 'Dåp', alternativer: [] }, { dåp: true }), true);
	assert.equal(includeItem({ alternativer: ['dåp'] }, { dåp: false }), false);
	// tittel-regler skal IKKE gjelde enkeltledd
	assert.equal(includeItem({ heading: 'Dåp' }, { dåp: false }), true);
});

test('valgLeddStandard: malens valgStandard-flagg styrer nar de finnes', () => {
	const mal = {
		sections: [{ title: 'I', items: [
			{ id: 'a', heading: 'Fast' },
			{ id: 'b', heading: 'Valgfri, standard med', optional: true, valgStandard: true },
			{ id: 'c', heading: 'Valgfri, ikke standard', optional: true },
			{ id: 'd', heading: 'Valgfri, eksplisitt ikke', optional: true, valgStandard: false }
		] }]
	};
	// flagg finnes: de styrer, uansett original eller brukermal
	assert.deepEqual(valgLeddStandard(mal, true), ['b']);
	assert.deepEqual(valgLeddStandard(mal, false), ['b']);
	// ingen flagg: originalmaler arver «alle valgfrie med», brukermaler far ingen
	const uflagget = {
		sections: [{ title: 'I', items: [
			{ id: 'x', heading: 'Valgfri', optional: true },
			{ id: 'y', heading: 'Ogsaa valgfri', optional: true }
		] }]
	};
	assert.deepEqual(valgLeddStandard(uflagget, true), ['x', 'y']);
	assert.deepEqual(valgLeddStandard(uflagget, false), []);
	assert.deepEqual(valgLeddStandard({}, true), []);
});


// --- kirurgisk gruppebytte (22.12) ---
const instantiate = (ml) => ({ ...ml, id: ml.id + '-x', tplId: ml.id, enabled: true });

test('byttDelGruppe: nøytrale ledd beholdes som SAMME objekter (bibeltekster/egne inngresser)', () => {
	const malItems = [
		{ id: 't1', heading: 'Innledning' },
		{ id: 't2', heading: 'Bakke-ingress', delGruppe: 'bakke' },
		{ id: 't3', heading: 'Gyland-ingress', delGruppe: 'gyland' },
		{ id: 't4', heading: 'Skriftlesning' },
	];
	const dok = [
		{ id: 'd1', tplId: 't1', heading: 'Innledning (redigert)' },
		{ id: 'd2', tplId: 't2', heading: 'Bakke-ingress' },
		{ id: 'd4', tplId: 't4', heading: 'Skriftlesning', text: 'Hentet bibeltekst' },
		{ id: 'dx', heading: 'Egen inngress lagt inn manuelt' },
	];
	const ut = byttDelGruppe(dok, malItems, 'gyland', instantiate);
	// nøytrale + egne: SAMME objektreferanser (urørt)
	assert.ok(ut.includes(dok[0]), 'redigert innledning beholdt');
	assert.ok(ut.includes(dok[2]), 'bibeltekst beholdt');
	assert.ok(ut.includes(dok[3]), 'egen inngress beholdt');
	// gammel variant (bakke): deaktivert, men ligger fortsatt i filen (26.12)
	const bakke = ut.find((x) => x.tplId === 't2');
	assert.ok(bakke, 'bakke-ledd ligger fortsatt i filen');
	assert.equal(bakke.enabled, false, 'bakke-ledd er deaktivert');
	// ny variant (gyland) lagt ferskt inn
	const gyland = ut.find((x) => x.tplId === 't3');
	assert.ok(gyland, 'gyland-ledd inn');
	// plassering: mellom innledning og skriftlesning (malens rekkefølge)
	assert.ok(ut.indexOf(gyland) > ut.indexOf(dok[0]) && ut.indexOf(gyland) < ut.indexOf(dok[2]), 'gyland på malens plass');
});

test('byttDelGruppe: gruppe-ledd som allerede finnes dupliseres ikke', () => {
	const malItems = [
		{ id: 't1', heading: 'Ingress', delGruppe: 'bakke' },
	];
	const dok = [{ id: 'd1', tplId: 't1', heading: 'Bakke-ingress (redigert)' }];
	const ut = byttDelGruppe(dok, malItems, 'bakke', instantiate);
	assert.equal(ut.length, 1);
	assert.equal(ut[0], dok[0], 'eksisterende beholdt (ikke re-instantiert)');
});
