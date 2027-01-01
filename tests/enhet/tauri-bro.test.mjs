import { test } from 'node:test';
import assert from 'node:assert/strict';

// Mock av Tauri-runtime: @tauri-apps/api/core invoke kaller
// window.__TAURI_INTERNALS__.invoke(cmd, args) — vi fanger kontrakten.
const kall = [];
globalThis.window = globalThis;
globalThis.__TAURI_INTERNALS__ = {
	// listen() (plugin:event|listen) krever transformCallback i mocken
	transformCallback: (cb) => cb,
	invoke: async (cmd, args) => {
		if (cmd === 'plugin:event|listen') return 1;
		kall.push([cmd, args]);
		// responsnøkkel-kontrakten (renderer leser r.rows/r.list):
		if (cmd === 'bib_user_list' || cmd === 'bib_search') return { ok: true, rows: [] };
		if (cmd === 'nylig_liste') return { ok: true, list: [] };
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

	// FLIPPEN (31.12): filsystemet (svc/db/rec/tpl) er implementert —
	// renderer-en kjører nå som Electron-versjonen
	assert.equal(l.isElectron, true, 'flipped');
	await l.listTemplates();
	assert.equal(kall.at(-1)[0], 'tpl_list');
	await l.readTemplate('/m.limal');
	assert.deepEqual(kall.at(-1), ['tpl_les', { sti: '/m.limal' }]);
	await l.writeTemplate('/m.limal', '{}');
	assert.deepEqual(kall.at(-1), ['tpl_skriv', { sti: '/m.limal', json: '{}' }]);
	await l.deleteTemplateFile('/m.limal');
	assert.deepEqual(kall.at(-1), ['tpl_slett', { sti: '/m.limal' }]);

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

	// bibliotek (bib:*): eksakte argumentformer mot kommandoer.rs
	await l.bibSync('K', [{ ledd: 'x' }]);
	assert.deepEqual(kall.at(-1), ['bib_sync', { kilde: 'K', entries: [{ ledd: 'x' }] }]);
	await l.bibCounts();
	assert.equal(kall.at(-1)[0], 'bib_counts');
	await l.bibUserList();
	assert.equal(kall.at(-1)[0], 'bib_user_list');
	await l.bibUserAdd({ mappe: 'M' });
	assert.deepEqual(kall.at(-1), ['bib_user_add', { r: { mappe: 'M' } }]);
	await l.bibUserUpdate(7, { tekst: 't' });
	assert.deepEqual(kall.at(-1), ['bib_user_update', { id: 7, r: { tekst: 't' } }]);
	await l.bibUserDelete(7);
	assert.deepEqual(kall.at(-1), ['bib_user_delete', { id: 7 }]);
	await l.bibSearch('sanct');
	assert.deepEqual(kall.at(-1), ['bib_search', { q: 'sanct' }]);

	// salmedatabasen (salme:*): argumentformer mot kommandoer.rs
	await l.salmeLagreLogin('bruker', 'pass');
	assert.deepEqual(kall.at(-1), ['salme_lagre_login', { user: 'bruker', pass: 'pass' }]);
	await l.salmeStatus();
	assert.equal(kall.at(-1)[0], 'salme_status');
	await l.salmeHent({ nr: '48', dato: '2027-01-03' });
	assert.deepEqual(kall.at(-1), ['salme_hent', { payload: { nr: '48', dato: '2027-01-03' } }]);
	await l.salmeHentFlere({ dato: 'd', salmer: [] });
	assert.equal(kall.at(-1)[0], 'salme_hent_flere');
	await l.salmeTestLogin();
	assert.equal(kall.at(-1)[0], 'salme_test_login');
	await l.salmeLoggUt();
	assert.equal(kall.at(-1)[0], 'salme_logg_ut');
	await l.salmeFlushKo();
	assert.equal(kall.at(-1)[0], 'salme_ko_flush');
	await l.salmeKoStatus();
	assert.equal(kall.at(-1)[0], 'salme_ko_status');
});

test('bro: uimplementerte data-API-er gir {ok:false}, aldri synkront kast', async () => {
	const l = window.liturgi;
	// (lært av blankt-vindu-feilen: synkront kast i stubber dreper moduler
	// som kaller dem under oppstart — initTheme -> setNativeTheme)
	// fortsatt-stubbende data-API-ene (salme:*/dev/forb:* er implementert):
	const r2 = await l.vedleggLes('/a', 'b');
	assert.equal(r2.ok, false);
	assert.match(r2.error, /ikke implementert/);
	const r3 = await l.listTemplates();
	assert.equal(r3.ok, true);
	const r4 = await l.konverterMal();
	assert.equal(r4.ok, false);
	const r5 = await l.forbLagProsjekt({});
	assert.equal(r5.ok, false);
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
