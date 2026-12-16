import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byggSlidePlan, lysbildeTallFor, byggPdfSider } from '../../src/lib/export.js';
import { vedleggProfil, vedleggSetProfil, vedleggMedieAdvarsel, medieEndelse, MEDIE_SPILLEBAR} from '../../src/lib/vedlegg.js';

const TREKK = (vedlegg, over = {}) => ({
	name: 'T', date: '',
	sections: [{ title: 'I. Samling', items: [
		{ id: 'x1', type: 'tekst', enabled: true, heading: 'Velkommen', text: 'Vi er samlet.', alts: [], ...over, vedlegg },
	] }],
});

test('vedlegg: bilde med m\u00e5l skjerm f\u00f8lger etter leddets innhold, notat trekkes med', () => {
	const v = { id: 'v1', navn: 'Bilde 1', fil: 'bilde1.png', type: 'bilde', maal: 'skjerm', notat: 'Vis under velkomsten', sider: [] };
	const plan = byggSlidePlan(TREKK([v]), { tomSlideModus: 'av', tekstSkala: 1 });
	const ved = plan.filter((p) => p.vedlegg);
	assert.equal(ved.length, 1);
	assert.equal(ved[0].vedlegg.id, 'v1');
	assert.equal(ved[0].notat, 'Vis under velkomsten');
	// innholdet kommer f\u00f8r vedlegget
	const idxTekst = plan.findIndex((p) => (Array.isArray(p.segs) ? p.segs.map((s) => s.text).join('') : p.segs ?? '').includes('Vi er samlet.'));
	const idxVed = plan.findIndex((p) => p.vedlegg);
	assert.ok(idxTekst !== -1 && idxVed > idxTekst, 'innhold f\u00f8r vedlegg: tekst=' + idxTekst + ' ved=' + idxVed);
});

test('vedlegg: m\u00e5l print kommer ikke p\u00e5 lysbildene (fase 2 h\u00e5ndterer print)', () => {
	const plan = byggSlidePlan(TREKK([{ id: 'v1', navn: 'PDF', fil: 'x.pdf', type: 'pdf', maal: 'print', notat: '' }]), { tomSlideModus: 'av', tekstSkala: 1 });
	assert.equal(plan.filter((p) => p.vedlegg).length, 0);
});

test('vedlegg: m\u00e5l begge gir skjerm-slidene (print h\u00e5ndteres i fase 2)', () => {
	const plan = byggSlidePlan(TREKK([{ id: 'v1', navn: 'Film', fil: 'film.mp4', type: 'video', maal: 'begge', notat: '' }]), { tomSlideModus: 'av', tekstSkala: 1 });
	assert.equal(plan.filter((p) => p.vedlegg).length, 1);
});

test('vedlegg: et ledd valgt bort f\u00e5r ikke sine medie-slides', () => {
	const plan = byggSlidePlan(TREKK([{ id: 'v1', navn: 'B', fil: 'b.png', type: 'bilde', maal: 'skjerm', notat: '' }], { enabled: false }), { tomSlideModus: 'av', tekstSkala: 1 });
	assert.equal(plan.filter((p) => p.vedlegg).length, 0);
});

test('vedlegg: uten vedlegg endres ingenting (regresjon)', () => {
	const plan = byggSlidePlan(TREKK([]), { tomSlideModus: 'av', tekstSkala: 1 });
	assert.ok(plan.length > 0);
	assert.equal(plan.filter((p) => p.vedlegg).length, 0);
});

test('vedlegg: manustall får thumbnail-nummeret når vedleggene er med', () => {
	const v = { id: 'v1', navn: 'B', fil: 'b.png', type: 'bilde', maal: 'skjerm', notat: '' };
	const svc = { name: 'T', date: '', sections: [{ title: 'I', items: [
		{ id: 'x1', type: 'tekst', enabled: true, heading: 'A', text: 'Første.', alts: [], vedlegg: [v] },
		{ id: 'x2', type: 'tekst', enabled: true, heading: 'B', text: 'Andre.', alts: [] },
	] }] };
	const plan = byggSlidePlan(svc, { tomSlideModus: 'av', tekstSkala: 1 });
	const ved = plan.find((p) => p.vedlegg);
	assert.ok(ved?.nokkel === '0:0', 'vedleggsslide har leddets nokkel');
	const tall = lysbildeTallFor(plan, svc);
	assert.deepEqual(tall['0:0'].map((t) => t.n), [2, 3]); // innhold + thumbnail
});

test('vedlegg: :ved av → manuset får bare første relevante tall', () => {
	const v = { id: 'v1', navn: 'B', fil: 'b.png', type: 'bilde', maal: 'skjerm', notat: '' };
	const svc = { name: 'T', date: '', sections: [{ title: 'I', items: [
		{ id: 'x1', type: 'tekst', enabled: true, heading: 'A', text: 'Første.', alts: [], vedlegg: [v], __vedleggAv: false },
	] }] };
	const plan = byggSlidePlan(svc, { tomSlideModus: 'av', tekstSkala: 1 });
	assert.equal(plan.filter((p) => p.vedlegg).length, 0);
	const tall = lysbildeTallFor(plan, svc);
	assert.deepEqual(tall['0:0'].map((t) => t.n), [2]);
});

test('vedlegg: tomt ledd med vedlegg gir INGEN tom markeringsslid — vedlegget er forste', () => {
	const v = { id: 'v1', navn: 'B', fil: 'b.png', type: 'bilde', maal: 'skjerm', notat: '' };
	const svc = { name: 'T', date: '', sections: [{ title: 'I', items: [
		{ id: 'x1', type: 'tekst', enabled: true, heading: 'A', text: '', alts: [], vedlegg: [v] },
	] }] };
	const plan = byggSlidePlan(svc, { tomSlideModus: 'av', tekstSkala: 1 });
	assert.equal(plan.filter((p) => p.vedlegg).length, 1);
	// ingen tom ledd-slide (markeringssliden er borte): verbare tittelslidet og vedlegget
	const tomme = plan.filter((s) => !s.blank && !s.big && !s.vedlegg && (
		typeof s.segs === 'string' ? !s.segs : (s.segs ?? []).every((x) => !x.text)));
	assert.equal(tomme.length, 0);
	const ved = plan.findIndex((s) => s.vedlegg);
	assert.equal(ved, 1); // tittelslidet (0) + vedlegget som forste ledd-slide
	const tall = lysbildeTallFor(plan, svc);
	assert.equal(tall['0:0'].length, 1); // manustallet havner p vedleggs-sliden
});

test('vedlegg: `:ved` i valgsett tar vedleggene ut av plan og print', () => {
	const v = { id: 'v1', navn: 'B', fil: 'b.png', type: 'bilde', maal: 'skjerm', notat: '' };
	const svc = { name: 'T', date: '', sections: [{ title: 'I', items: [
		{ id: 'x1', type: 'tekst', enabled: true, heading: 'A', text: 'Tekst.', alts: [], vedlegg: [v], __vedleggAv: false },
	] }] };
	const plan = byggSlidePlan(svc, { tomSlideModus: 'av', tekstSkala: 1 });
	assert.equal(plan.filter((p) => p.vedlegg).length, 0);
});

test('vedlegg: plassering før innholdet (som innledning)', () => {
	const v = { id: 'v1', navn: 'B', fil: 'b.png', type: 'bilde', maal: 'skjerm', notat: '' };
	const svc = { name: 'T', date: '', sections: [{ title: 'I', items: [
		{ id: 'x1', type: 'tekst', enabled: true, heading: 'A', text: 'Kontent.', alts: [], vedSted: 'foer', vedlegg: [v] },
	] }] };
	const plan = byggSlidePlan(svc, { tomSlideModus: 'av', tekstSkala: 1 });
	const idxVed = plan.findIndex((p) => p.vedlegg);
	const idxTekst = plan.findIndex((p) => (Array.isArray(p.segs) ? p.segs.map((s) => s.text).join('') : p.segs ?? '').includes('Kontent.'));
	assert.ok(idxVed !== -1 && idxVed < idxTekst, 'vedlegg før innholdet');
});

test('vedlegg: standardplassering er etter innholdet', () => {
	const v = { id: 'v1', navn: 'B', fil: 'b.png', type: 'bilde', maal: 'skjerm', notat: '' };
	const svc = { name: 'T', date: '', sections: [{ title: 'I', items: [
		{ id: 'x1', type: 'tekst', enabled: true, heading: 'A', text: 'Kontent.', alts: [], vedlegg: [v] },
	] }] };
	const plan = byggSlidePlan(svc, { tomSlideModus: 'av', tekstSkala: 1 });
	const idxVed = plan.findIndex((p) => p.vedlegg);
	const idxTekst = plan.findIndex((p) => (Array.isArray(p.segs) ? p.segs.map((s) => s.text).join('') : p.segs ?? '').includes('Kontent.'));
	assert.ok(idxVed !== -1 && idxVed > idxTekst, 'vedlegg etter innholdet');
});

test('vedlegg: pdf-sider kommer i print som egne bilder (full bredde, små med thumbnails)', () => {
	const v = { id: 'v1', navn: 'Sangbok', fil: 'sang.pdf', type: 'pdf', maal: 'skjerm', notat: '' };
	const svc = { name: 'T', date: '', sections: [{ title: 'I', items: [
		{ id: 'x1', type: 'tekst', enabled: true, heading: 'A', text: 'Første.', alts: [], vedlegg: [v] },
	] }] };
	const data = { 'sang.pdf': { sider: ['data:image/jpeg;base64,AAAA', 'data:image/jpeg;base64,BBBB'] } };
	const sider = byggPdfSider(svc, false, { storrelse: 'A4', vedleggData: data }).sider;
	const ops = sider.flatMap((s) => s.ops.filter((op) => op.type === 'bilde'));
	assert.equal(ops.length, 2);
	assert.ok(ops[0].w > 100, 'full bredde uten thumbnails');
	const sma = byggPdfSider(svc, false, { storrelse: 'A4', vedleggThumb: true, vedleggData: data }).sider;
	const ops2 = sma.flatMap((s) => s.ops.filter((op) => op.type === 'bilde'));
	assert.equal(ops2.length, 2);
	assert.ok(ops2[0].w < 60, 'små thumbnails med bryteren på');
});

test('vedlegg: print-session beholder sidens aspektforhold (pw/ph)', () => {
	const v = { id: 'v1', navn: 'Sangbok', fil: 'sang.pdf', type: 'pdf', maal: 'skjerm', notat: '' };
	const svc = { name: 'T', date: '', sections: [{ title: 'I', items: [
		{ id: 'x1', type: 'tekst', enabled: true, heading: 'A', text: 'Første.', alts: [], vedlegg: [v] },
	] }] };
	// A4-portrett: 1190x1684 px (aspekt 1.415)
	const d = { 'sang.pdf': { sider: ['data:image/jpeg;base64,AAAA'], pw: 1190, ph: 1684 } };
	const sider = byggPdfSider(svc, false, { storrelse: 'A4', vedleggData: d }).sider;
	const op = sider.flatMap((s) => s.ops.filter((op2) => op2.type === 'bilde'))[0];
	assert.ok(Math.abs(op.h / op.w - 1684 / 1190) < 0.01, 'aspekt ' + (op.h / op.w).toFixed(3));
});

test('vedlegg: KRAV 16.12 — fler-sides pdf gir \u00e9n plan-entry per side (stabile tall)', () => {
	const v = { id: 'v1', navn: 'Sangbok', fil: 'sang.pdf', type: 'pdf', maal: 'skjerm', notat: '' };
	const svc = { name: 'T', date: '', sections: [{ title: 'I', items: [
		{ id: 'x1', type: 'tekst', enabled: true, heading: 'A', text: 'F\u00f8rste.', alts: [], vedlegg: [v] },
		{ id: 'x2', type: 'tekst', enabled: true, heading: 'B', text: 'Andre.', alts: [] },
	] }] };
	const data = { 'sang.pdf': { sider: ['data:image/jpeg;base64,AAAA', 'data:image/jpeg;base64,BBBB', 'data:image/jpeg;base64,CCCC'] } };
	const plan = byggSlidePlan(structuredClone(svc), { tomSlideModus: 'av', tekstSkala: 1, vedleggData: data });
	// 1: tittel, 2: F\u00f8rste, 3-5: pdf-sidene, 6: Andre
	const ved = plan.filter((p) => p.vedlegg);
	assert.equal(ved.length, 3, '\u00e9n entry per side');
	assert.deepEqual(ved.map((p) => p.side), [1, 2, 3]);
	assert.deepEqual(ved.map((p) => p.nr), [3, 4, 5]);
	// Andre leddet f\u00e5r slide 6 (ikke 4 som f\u00f8r — forskyvningen er borte)
	const tall = lysbildeTallFor(plan, structuredClone(svc), { storrelse: 38, visLeddtitler: false });
	assert.deepEqual(tall['0:1'].map((t) => t.n), [6]);
	// vedleggs-listen: per vedlegg, per side
	assert.deepEqual(tall.vedleggs['0:0'], [[3, 4, 5]]);
	// KRAV 16.12-regresjon: konsumentene leser lysPpt.vedleggs (ikke roten) —
	// kartet m\u00e5 ligge p\u00e5 lysPpt-objektet ogs\u00e5 n\u00e5r ppt-param er sendt
	assert.deepEqual(tall.lysPpt.vedleggs['0:0'], [[3, 4, 5]]);
});

test('vedlegg: kun-vedlegg-ledd (ingen tittel/tekst) f\u00e5r side-numre i manuset', () => {
	const v = { id: 'v1', navn: 'Sangbok', fil: 'sang.pdf', type: 'pdf', maal: 'skjerm', notat: '' };
	const svc = { name: 'T', date: '', sections: [{ title: 'I', items: [
		{ id: 'x1', type: 'tekst', enabled: true, heading: '', text: '', alts: [], vedlegg: [v] },
		{ id: 'x2', type: 'tekst', enabled: true, heading: 'B', text: 'Andre.', alts: [] },
	] }] };
	const data = { 'sang.pdf': { sider: ['data:image/jpeg;base64,AAAA', 'data:image/jpeg;base64,BBBB'] } };
	const plan = byggSlidePlan(structuredClone(svc), { tomSlideModus: 'av', tekstSkala: 1, vedleggData: data });
	const ved = plan.filter((p) => p.vedlegg);
	assert.deepEqual(ved.map((p) => p.nr), [2, 3]);
	assert.deepEqual(ved.map((p) => p.side), [1, 2]);
	const tall = lysbildeTallFor(plan, structuredClone(svc));
	assert.deepEqual(tall.vedleggs['0:0'], [[2, 3]]);
	// neste ledd f\u00e5r 4 (ikke forskj\u00f8vet)
	assert.deepEqual(tall['0:1'].map((t) => t.n), [4]);
});

test('vedlegg: profil-modellen (v.profiler) + synk med eksportprofilene', () => {
	const v1 = { id: 'v1', fil: 'a.png', type: 'bilde', profiler: ['Skjerm'] };
	assert.ok(vedleggProfil(v1, 'Skjerm'));
	assert.ok(!vedleggProfil(v1, 'Menighet'), 'ikke i Menighet');
	const v2 = { id: 'v2', fil: 'b.png', type: 'bilde', profiler: ['Menighet'] };
	assert.ok(!vedleggProfil(v2, 'Skjerm'), 'ikke på lysbildene');
	assert.ok(vedleggProfil(v2, 'Menighet'));
});

test('vedlegg: legacy maal fortsatt lenient for print (gamle dokumenter)', () => {
	const v = { id: 'v1', fil: 'a.png', type: 'bilde', maal: 'skjerm' };
	assert.ok(vedleggProfil(v, 'Skjerm'));
	assert.ok(vedleggProfil(v, 'Prest'), 'print tok med alle før profil-modellen');
	assert.ok(!vedleggProfil({ ...v, maal: 'print' }, 'Skjerm'));
});

test('vedlegg: vedleggSetProfil holder profiler og maal i sync begge veier', () => {
	const v = { id: 'v1', fil: 'a.png', type: 'bilde', maal: 'skjerm' };
	vedleggSetProfil(v, 'Menighet', true);
	assert.deepEqual([...new Set(v.profiler)].sort(), ['Menighet', 'Skjerm']);
	assert.equal(v.maal, 'begge');
	vedleggSetProfil(v, 'Skjerm', false);
	assert.deepEqual(v.profiler, ['Menighet']);
	assert.equal(v.maal, 'print');
});

test('vedlegg: profiler uten Skjerm gir ingen vedleggs-slides i skjerm-planen', () => {
	const v = { id: 'v1', navn: 'B', fil: 'b.png', type: 'bilde', profiler: ['Menighet'], notat: '' };
	const plan = byggSlidePlan(TREKK([v]), { tomSlideModus: 'av', tekstSkala: 1 });
	assert.equal(plan.filter((p) => p.vedlegg).length, 0);
});

test('vedlegg: print-banen respekterer __eksProfil fra klonen (profil-filter)', () => {
	const vSkjerm = { id: 'v1', navn: 'Bare skjerm', fil: 's.pdf', type: 'pdf', profiler: ['Skjerm'], notat: '' };
	const vMenighet = { id: 'v2', navn: 'Menighet', fil: 'm.pdf', type: 'pdf', profiler: ['Menighet'], notat: '' };
	const svc = { name: 'T', date: '', sections: [{ title: 'I', items: [
		{ id: 'x1', type: 'tekst', enabled: true, heading: 'A', text: 'Første.', alts: [], vedlegg: [vSkjerm, vMenighet] },
	] }] };
	const data = { 's.pdf': { sider: ['data:image/jpeg;base64,AAAA'] }, 'm.pdf': { sider: ['data:image/jpeg;base64,BBBB'] } };
	// Menighet-profilen: bare vMenighet
	const menighet = byggPdfSider({ ...svc, __eksProfil: 'Menighet' }, false, { storrelse: 'A4', vedleggData: data }).sider;
	const opsMen = menighet.flatMap((s) => s.ops.filter((op) => op.type === 'bilde'));
	assert.equal(opsMen.length, 1, 'kun Menighet-vedlegget i Menighet-profilen');
	// Skjerm-profilen: bare vSkjerm
	const skjerm = byggPdfSider({ ...svc, __eksProfil: 'Skjerm' }, false, { storrelse: 'A4', vedleggData: data }).sider;
	const opsSkj = skjerm.flatMap((s) => s.ops.filter((op) => op.type === 'bilde'));
	assert.equal(opsSkj.length, 1, 'kun Skjerm-vedlegget i Skjerm-profilen');
	// uten __eksProfil (direkte kall/legacy): alle med
	const alle = byggPdfSider(svc, false, { storrelse: 'A4', vedleggData: data }).sider;
	assert.equal(alle.flatMap((s) => s.ops.filter((op) => op.type === 'bilde')).length, 2);
});

test('medie-advarsel: MOV/AVI/manglende endelse advares, MP4/M4V ikke', () => {
	assert.equal(vedleggMedieAdvarsel({ type: 'video', fil: 'prosesjon.mp4' }), null);
	assert.equal(vedleggMedieAdvarsel({ type: 'video', fil: 'film.m4v' }), null);
	assert.ok(vedleggMedieAdvarsel({ type: 'video', fil: 'film.mov' }).includes('MOV'), 'MOV advarsel');
	assert.ok(vedleggMedieAdvarsel({ type: 'video', fil: 'film.avi' }).includes('AVI'));
	assert.ok(vedleggMedieAdvarsel({ type: 'video', fil: 'utenendelse' }).includes('endelse'));
	assert.equal(vedleggMedieAdvarsel({ type: 'lyd', fil: 'orgel.mp3' }), null);
	assert.ok(vedleggMedieAdvarsel({ type: 'lyd', fil: 'orgel.wav' }).includes('WAV'));
	// pdf/bilde/lenke røres ikke
	assert.equal(vedleggMedieAdvarsel({ type: 'bilde', fil: 'a.png' }), null);
	assert.equal(vedleggMedieAdvarsel({ type: 'pdf', fil: 'a.pdf' }), null);
});

test('medieEndelse: endelsen fra filnavnet (små bokstaver)', () => {
	assert.equal(medieEndelse({ fil: 'Film.MOV' }), 'mov');
	assert.equal(medieEndelse({ fil: 'ingen' }), '');
});

test('vedlegg: notater per side (sideNotater) — per-side entries f\u00e5r sitt notat', () => {
	const v = { id: 'v1', navn: 'Skannet pdf', fil: 'skann.pdf', type: 'pdf', maal: 'skjerm', notat: 'Felles notat', sideNotater: { 2: 'Notat kun til side 2' }, sider: [] };
	const plan = byggSlidePlan(TREKK([v]), { tomSlideModus: 'av', tekstSkala: 1, vedleggData: { 'skann.pdf': { sider: ['d1', 'd2', 'd3'] } } });
	const ved = plan.filter((s) => s.vedlegg && s.vedlegg.fil === 'skann.pdf');
	assert.equal(ved.length, 3);
	assert.equal(ved[0].notat, 'Felles notat', 'side 1 fallback til vedleggets notat');
	assert.equal(ved[1].notat, 'Notat kun til side 2', 'side 2 har eget notat');
	assert.equal(ved[2].notat, 'Felles notat', 'side 3 fallback');
	assert.equal(ved[1].side, 2);
});
