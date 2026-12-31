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

test('bro: uimplementerte data-API-er gir {ok:false}, aldri synkront kast', async () => {
	const l = window.liturgi;
	// (lært av blankt-vindu-feilen: synkront kast i stubber dreper moduler
	// som kaller dem under oppstart — initTheme -> setNativeTheme)
	const r1 = await l.listTemplates();
	assert.equal(r1.ok, false);
	assert.match(r1.error, /ikke implementert/);
	const r2 = await l.salmeHent({});
	assert.equal(r2.ok, false);
	const r3 = await l.devTilstand();
	assert.equal(r3.ok, false);
});

test('bro: stille API-er er no-ops med {ok:true} (startveiene)', async () => {
	const l = window.liturgi;
	assert.deepEqual(await l.setNativeTheme('light'), { ok: true });
	assert.deepEqual(await l.setDirty(true), { ok: true });
	assert.deepEqual(await l.visNatMeny([]), { ok: true });
	assert.deepEqual(await l.notatKlar(), { ok: true });
	// lyttere registrerer uten å kaste
	assert.doesNotThrow(() => l.onOpenFile(() => {}));
	assert.doesNotThrow(() => l.onSaveThenClose(() => {}));
	assert.doesNotThrow(() => l.onMenyHandling(() => {}));
	// drag-drop-stier deaktivert (null, ikke kast)
	assert.equal(l.stiFraFil({}), null);
});
