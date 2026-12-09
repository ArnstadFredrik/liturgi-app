import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kopiStatus, markerHentet, harDynamiskeLedd } from '../../src/lib/kopi-status.js';

const ledd = (id, heading, type = 'tekst') => ({ id, heading, type });

test('kopiStatus: ingen kopiertFra-logg — null (ingen indikator)', () => {
	const svc = { date: '2026-12-13', sections: [{ items: [ledd('a', 'Preken')] }] };
	assert.equal(kopiStatus(svc), null);
});

test('kopiStatus: samme dato og kirkeårsdag — null (brukerkrav: to gudstjenester samme søndag)', () => {
	const svc = {
		date: '2026-12-13', kirkeaar: { name: '3. s. i advent' },
		kopiertFra: { dato: '2026-12-13', kirkeaar: '3. s. i advent', bibelHentet: false, bonnHentet: false },
		sections: [{ items: [ledd('a', 'Første lesning', 'lesning')] }]
	};
	assert.equal(kopiStatus(svc), null);
});

test('kopiStatus: endret dato — lesningsledd og dagens-bønn-ledd flagges', () => {
	const svc = {
		date: '2026-12-20', kirkeaar: { name: '4. s. i advent' },
		kopiertFra: { dato: '2026-12-13', kirkeaar: '3. s. i advent', bibelHentet: false, bonnHentet: false },
		dagensBønn: [{ leddId: 'bonn1' }],
		sections: [{ items: [
			ledd('l1', 'Første lesning', 'lesning'),
			ledd('bonn1', 'Dagens bønn/Samlingsbønn'),
			ledd('x', 'Inngangssalme', 'salme')
		] }]
	};
	const st = kopiStatus(svc);
	assert.ok(st);
	assert.deepEqual(st.bibelLedd, ['Første lesning']);
	assert.deepEqual(st.bonnLedd, ['Dagens bønn/Samlingsbønn']);
});

test('kopiStatus: hentet bibel på nytt — bare bønn-flagget gjenstår', () => {
	const svc = {
		date: '2026-12-20', kirkeaar: null,
		kopiertFra: { dato: '2026-12-13', kirkeaar: '3. s. i advent', bibelHentet: true, bonnHentet: false },
		dagensBønn: [{ leddId: 'bonn1' }],
		sections: [{ items: [ledd('l1', 'Evangelium', 'lesning'), ledd('bonn1', 'Dagens bønn')] }]
	};
	const st = kopiStatus(svc);
	assert.deepEqual(st.bibelLedd, []);
	assert.deepEqual(st.bonnLedd, ['Dagens bønn']);
});

test('markerHentet: begge hentet — kopiertFra fjernes (indikatoren forsvinner)', () => {
	const svc = {
		date: '2026-12-20',
		kopiertFra: { dato: '2026-12-13', kirkeaar: '3. s. i advent', bibelHentet: false, bonnHentet: false },
		sections: []
	};
	markerHentet(svc, 'bibel');
	assert.ok(svc.kopiertFra);
	markerHentet(svc, 'bonn');
	assert.equal(svc.kopiertFra, undefined);
	assert.equal(kopiStatus(svc), null);
});

test('kopiStatus: ingress-ledd og salmer teller ikke som lesningsledd', () => {
	const svc = {
		date: '2026-12-24', kopiertFra: { dato: '2026-12-13', kirkeaar: null, bibelHentet: false, bonnHentet: false },
		sections: [{ items: [
			ledd('i', 'Ingress til første lesning'),
			ledd('s', 'Inngangssalme', 'salme')
		] }]
	};
	assert.equal(kopiStatus(svc), null); // ingen dynamiske ledd — ingen indikator
});

test('harDynamiskeLedd: koblinger + heuristikk', () => {
	const svc = {
		sections: [{ items: [ledd('a', 'Preken'), ledd('b', 'Dagens bønn')] }],
		dagensBønn: [{ leddId: 'a' }]
	};
	const h = harDynamiskeLedd(svc);
	assert.equal(h.bibel, false);
	assert.equal(h.bonn, true);
});
