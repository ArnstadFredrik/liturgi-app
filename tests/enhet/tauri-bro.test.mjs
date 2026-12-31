import { test } from 'node:test';
import assert from 'node:assert/strict';

// Mock av Tauri-runtime: @tauri-apps/api/core invoke kaller
// window.__TAURI_INTERNALS__.invoke(cmd, args) — vi fanger kontrakten.
const kall = [];
globalThis.window = globalThis;
globalThis.__TAURI_INTERNALS__ = {
	invoke: async (cmd, args) => {
		kall.push([cmd, args]);
		return { ok: true };
	}
};

const { installerTauriBridge } = await import('../../src/lib/tauri-bridge.js');

test('bro: no-op uten Tauri (web/Pages)', () => {
	delete globalThis.window;
	installerTauriBridge();
	assert.equal(globalThis.window?.liturgi, undefined);
	globalThis.window = globalThis;
});

test('bro: installerer mot Tauri og mapper fase 1+2-kontrakten', async () => {
	installerTauriBridge();
	const l = window.liturgi;
	assert.ok(l, 'window.liturgi finnes');

	// FLIPP-REGELEN: isElectron settes IKKE før tpl:* er i boks
	// (fileio.svelte.js leser !!window.liturgi?.isElectron)
	assert.equal(l.isElectron, undefined, 'fase 1-flippen må ikke være på ennå');

	await l.readService('/a.liturgi');
	assert.deepEqual(kall.at(-1), ['svc_les', { sti: '/a.liturgi' }]);

	await l.writeService('/a.liturgi', '{}');
	assert.deepEqual(kall.at(-1), ['svc_skriv', { sti: '/a.liturgi', json: '{}' }]);

	await l.saveServiceAs('navn.liturgi', '{}');
	assert.deepEqual(kall.at(-1), ['svc_lagre_som', { defaultName: 'navn.liturgi', json: '{}' }]);

	await l.deleteService('/a.liturgi');
	assert.deepEqual(kall.at(-1), ['svc_slett', { sti: '/a.liturgi' }]);

	await l.saveFile({ defaultName: 'x.pdf', json: 'b64' });
	assert.deepEqual(kall.at(-1)[0], 'lagre_fil');
	assert.equal(kall.at(-1)[1].payload.defaultName, 'x.pdf');

	await l.openFile();
	assert.equal(kall.at(-1)[0], 'aapne_fil');

	await l.dbGet('nøkkel');
	assert.deepEqual(kall.at(-1), ['db_hent', { nokkel: 'nøkkel' }]);

	await l.dbSet('nøkkel', { b: 1 });
	assert.deepEqual(kall.at(-1), ['db_sett', { nokkel: 'nøkkel', verdi: { b: 1 } }]);

	await l.listRecent();
	assert.equal(kall.at(-1)[0], 'nylig_liste');

	await l.touchRecent('/x', 'X', '2027-01-03', 'B');
	assert.deepEqual(kall.at(-1), ['nylig_beror', { sti: '/x', navn: 'X', dato: '2027-01-03', kirkeaar: 'B' }]);

	await l.removeRecent('/x');
	assert.deepEqual(kall.at(-1), ['nylig_fjern', { sti: '/x' }]);

	await l.lagrePdf('b64', 'x.pdf', '/y');
	assert.deepEqual(kall.at(-1), ['lagre_pdf', { base64Data: 'b64', filnavn: 'x.pdf', sti: '/y' }]);

	await l.apneMappe('/z');
	assert.deepEqual(kall.at(-1), ['vis_i_finder', { sti: '/z' }]);
});

test('bro: uimplementerte API-er kaster forståelig feil (ikke stille)', () => {
	const l = window.liturgi;
	// stubbene kaster SYNKRONT — dårligere å sjekke throws enn rejects
	assert.throws(() => l.listTemplates(), /ikke implementert/);
	assert.throws(() => l.salmeHent({}), /ikke implementert/);
	assert.throws(() => l.devTilstand(), /ikke implementert/);
});
