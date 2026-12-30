#!/usr/bin/env node
/** RØYKTEST: starter den byggde Electron-appen med test-db og klikker gjennom
 *  de kritiske flytene via Chrome DevTools-protokollen. Fanger regresjoner som
 *  enhetstestene ikke kan se: frys (død reaktivitet), Maler-listen, malåpning,
 *  bibliotekssøk.
 *
 *  Bruk: npm run build && node tests/royktest.mjs
 *  (bygget må være fersk — testen kjører mot build/) */

import { spawn } from 'node:child_process';
import { openSync as fsOpen } from 'node:fs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const PORT = 9877;
const ELLER_MALER = ['gravferd', 'Ordning for hovedgudstjeneste', 'Dåp i hovedgudstjenesten', 'Dåp i egen', 'Forbønn', 'Vigsel (2017)', 'Vigsel (2003)', 'Konfirmasjonstidens'];
const ELECTRON = join(fileURLToPath(new URL('..', import.meta.url)), 'node_modules', '.bin', 'electron');

let feil = 0, pass = 0;
function ok(navn, bet, ekstra = '') {
	if (bet) { pass++; console.log('✔ ' + navn); }
	else { feil++; console.log('✖ ' + navn + (ekstra ? ' — ' + ekstra : '')); }
}

// ---- 1. start appen med egen db ----
const dbDir = mkdtempSync(join(tmpdir(), 'liturgi-royk-'));
const electron = spawn(ELECTRON, ['.', `--remote-debugging-port=${PORT}`], {
	cwd: fileURLToPath(new URL('..', import.meta.url)),
	env: { ...process.env, LITURGI_DB_DIR: dbDir },
	stdio: ['ignore', fsOpen('/tmp/liturgi-royk-electron.log', 'w'), 'inherit'],
	detached: true
});
try {
	// ---- 2. koble til via CDP (Node 26 har innebygd WebSocket) ----
	let ws = null;
	for (let i = 0; i < 40; i++) {
		await sleep(1000);
		try {
			const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
			const side = list.find((t) => t.type === 'page' && !t.url.startsWith('devtools') && !t.url.startsWith('file:')); // file: = splash-vinduet
			if (side?.webSocketDebuggerUrl) {
				ws = new WebSocket(side.webSocketDebuggerUrl);
				await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws feil')); });
				break;
			}
		} catch { /* ikke oppe ennå */ }
	}
	ok('appen starter og eksponerer CDP', !!ws);
	if (!ws) throw new Error('fikk ikke CDP-tilgang');

	let mid = 0;
	const ventende = new Map();
	ws.onmessage = (ev) => {
		const msg = JSON.parse(ev.data);
		if (msg.id && ventende.has(msg.id)) { ventende.get(msg.id)(msg); ventende.delete(msg.id); }
	};
	async function ev(expr, awaitPromise = false) {
		mid++;
		ws.send(JSON.stringify({ id: mid, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true, awaitPromise } }));
		return new Promise((res) => ventende.set(mid, res)).then((msg) => msg.result?.result?.value);
	}

	// ---- 3. fersk oppstart: state ok ----
	await sleep(2500);
	// malene lastes asynkront fra disk i Electron-modus — poll til de er der
	const start = await ev(`(async () => {
		for (let i = 0; i < 30; i++) {
			const n = window.__app?.templates?.length ?? 0;
			if (n >= 8) return JSON.stringify({ maler: n });
			await new Promise((r) => setTimeout(r, 500));
		}
		return JSON.stringify({ maler: window.__app?.templates?.length ?? -1 });
	})()`, true);
	const s0 = JSON.parse(start ?? '{}');
	ok('malene er lastet inn i state (≥8)', s0.maler >= 8, 'fant ' + s0.maler);

	// duplikat-id i Maler-listen = frys-regresjonen
	const dup = await ev(`(() => {
		const ider = (window.__app?.templates ?? []).map((t) => t.id);
		return ider.filter((v, i, a) => a.indexOf(v) !== i).length;
	})()`);
	ok('ingen duplikat mal-id (duplikat = Svelte-krasj i Maler-listen)', dup === 0);

	// filter-isolering: lagrede liste-filter (kildeSel osv.) i localStorage
	// skjuler ellers originaler og får mal-åpningene til å feile
	const filt = await ev(`(() => {
		const fant = [];
		for (const k of ['maler-filtre', 'malverktoy-filtre']) {
			if (localStorage.getItem(k)) { fant.push(k); localStorage.removeItem(k); }
		}
		return fant.join(',');
	})()`);
	if (filt) { await ev('location.reload()', true); await new Promise((r) => setTimeout(r, 2500)); }

	// ---- 4. åpne ALLE maler — frys-regresjonen: mount dør ved props_invalid_value ----
	for (const mal of ELLER_MALER) {
		const åpnet = await ev(`(async () => {
			const klikk = (t) => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === t)?.click();
			// forsikr at vi står i Maler-listen (redaktøren kan være åpen fra forrige runde)
			klikk('Hjem'); await new Promise(r => setTimeout(r, 300));
			klikk('Bibliotek'); await new Promise(r => setTimeout(r, 450));
			klikk('Maler'); await new Promise(r => setTimeout(r, 700));
			// rad-menyen: «Åpne» ligger i handlings-dropdownen per rad
			const knapper = [...document.querySelectorAll('.rad-meny-knapp')];
			const ord = ${JSON.stringify(mal)}.split(' ');
			const knapp = knapper.find(x => ord.some(w => (x.closest('tr')?.textContent ?? '').toLowerCase().includes(w.toLowerCase())));
			if (!knapp) return 'fant-ikke: ' + knapper.map(x => (x.closest('tr')?.textContent ?? '').slice(0, 22)).join(' | ');
			knapp.click();
			await new Promise(r => setTimeout(r, 350));
			const aapne = [...document.querySelectorAll('.rad-meny-liste button')].find(x => x.textContent.trim() === 'Åpne');
			if (!aapne) return 'fant-ikke-meny';
			aapne.click();
			// poll: vent til leddene er montert (tunge maler kan ta noen hundre ms)
			let items = 0;
			for (let i = 0; i < 12; i++) {
				await new Promise(r => setTimeout(r, 300));
				items = document.querySelectorAll('.item').length;
				if (items > 0) break;
			}
			return JSON.stringify({ items, tittel: document.querySelector('.item-title')?.textContent?.slice(0, 30) ?? null });
		})()`, true);
		if (typeof åpnet === 'string' && åpnet.startsWith('fant-ikke')) {
			ok(`malen «${mal}» åpner i editoren (ledd montert)`, false, åpnet);
			continue;
		}
		const r = JSON.parse(åpnet ?? '{}');
		ok(`malen «${mal}» åpner i editoren (ledd montert)`, r.items > 0, 'items=' + r.items + ' tittel=' + r.tittel);
	}

	// ---- 4b. Eksportoversikten (ny undermodul): matrisen monteres med ledd x profiler ----
	const ekso = await ev(`(async () => {
		const klikk = (t) => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === t)?.click();
		klikk('Eksportoversikt'); await new Promise(r => setTimeout(r, 500));
		const rader = document.querySelectorAll('#eksoversikt .eo-rad').length;
		const celler = document.querySelectorAll('#eksoversikt .eo-celle').length;
		return JSON.stringify({ rader, celler });
	})()`, true);
	const ekr = JSON.parse(ekso ?? '{}');
	ok('Eksportoversikten monterer matrisen (ledd x profiler)', (ekr.rader ?? 0) > 0 && (ekr.celler ?? 0) >= (ekr.rader ?? 0), 'rader=' + ekr.rader + ' celler=' + ekr.celler);

	// celle-klikk l endre rendret tilstand — dbGet-Promise-fellen slapp gjennom 2026-12-01
	// (Promise i $state -> [...egneProfiler]-spread kastet -> effektene dr -> frys)
	const sykl = await ev(`(async () => {
		const rad = document.querySelector('#eksoversikt .eo-rad:not(.fjernet) .eo-celle');
		if (!rad) return 'ingen-celle';
		const kk = (el) => (el.className.match(/k-(alt|hode|borte)/) || ['', '?'])[1];
		const kj = [kk(rad)];
		for (let i = 0; i < 3; i++) { rad.click(); await new Promise(r => setTimeout(r, 400)); kj.push(kk(document.querySelector('#eksoversikt .eo-rad:not(.fjernet) .eo-celle'))); }
		return JSON.stringify(kj);
	})()`, true);
	let kj = null;
	try { kj = JSON.parse(sykl ?? 'null'); } catch { kj = null; }
	ok('Eksportoversikt: celle-klikk sykler tilstand (reaktivitet lever)', Array.isArray(kj)
		&& kj[0] === 'alt' && kj[1] === 'hode' && kj[2] === 'borte' && kj[3] === 'alt', 'kjede=' + JSON.stringify(kj));

	// ---- 4c. forhåndsvisnings-loops: tellerne skal ligge stille i hvile ----
	// (dbGet-fellen des 2026: evig effekt-loop på 6-13 ms med konstant
	// «Oppdatert»-badge. __eksRuns/__eksPptRuns/__eksPpDataRuns i Eksport.svelte
	// teller forhåndsvisnings-effektene: skal VEKSE ved profilbytte (reaktivitet
	// lever) og LIGGE STILLE etterpå (ingen loop) — print- og Skjerm-profilene.)
	const loops = await ev(`(async () => {
		// seed db-nøkkelen: den blinde skrivingen looper bare når db FAKTISK har
		// en verdi (frys-miljøet des 2026) — tom temp-db gir falsk trygghet
		await window.liturgi.dbSet('eksportFormater', { pdf: true, word: true, lysManus: false });
		window.__app.visning = 'eksport';
		await new Promise(r => setTimeout(r, 1200));
		const tellere = () => JSON.stringify({
			pdf: window.__eksRuns ?? 0, ppt: window.__eksPptRuns ?? 0, pp: window.__eksPpDataRuns ?? 0
		});
		const ut = [];
		// start på en profil som ikke er den første i listen — byttProfil til
		// allerede-aktiv profil er en no-op og gir ingen tellervøkst
		window.__eksByttProfil?.('Menighet');
		await new Promise(r => setTimeout(r, 900));
		for (const p of ['Prest', 'Medarbeider', 'Menighet', 'Skjerm']) {
			const b0 = JSON.parse(tellere());
			// haken hopper over UI-vekten: Skjerm-knappen er no-op uten pptx-format,
			// og «allerede aktiv»-profilen gir ingen vokst — byttProfil direkte
			window.__eksByttProfil?.(p);
			await new Promise(r => setTimeout(r, 1200));
			const b1 = JSON.parse(tellere());
			await new Promise(r => setTimeout(r, 2000));
			const b2 = JSON.parse(tellere());
			ut.push({ navn: p, b0, b1, b2 });
		}
		return JSON.stringify(ut);
	})()`, true);
	let lp = [];
	try { lp = JSON.parse(loops ?? '[]'); } catch { lp = []; }
	for (const { navn, b0, b1, b2 } of lp) {
		const vokste = JSON.stringify(b1) !== JSON.stringify(b0);
		ok(`forhåndsvisning ${navn}: profilerbyte re-renderer (tellervøkst)`, vokste, `${JSON.stringify(b0)} -> ${JSON.stringify(b1)}`);
		ok(`forhåndsvisning ${navn}: tellere ligger stille i hvile (ingen loop)`, JSON.stringify(b2) === JSON.stringify(b1),
			`etter 2 s: ${JSON.stringify(b1)} -> ${JSON.stringify(b2)}`);
	}

	// ---- 5. biblioteket: søk gir treff ----
	await ev(`(async () => {
		const klikk = (t) => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === t)?.click();
		klikk('Hjem'); await new Promise(r => setTimeout(r, 300));
		klikk('Bibliotek'); await new Promise(r => setTimeout(r, 600));
		// fana kan ha blitt stående på «Maler» fra malåpningene — bytt til Bibliotek-fanen
		[...document.querySelectorAll('.fb-visning-velger button')].find(b => b.textContent.trim() === 'Bibliotek')?.click();
		await new Promise(r => setTimeout(r, 400));
		return 1;
	})()`, true);
	const sok = await ev(`(async () => {
		const inp = document.querySelector('.biblio-sok input');
		if (!inp) return 'ingen-sok';
		inp.value = 'salme';
		inp.dispatchEvent(new Event('input', { bubbles: true }));
		await new Promise(r => setTimeout(r, 900));
		return JSON.stringify({ rader: [...document.querySelectorAll('.biblio-rad')].length });
	})()`, true);
	const sk = JSON.parse(sok ?? '{}');
	ok('bibliotekssøket gir treff', (sk.rader ?? 0) > 0, 'rader=' + sk.rader);

	// ---- 5b. kommandosenteret (⌥K): underutvalg (nesting) + esc-pop ----
	// NB: Svelte 5 flusher DOM-oppdateringer i en mikrotask, og rAF kan være
	// strupet i skjulte vinduer — vent på setTimeout før du leser DOM-en.
	const kpAapen = await ev(`(async () => {
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true, cancelable: true }));
		await new Promise((r) => setTimeout(r, 120));
		return !!document.querySelector('.kp-boks');
	})()`, true);
	ok('⌥K åpner kommandosenteret', kpAapen === true);

	const kpUnder = await ev(`(async () => {
		const rad = [...document.querySelectorAll('.kp-rad')].find((r) => r.textContent.includes('G\u00e5 til visning'));
		if (!rad) return 'fant-ikke';
		rad.click();
		await new Promise((r) => setTimeout(r, 350));
		const brod = document.querySelector('.kp-brod')?.textContent ?? '';
		const rader = document.querySelectorAll('.kp-rad').length;
		return JSON.stringify({ brod: brod.includes('G\u00e5 til visning'), rader });
	})()`, true);
	let kp = null;
	try { kp = JSON.parse(kpUnder ?? 'null'); } catch { kp = null; }
	ok('underutvalg åpner med brødsmule og dynamiske rader', !!kp && kp.brod && kp.rader > 0, JSON.stringify(kpUnder ?? kp));

	const kpEsc = await ev(`(async () => {
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		await new Promise((r) => setTimeout(r, 120));
		const tilBake = !document.querySelector('.kp-brod') && !!document.querySelector('.kp-boks');
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		await new Promise((r) => setTimeout(r, 120));
		const lukket = !document.querySelector('.kp-bakgrunn');
		return JSON.stringify({ tilBake, lukket });
	})()`, true);
	let ke = null;
	try { ke = JSON.parse(kpEsc ?? 'null'); } catch { ke = null; }
	ok('esc popper ett nivå og lukker så paletten', !!ke && ke.tilBake && ke.lukket, JSON.stringify(kpEsc ?? ke));

	// ---- 5c. ny gudstjeneste: navnemåter + gravferd + vim + ⌘Z (26.12) ----
	const navne = await ev(`(async () => {
		const klikk = (t) => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === t)?.click();
		klikk('Hjem'); await new Promise(r => setTimeout(r, 300));
		[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Ny gudstjeneste')?.click();
		await new Promise(r => setTimeout(r, 500));
		const pills = () => [...document.querySelectorAll('#modal .fb-visning-velger button')].map(b => b.textContent.trim());
		const p0 = pills();
		klikk('Gravferd'); await new Promise(r => setTimeout(r, 400));
		const pGf = pills();
		return JSON.stringify({ p0, pGf });
	})()`, true);
	let nv = null; try { nv = JSON.parse(navne ?? 'null'); } catch { }
	ok('navnemåte: "Navn på gudstjenesten", uten Kirke og avdøde', !!nv && nv.p0.includes('Navn på gudstjenesten') && !nv.p0.includes('Kirke og avdøde'), JSON.stringify(navne ?? nv));
	ok('navnemåte: Kirke og avdøde kun for Gravferd', !!nv && nv.pGf.includes('Kirke og avdøde') && nv.pGf.includes('Navn på gravferden'));

	const opprett = await ev(`(async () => {
		[...document.querySelectorAll('#modal button')].find(x => x.textContent.trim() === 'Kirke og avdøde')?.click();
		await new Promise(r => setTimeout(r, 200));
		const inputs = [...document.querySelectorAll('#modal input')].filter(i => i.type !== 'date');
		const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
		set(inputs[0], 'Røyk Avdød'); set(inputs[1], 'Røyk kirke');
		inputs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		// Electron: fil-tjenester ligger IKKE i app.services — createService
		// åpner den selv (app.current)
		for (let i = 0; i < 20; i++) {
			await new Promise(r => setTimeout(r, 400));
			const c = window.__app?.current;
			if (c?.dynamiske && Object.keys(c.dynamiske).length) return c.name;
		}
		return null;
	})()`, true);
	ok('gravferd opprettet med Kirke og avdøde', !!opprett, String(opprett));

	const chips = await ev(`(async () => {
		window.__app.cm6Modus = true; window.__app.vimModus = true; window.__app.vimAktiv = true; window.__app.cm6Hybrid = false;
		// current er allerede satt av createService (fil-tjenesten er ikke i services)
		window.__app.visning = 'editor';
		for (let i = 0; i < 15; i++) { await new Promise(r => setTimeout(r, 300)); if (document.querySelector('.cmt-boks')) break; }
		const boks = [...document.querySelectorAll('.cmt-boks')].find(b => b.textContent.includes('ta avskjed'));
		boks?.scrollIntoView({ block: 'center' });
		boks?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 300, clientY: 300 }));
		for (let i = 0; i < 15; i++) { await new Promise(r => setTimeout(r, 300)); if (document.querySelector('.cm-editor')) break; }
		await new Promise(r => setTimeout(r, 700));
		return JSON.stringify([...document.querySelectorAll('.cm-chip')].map(x => x.textContent));
	})()`, true);
	let ch = null; try { ch = JSON.parse(chips ?? 'null'); } catch { }
	ok('CM6-chip viser feltverdiene', Array.isArray(ch) && ch.includes('Røyk Avdød') && ch.includes('Røyk kirke'), JSON.stringify(chips ?? ch));

	const vimr = await ev(`(async () => {
		[...document.querySelectorAll('button')].find(b => b.title === 'Ferdig (lukk redigering)')?.click();
		await new Promise(r => setTimeout(r, 600));
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true }));
		await new Promise(r => setTimeout(r, 500));
		const mark1 = document.querySelector('.vim-mark')?.textContent?.slice(0, 18) ?? null;
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', bubbles: true, cancelable: true }));
		await new Promise(r => setTimeout(r, 600));
		const del = document.querySelector('.vim-mark')?.dataset?.vimDel ?? null;
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await new Promise(r => setTimeout(r, 500));
		return JSON.stringify({ mark1, del });
	})()`, true);
	let vi = null; try { vi = JSON.parse(vimr ?? 'null'); } catch { }
	ok('vim j markerer ledd og l går inn i underdelen', !!vi && !!vi.mark1 && !!vi.del, JSON.stringify(vimr ?? vi));

	const angre = await ev(`(async () => {
		const før = (window.__app.current?.sections ?? []).flatMap(s => s.items ?? []).length;
		const b = document.querySelectorAll('.cmt-boks')[2];
		b?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 250 }));
		for (let i = 0; i < 10; i++) { await new Promise(r => setTimeout(r, 250)); if ([...document.querySelectorAll('[role="menuitem"]')].some(m => /slett/i.test(m.textContent))) break; }
		[...document.querySelectorAll('[role="menuitem"]')].find(m => /slett/i.test(m.textContent))?.click();
		await new Promise(r => setTimeout(r, 500));
		[...document.querySelectorAll('#modal button')].find(x => x.textContent.trim() === 'Slett')?.click();
		await new Promise(r => setTimeout(r, 800));
		const etter = (window.__app.current?.sections ?? []).flatMap(s => s.items ?? []).length;
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true, cancelable: true }));
		await new Promise(r => setTimeout(r, 900));
		const z = (window.__app.current?.sections ?? []).flatMap(s => s.items ?? []).length;
		return JSON.stringify({ før, etter, z });
	})()`, true);
	let an = null; try { an = JSON.parse(angre ?? 'null'); } catch { }
	ok('slett ledd -> ⌘Z gjenopprettet', !!an && an.etter < an.før && an.z === an.før, JSON.stringify(angre ?? an));

	// ---- 6. reaktiviteten lever fortsatt (frys-prøven) ----
	const lever = await ev(`(async () => {
		const f = () => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Maler');
		f()?.click(); await new Promise(r => setTimeout(r, 350));
		const a = document.body.innerHTML.length;
		[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Bibliotek')?.click();
		await new Promise(r => setTimeout(r, 350));
		return document.body.innerHTML.length !== a;
	})()`, true);
	ok('reaktiviteten lever etter alle navigeringene (ingen frys)', lever === true);

	console.log('');
	console.log(`— ${pass} passerte, ${feil} feilet —`);
	process.exitCode = feil ? 1 : 0;
} catch (err) {
	console.error('RØYKTEST krasjet:', err.message);
	process.exitCode = 1;
} finally {
	try { process.kill(-electron.pid, 'SIGKILL'); } catch { try { electron.kill('SIGKILL'); } catch { } }
	try { spawn('pkill', ['-f', `remote-debugging-port=${PORT}`]); } catch { }
	await sleep(500);
	rmSync(dbDir, { recursive: true, force: true });
}
