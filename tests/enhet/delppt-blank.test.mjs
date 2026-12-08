import { test } from 'node:test';
import assert from 'node:assert/strict';
import { delPptSegs, roleSegments, byggSlidePlan } from '../../src/lib/export.js';

test('delPptSegs: rolle f\u00f8rst i teksten gir ingen tom f\u00f8rstegruppe (blanke f\u00f8rsteslider)', () => {
	// Brukerens gudstjeneste 3. s\u00f8ndag i advent 2026: tekst som \u00e5pner med
	// rollemark\u00f8r — rolle-samh\u00f8righets-passet flyttet rollen til gruppe 2
	// og etterlot en TOM gruppe 1 = tom f\u00f8rsteslid.
	const t = '{{r}}A |{{/r}} Hellige Gud, v\u00e5r skaper, se i n\u00e5de til oss.\nVi har syndet mot deg og brutt dine bud.\nTilgi oss for Jesu Kristi skyld. Sett oss fri til \u00e5 tjene deg, verne om skaperverket og m\u00f8te v\u00e5r neste med kj\u00e6rlighet.';
	const grupper = delPptSegs(roleSegments(t), 38);
	assert.ok(grupper.length >= 1);
	for (const g of grupper) {
		assert.ok(g.length > 0, 'ingen tomme grupper');
		assert.ok(g.some((s) => s.text.trim()), 'ingen grupper med bare hvitrom');
	}
});

test('tomme grupper filtreres ogs\u00e5 n\u00e5r teksten slutter med rolle + innholdsskift', () => {
	const t = '{{r}}L |{{/r}} Den korsfestede og oppstandne Jesus Kristus har n\u00e5 gitt oss sin kropp.\n{{r}}L | {{/r}}Han styrke oss og holde oss oppe i en sann tro.\n{{r}}L |{{/r}} Fred v\u00e6re med dere.';
	const grupper = delPptSegs(roleSegments(t), 38);
	for (const g of grupper) assert.ok(g.some((s) => s.text.trim()));
});

test('salme med innhold borte (__visInnhold: false) og uten vedlegg gir ingen slides', () => {
	const svc = { name: 'T', sections: [{ title: 'I', items: [
		{ id: 'a', type: 'salme', heading: 'Salme mellom lesningene', text: '', salmeNr: '', salmeTittel: '', enabled: true, __visInnhold: false, alts: [] },
	] }] };
	const plan = byggSlidePlan(structuredClone(svc), { tomSlideModus: 'smart' });
	assert.equal(plan.filter((s) => !s.big).length, 0);
});

test('delPptSegs: ordbasert linjeanslag — rolle + lang førsterad deler AGNUS i to (rennet ut i bunnen av lysbildet)', () => {
	// 3. søndag i advent 2026, lysbilde 83: 'A |' + 66 tegn på første rad ble
	// anslått til 2 visuelle linjer (66 = 2 \u00d7 cpl) men brøt til 3 i PowerPoint
	// → 7 linjer på en 6-linjers slide. Ordbasert anslag + rolle-prefiks i
	// første rad gir deling i hele setninger.
	const t = '{{r}}A |{{/r}} Du Guds Lam, som bærer verdens synder, miskunne deg over oss.\nDu Guds Lam, som bærer verdens synder, miskunne deg over oss.\nDu Guds Lam, som bærer verdens synder, gi oss din fred.\n';
	const grupper = delPptSegs(roleSegments(t), 38);
	assert.equal(grupper.length, 2);
	const t1 = grupper[0].map((s) => s.text).join('');
	const t2 = grupper[1].map((s) => s.text).join('');
	assert.ok(t1.includes('miskunne deg over oss.'), 'første slide: rolle + hele første setning');
	assert.ok(t2.includes('gi oss din fred.'), 'andre slide: setning 2 og 3');
	assert.ok(!t2.includes('A |'), 'rollen følger ikke over');
});

test('delPptSegs: kort rollelinje (Kyrie) holdes fortsatt på én slide', () => {
	const t = '{{r}}A |{{/r}} Kyrie eleison. Gud Fader, miskunne deg.\nKriste eleison. Herre Krist, miskunne deg.\nKyrie eleison. Hellig Ånd, miskunne deg.';
	const grupper = delPptSegs(roleSegments(t), 38);
	assert.equal(grupper.length, 1);
});
