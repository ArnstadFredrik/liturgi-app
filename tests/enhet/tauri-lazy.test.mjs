import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Tauri: broen installeres i +layout (module-script) — men store/fileio
// evalueres før layoutens instans-script. Lazy-gatingen (erElectron-funk-
// sjon i stedet for toppnivå-const) er derfor en invariant: greining mot
// window.liturgi skal skje ved KALL, aldri ved modul-eval.
// (bakgrunn: blankt vindu-runde 2 — brukermaler/recent/bibliotek tomme
// fordi loadStore gikk web-vei da isElectron ble fanget før broen.)

for (const fil of ['src/lib/store.svelte.js', 'src/lib/fileio.svelte.js']) {
	test(`lazy-gating: ${fil} greiner ved kall (erElectron-funksjon), ikke toppnivå-const`, () => {
		const src = readFileSync(new URL(`../../${fil}`, import.meta.url), 'utf8');
		assert.match(src, /const erElectron = \(\) =>/, 'topp-greining må være lazy');
		// toppnivå-consten er bannlyst (lokal const i funksjon er ok — leses ved kall)
		assert.doesNotMatch(src, /^const isElectron = /m);
	});
}
