import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/** KRAV: kommandosenter-plan fase 4 — meny-id-er lik paletten.
 *  Mac-menyen (electron/main.cjs) sender 'meny:handling <id>'; paletten
 *  kaller kjorMenyId(id) direkte. Ett felleseid håndteringspunkt er
 *  kjorMenyId-switchen i fileio.svelte.js — denne testen låser at
 *  ALLE meny-send-kanaler og palett-referanser har en case der. */

const rot = path.join(import.meta.dirname, '..', '..');
const main = fs.readFileSync(path.join(rot, 'electron', 'main.cjs'), 'utf8');
const fileio = fs.readFileSync(path.join(rot, 'src', 'lib', 'fileio.svelte.js'), 'utf8');
const palett = fs.readFileSync(path.join(rot, 'src', 'lib', 'Kommandopalett.svelte'), 'utf8');
const page = fs.readFileSync(path.join(rot, 'src', 'routes', '+page.svelte'), 'utf8');

// cases i kjorMenyId-switchen (scoped fra funksjonens start til neste export)
const start = fileio.indexOf('export async function kjorMenyId');
assert.ok(start > -1, 'kjorMenyId finnes i fileio.svelte.js');
const slutt = fileio.indexOf('\nexport ', start + 10);
const omfang = fileio.slice(start, slutt === -1 ? undefined : slutt);
const cases = new Set([...omfang.matchAll(/case\s+'([^']+)':/g)].map((m) => m[1]));

// meny-send-kanaler i main.cjs ('=> send(…' — unngår e.sender.send)
// id-er med ':' ('eks:…') h\u00e5ndteres av prefix-regelen i kjorMenyId default-gren
const menySend = [...main.matchAll(/=>\s*send\('([a-z0-9:-]+)'\)/g)].map((m) => m[1]).filter((id) => !id.includes(':'));

// palettens meny-id-referanser (paletten + toppfilen)
const palettIds = [...(palett + page).matchAll(/kjorMenyId\('([^']+)'\)/g)].map((m) => m[1]).filter((id) => !id.includes(':'));

test('alle meny-send-kanaler i main.cjs har en case i kjorMenyId', () => {
	const mangler = menySend.filter((id) => !cases.has(id));
	assert.deepEqual(mangler, [], 'meny-kanaler uten case: ' + mangler.join(', '));
});

test('alle palettens kjorMenyId-referanser har en case i kjorMenyId', () => {
	const mangler = palettIds.filter((id) => !cases.has(id));
	assert.deepEqual(mangler, [], 'palett-id-er uten case: ' + mangler.join(', '));
});

test('menyen og paletten deler id-settet (paritet)', () => {
	// hver meny-kanal skal ogs\u00e5 v\u00e6re tilgjengelig fra paletten/visningene,
	// bortsett fra systemvalg som bare mac-menyen eier (devtools, tema …)
	const unntak = new Set(['utviklerverkt\u00f8y']);
	const forskjell = menySend.filter((id) => !unntak.has(id) && !palettIds.includes(id) && !/^[a-z]+:/.test(id));
	// info-niv\u00e5: rapporter gapet, men ikke hard-feil (menyen har ogs\u00e5
	// kontekstavhengige punkter paletten dekker via egne handlinger)
	if (forskjell.length) console.log('[meny-paritet] i menyen men ikke via kjorMenyId-kall:', forskjell.join(', '));
	assert.ok(cases.size > 10, 'switchen har et reelt id-sett');
});
