/**
 * Kilde-skann: hindre reaktiv-loops som frys-utløseren i Eksport (des 2026).
 *
 * Løkken: window.liturgi.dbGet(...).then((r) => appX = r.value) INNE i en
 * $effect — IPC-svaret leverer NYE objekt-identiteter, den blinde skrivingen
 * re-trigget effekten (som selv leser appX) i evig loop på 6-13 ms.
 *
 * Regelen: window.liturgi-kall med .then() i en $effect MÅ ligge i untrack(),
 * og .then()-skrivingen MÅ sammenligne innhold før den skriver.
 * (untrack alene stopper ikke loopen hvis skrivingen fortsatt er blind —
 * derfor sjekkes begge deler.)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROT = fileURLToPath(new URL('../../src', import.meta.url));
import { fileURLToPath } from 'node:url';

function svelteFiler(rot) {
	const ut = [];
	for (const n of readdirSync(rot)) {
		const p = join(rot, n);
		if (statSync(p).isDirectory()) ut.push(...svelteFiler(p));
		else if (n.endsWith('.svelte')) ut.push(p);
	}
	return ut;
}

/** finn $effect(() => {...})-kroppene med klammeståing (tekstbasert, god nok) */
function effektKropper(src) {
	const kropper = [];
	const start = /(?<![\w.$])\$effect\(\s*\(\s*\)\s*=>\s*\{/g;
	let m;
	while ((m = start.exec(src)) !== null) {
		let dypde = 1;
		let i = src.indexOf('{', m.index) + 1;
		while (i < src.length && dypde > 0) {
			const c = src[i];
			if (c === '{') dypde++;
			else if (c === '}') dypde--;
			i++;
		}
		kropper.push({ start: m.index, body: src.slice(m.index, i) });
	}
	return kropper;
}

test('ingen window.liturgi-IPC med .then() utenfor untrack i $effect (loop-felle)', () => {
	const brudd = [];
	for (const fil of svelteFiler(ROT)) {
		const src = readFileSync(fil, 'utf-8');
		for (const { body } of effektKropper(src)) {
			if (!/window\.liturgi\./.test(body) || !/\.then\(/.test(body)) continue;
			for (const m of body.matchAll(/window\.liturgi\.\w+\([^;]*?\)\.then\(/g)) {
				// må ligge inne i et untrack(...)-kall i effekten
				const untrackStart = [...body.matchAll(/untrack\(\s*(?:\(\)\s*=>\s*\{|\w+\s*=>)/g)].map((u) => u.index);
				const i = m.index;
				const iUntrack = untrackStart.findIndex((u) => u < i);
				if (iUntrack === -1) {
					brudd.push(`${fil}: window.liturgi-.then() utenfor untrack i $effect`);
					continue;
				}
				// skrivingen i .then må ikke være blind: hent HELE .then-kroppen
				// (balansert klammeståing — ikke en vindusstørrelse som treffer
				// nabothen-er) og krever sammenligning før skriving
				const kastart = body.indexOf('{', i + m[0].length - 1);
				let dypde = 1, k = kastart + 1;
				while (k < body.length && dypde > 0) {
					if (body[k] === '{') dypde++;
					else if (body[k] === '}') dypde--;
					k++;
				}
				const thenBlokk = body.slice(i, k);
				const harVern = /likInnhold|JSON\.stringify\(|Object\.is\(|isDeepStrictEqual/.test(thenBlokk)
					|| /__erLastet|harLest|already/i.test(thenBlokk);
				if (!harVern) {
					brudd.push(`${fil}: .then()-skriving i $effect uten innholdssammenligning (ny objekt-identitet = loop)`);
				}
			}
		}
	}
	assert.deepEqual(brudd, [], 'loop-feller i $effect:\n' + brudd.join('\n'));
});

test('$effect-kropper ble faktisk funnet (skannen tester ikke tomt)', () => {
	let totalt = 0;
	for (const fil of svelteFiler(ROT)) totalt += effektKropper(readFileSync(fil, 'utf-8')).length;
	assert.ok(totalt >= 40, `fant bare ${totalt} $effect-kropper — skannen har gått i stykker`);
});
