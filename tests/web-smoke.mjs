/** Forenklet røyctest av WEB-versjonen (26.12): bygger ikke selv — krever
 *  `npm run build:dev` (eller build) først. Starter statisk server + headless
 *  Chromium, driver appen over CDP og sjekker kjerneverkene:
 *   1. ny gudstjeneste-modal: navnemåte-pillene (Kirke og avdøde kun for Gravferd)
 *   2. opprett gravferd med Kirke og avdøde -> dynamiske felter fylt
 *   3. CM6-editor: chipen viser FELTETS VERDI
 *   4. vim j/l-markering + underdel-nivå
 *   5. slett ledd -> ⌘Z gjenoppretter
 *  Kjøres med `npm run test:web`. Chromebin finnes i Hermes-miljøet; lokalt
 *  på Mac brukes Chromium/Chrome fra PATH. */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BYGG = join(ROOT, 'build');
const PORT_WEB = 9355, PORT_CDP = 9356;
const feiler = [];
const ok = (navn, bet) => { if (bet) console.log('  ✓ ' + navn); else { console.log('  ✗ ' + navn); feiler.push(navn); } };

if (!existsSync(join(BYGG, 'index.html'))) {
	console.error('web-smoke: build mangler — kjør `npm run build:dev` først.');
	process.exit(1);
}

function vent(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function ledigPort(port) {
	return new Promise((resolve) => {
		const probe = http.createServer();
		probe.once('error', () => resolve(false));
		probe.once('listening', () => probe.close(() => resolve(true)));
		probe.listen(port, '127.0.0.1');
	});
}

async function start() {
	const server = spawn('npx', ['--yes', 'http-server', BYGG, '-p', String(PORT_WEB), '-c-1', '--silent'], { stdio: 'ignore', detached: false });
	const chromeBin = ['/opt/hermes/tools/chromium-1254/chrome-linux64/chrome', 'chromium-browser', 'chromium', 'google-chrome', 'chrome']
		.find((p) => existsSync(p));
	if (!chromeBin) throw new Error('fant ingen Chromium/Chrome (forventet /opt/hermes/tools/chromium-* eller på PATH)');
	const profil = mkdtempSync(join(tmpdir(), 'liturgi-web-smoke-'));
	const chrome = spawn(chromeBin, [
		'--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
		`--remote-debugging-port=${PORT_CDP}`, `--user-data-dir=${profil}`, 'about:blank'
	], { stdio: 'ignore' });
	// vent på CDP
	let wsUrl = null;
	for (let i = 0; i < 40 && !wsUrl; i++) {
		await vent(250);
		try {
			const res = await fetch(`http://127.0.0.1:${PORT_CDP}/json/list`);
			const targets = await res.json();
			wsUrl = targets.find((t) => t.type === 'page')?.webSocketDebuggerUrl;
		} catch { }
	}
	if (!wsUrl) throw new Error('CDP ikke tilgjengelig');
	return { server, chrome, profil, wsUrl };
}

class Cdp {
	constructor(ws) {
		this.ws = new WebSocket(ws); this.id = 0; this.venter = new Map();
		this.ws.onmessage = (e) => this.paMelding(e.data);
		this.klar = new Promise((resolve, reject) => {
			this.ws.onopen = resolve;
			this.ws.onerror = () => reject(new Error('WebSocket-feil mot CDP'));
		});
	}
	paMelding(data) {
		const m = JSON.parse(data);
		if (m.id && this.venter.has(m.id)) { this.venter.get(m.id)(m); this.venter.delete(m.id); }
	}
	send(method, params = {}) {
		const id = ++this.id;
		return this.klar.then(() => new Promise((resolve) => {
			this.venter.set(id, resolve);
			this.ws.send(JSON.stringify({ id, method, params }));
		}));
	}
	async eval(expr) {
		const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
		if (r.result?.exceptionDetails) throw new Error('JS-feil: ' + JSON.stringify(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails).slice(0, 300));
		return r.result?.result?.value;
	}
	async lukk() { try { this.ws.close(); } catch { } }
}

async function ventPaa(cdp, expr, maksMs = 15000) {
	const slutt = Date.now() + maksMs;
	while (Date.now() < slutt) {
		const v = await cdp.eval(expr);
		if (v) return v;
		await vent(250);
	}
	return null;
}

async function hoved() {
	const { server, chrome, profil, wsUrl } = await start();
	const cdp = new Cdp(wsUrl);
	try {
		await cdp.send('Runtime.enable');
		await cdp.send('Page.enable');
		await cdp.send('Page.navigate', { url: `http://127.0.0.1:${PORT_WEB}/` });
		const klar = await ventPaa(cdp, 'window.__app && Array.isArray(window.__app.services) ? true : false');
		ok('app lastet', klar === true);
		await cdp.eval(`window.__app.cm6Modus = true; window.__app.vimModus = true; window.__app.vimAktiv = true; window.__app.cm6Hybrid = false; true`);

		// 1) modal: pillene
		await cdp.eval(`document.querySelectorAll('button')[1].click(); true`);
		await ventPaa(cdp, `document.querySelector('#modal') ? true : false`);
		const pills = await cdp.eval(`[...document.querySelectorAll('#modal .fb-visning-velger button')].map((b) => b.textContent.trim())`);
		ok('navnemåte: "Navn på gudstjenesten" foran', pills.some((p) => p === 'Navn på gudstjenesten'));
		ok('navnemåte: "Kirke og avdøde" ikke for gudstjeneste', !pills.includes('Kirke og avdøde'));
		await cdp.eval(`[...document.querySelectorAll('#modal button')].find((x) => x.textContent.trim() === 'Gravferd')?.click(); true`);
		await vent(400);
		const pillsGf = await cdp.eval(`[...document.querySelectorAll('#modal .fb-visning-velger button')].map((b) => b.textContent.trim())`);
		ok('navnemåte: "Kirke og avdøde" for Gravferd', pillsGf.includes('Kirke og avdøde'));
		ok('navnemåte: "Navn på gravferden"', pillsGf.some((p) => p === 'Navn på gravferden'));

		// 2) opprett med Kirke og avdøde
		await cdp.eval(`[...document.querySelectorAll('#modal button')].find((x) => x.textContent.trim() === 'Kirke og avdøde')?.click(); true`);
		await cdp.eval(`(() => {
			const inputs = [...document.querySelectorAll('#modal input')].filter((i) => i.type !== 'date');
			const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
			set(inputs[0], 'Web Røyk'); set(inputs[1], 'Web kirke');
			inputs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			return true;
		})()`);
		const svc = await ventPaa(cdp, `(() => { const a = window.__app; const s = a.services[a.services.length - 1]; return s?.dynamiske && Object.keys(s.dynamiske).length ? s.name : null; })()`);
		ok('gravferd opprettet med dynamiske felter (' + (svc ?? 'ikke') + ')', !!svc);

		// 3) editor: chip viser verdien
		await cdp.eval(`window.__app.current = window.__app.services[window.__app.services.length - 1]; window.__app.visning = 'editor'; true`);
		await ventPaa(cdp, `document.querySelector('.cmt-boks') ? true : false`);
		await cdp.eval(`(() => { const b = [...document.querySelectorAll('.cmt-boks')].find((b) => b.textContent.includes('ta avskjed')); b?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 300, clientY: 300 })); return true; })()`);
		await ventPaa(cdp, `document.querySelector('.cm-editor') ? true : false`);
		// headless-fellen: CM6 rendrer kun DOM for synlig viewport — scroll boksen
		// inn i vinduet før chip-lesingen
		await cdp.eval(`(() => { const b = [...document.querySelectorAll('.cmt-boks.redigerer')][0] ?? document.querySelector('.cmt-boks'); b?.scrollIntoView({ block: 'center' }); return true; })()`);
		await vent(700);
		const chips = await cdp.eval(`[...document.querySelectorAll('.cm-chip')].map((x) => x.textContent)`);
		ok('CM6-chip viser feltverdiene ("Web Røyk"/"Web kirke"), fikk: ' + JSON.stringify(chips), chips.includes('Web Røyk') && chips.includes('Web kirke'));

		// 4) vim j/l-markering
		await cdp.eval(`(() => { const f = [...document.querySelectorAll('button')].find((b) => b.title === 'Ferdig (lukk redigering)'); f?.click(); return true; })()`);
		await vent(700);
		await cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true })); true`);
		await vent(500);
		const mark = await cdp.eval(`document.querySelector('.vim-mark')?.textContent?.slice(0, 20) ?? null`);
		ok('vim j markerer ledd (' + JSON.stringify(mark ?? '') + ')', !!mark);
		await cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', bubbles: true, cancelable: true })); true`);
		await vent(600);
		const del = await cdp.eval(`document.querySelector('.vim-mark')?.dataset?.vimDel ?? null`);
		ok('vim l går inn i leddet (underdel: ' + (del ?? 'ingen') + ')', !!del);

		// 5) slett ledd -> ⌘Z
		await cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`);
		await vent(500);
		const før = await cdp.eval(`(window.__app.current?.sections ?? []).flatMap((s) => s.items ?? []).length`);
		await cdp.eval(`(() => { const b = document.querySelectorAll('.cmt-boks')[2]; b?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 200 })); return true; })()`);
		await ventPaa(cdp, `[...document.querySelectorAll('[role="menuitem"]')].some((m) => /slett/i.test(m.textContent)) ? true : false`);
		await cdp.eval(`[...document.querySelectorAll('[role="menuitem"]')].find((m) => /slett/i.test(m.textContent)).click(); true`);
		await vent(500);
		await cdp.eval(`[...document.querySelectorAll('#modal button')].find((b) => b.textContent.trim() === 'Slett')?.click(); true`);
		await vent(900);
		const etterSlett = await cdp.eval(`(window.__app.current?.sections ?? []).flatMap((s) => s.items ?? []).length`);
		ok('ledd slettet (' + før + ' -> ' + etterSlett + ')', etterSlett < før);
		await cdp.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true, cancelable: true })); true`);
		await vent(1000);
		const etterZ = await cdp.eval(`(window.__app.current?.sections ?? []).flatMap((s) => s.items ?? []).length`);
		ok('⌘Z gjenopprettet leddet (' + etterZ + ')', etterZ === før);
	} finally {
		await cdp.lukk();
		try { chrome.kill(); } catch { }
		try { server.kill(); } catch { }
		try { rmSync(profil, { recursive: true, force: true }); } catch { }
	}
	if (feiler.length) { console.error('web-smoke FEILET: ' + feiler.join('; ')); process.exit(1); }
	console.log('web-smoke: alle sjekker ok');
	process.exit(0);
}

hoved().catch((e) => { console.error('web-smoke kastet: ' + (e?.message ?? e)); process.exit(1); });
