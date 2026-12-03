import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byggSlidePlan, instrAktiv } from '../../src/lib/export.js';

test('instrAktiv: av/p\u00e5 \u2014 legacy-felter er p\u00e5, instrPaa=false er av, tomme felter teller ikke', () => {
	// legacy: felt med tekst, ingen instrPaa-flagg \u2192 med
	assert.equal(instrAktiv({ instr: 'Syng mens inngangen g\u00e5r' }, true), true);
	// tomt/whitespace-felt \u2192 aldri no innhold
	assert.equal(instrAktiv({ instr: '' }, true), false);
	assert.equal(instrAktiv({ instr: '  ' }, true), false);
	// instrPaa=false skjuler selv med tekst (av-modus)
	assert.equal(instrAktiv({ instr: 'Syng', instrPaa: false }, true), false);
	// instrPaa\u00a0true + tekst \u2192 med
	assert.equal(instrAktiv({ instr: 'Syng', instrPaa: true }, true), true);
	// profilbryteren (showInstr) av \u2192 aldri
	assert.equal(instrAktiv({ instr: 'Syng', instrPaa: true }, false), false);
});

test('byggSlidePlan: instr med instrPaa=false kommer ikke p\u00e5 lysbildene selv med showInstr', () => {
	const svc = {
		name: 'T', date: '',
		sections: [{ title: 'I', items: [{
			id: 'x1', type: 'tekst', enabled: true, heading: 'Velkommen',
			instr: 'alle reiser seg', instrPaa: false, text: 'Vi begynner.', alts: [],
		}] }],
	};
	const plan = byggSlidePlan(svc, { tomSlideModus: 'av', showInstr: true, tekstSkala: 1 });
	const tekst = plan.map((p) => (Array.isArray(p.segs) ? p.segs.map((s) => s.text).join('') : p.segs ?? '')).join(' ');
	assert.ok(tekst.includes('Vi begynner.'));
	assert.ok(!tekst.includes('alle reiser seg'), 'instruks med p\u00e5 = av kom med: ' + tekst);
});

test('byggSlidePlan: @NOTAT i salmeteksten strippes n\u00e5r showInstr er av, tas n\u00e5r den er p\u00e5', () => {
	const svc = {
		name: 'T', date: '',
		sections: [{ title: 'I', items: [{
			id: 's1', type: 'salme', enabled: true, heading: 'Salme', salmeNr: '', salmeTittel: '',
			text: '1 N\u00e5 er den hellige time.\n@NOTAT Korsang mellom versene\nVi st\u00e5r i stjerneskinn',
			alts: [],
		}] }],
	};
	const av = byggSlidePlan(svc, { tomSlideModus: 'av', showInstr: false, tekstSkala: 1 });
	const tAv = av.map((p) => (Array.isArray(p.segs) ? p.segs.map((s) => s.text).join('') : p.segs ?? '')).join(' ');
	assert.ok(tAv.includes('Vi st\u00e5r i stjerneskinn'), 'salmeteksten m\u00e5 fortsatt v\u00e6re med');
	assert.ok(!tAv.includes('Korsang mellom versene'), '@NOTAT i salmeteksten kom med med showInstr av: ' + tAv);

	const paa = byggSlidePlan(svc, { tomSlideModus: 'av', showInstr: true, tekstSkala: 1 });
	const tPaa = paa.map((p) => (Array.isArray(p.segs) ? p.segs.map((s) => s.text).join('') : p.segs ?? '')).join(' ');
	assert.ok(tPaa.includes('Korsang mellom versene'), '@NOTAT i salmeteksten forsvant med showInstr p\u00e5');
});
