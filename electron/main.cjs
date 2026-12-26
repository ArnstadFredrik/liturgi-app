// Electron-hovedprosess: serverer den statiske SvelteKit-bygget (build/)
// på localhost og legger på bibel.no-proxyen (samme som vite.config.js),
// så kirkeårsfunksjonen fungerer også i den pakkede appen.
const { app, BrowserWindow, shell, ipcMain, dialog, nativeTheme, Menu } = require('electron');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const url = require('url');
const { execFileSync, execFile } = require('node:child_process');
const { konverterLiturgi } = require('./konverter.cjs');
const vedleggMappeModul = require('./vedlegg-mappe.cjs');

// ---------- fil-dialoger: lagre/åpne liturgi-filer (.liturgi, json-innhold) ----------
ipcMain.on('app:dirty', (e, v) => {
	const win = BrowserWindow.fromWebContents(e.sender);
	if (win) win.__dirty = v;
});

// versjonsinfo til innstillingssiden: package.json-versjon + byggnummer (tidsstempel ved bygg)
ipcMain.handle('app:info', () => {
	const bygg = fs.existsSync(path.join(__dirname, 'byggnr.txt'))
		? fs.readFileSync(path.join(__dirname, 'byggnr.txt'), 'utf8').trim()
		: ''; // mangler = release-bygg: vis bare versjonsnummeret
	return { versjon: app.getVersion(), bygg };
});

// renderer har lagret og ber om å avslutte (etter «app:save-then-close»)
ipcMain.on('app:force-close', (e) => {
	const win = BrowserWindow.fromWebContents(e.sender);
	if (win) win.__forceClose = true;
	app.exit(0); // app.quit() virker ikke etter kansellert quit
});

/** Lagre eksportfil (PDF base64) — i samme mappe som gudstjenesten, ellers Dokumenter/Liturgi. */
ipcMain.handle('eksport:lagre-pdf', (_e, { base64, filnavn, sti }) => {
	try {
		const dir = sti
			? path.dirname(sti)
			: path.join(app.getPath('documents'), 'Liturgi');
		fs.mkdirSync(dir, { recursive: true });
		const p = path.join(dir, filnavn);
		fs.writeFileSync(p, Buffer.from(base64, 'base64'));
		return { ok: true, filePath: p };
	} catch (err) {
		return { ok: false, error: String(err?.message ?? err) };
	}
});

// ---------- myPresenter: send gudstjenesten rett til det lokale API-et ----------
// Kjører i HOVEDPROSSEN: Node sin WebSocket (undici) sender ingen Origin-header,
// så den slipper gjennom kjernens 403-regel som stopper nettlesere
// (api/src/server.rs avviser alle WS-håndtrykk med Origin).
ipcMain.handle('mypresenter:send', async (_e, { pakke, url }) => {
	const logg = [];
	try {
		if (!pakke || !Array.isArray(pakke.songs) || !Array.isArray(pakke.segments)) {
			return { ok: false, error: 'Ugyldig pakke' };
		}
		const adresse = url || 'ws://127.0.0.1:4710';
		const ws = new WebSocket(adresse);
		const ventende = new Map();
		let n = 0;
		logg.push('Kobler til ' + adresse);
		await new Promise((lose, kast) => {
			const tidsavbrudd = setTimeout(() => kast(new Error('Tidsavbrudd — svarer myPresenter på ' + adresse + '?')), 15000);
			ws.addEventListener('open', () => { clearTimeout(tidsavbrudd); lose(); });
			ws.addEventListener('error', () => { clearTimeout(tidsavbrudd); kast(new Error('Klarte ikke koble til ' + adresse)); });
		});
		ws.addEventListener('message', (m) => {
			let meld; try { meld = JSON.parse(String(m.data)); } catch { return; }
			const r = meld.response;
			if (r && r.id && ventende.has(String(r.id))) {
				const v = ventende.get(String(r.id));
				ventende.delete(String(r.id));
				if (r.error) v.kast(new Error(v.navn + ': ' + (typeof r.error === 'string' ? r.error : JSON.stringify(r.error))));
				else v.lose(r);
			}
		});
		function ask(body) {
			return new Promise((lose, kast) => {
				const id = String(++n);
				ventende.set(id, { lose, kast, navn: Object.keys(body)[0] });
				ws.send(JSON.stringify({ request: { id, ...body } }));
			});
		}
		ws.send(JSON.stringify({ hello: { protocolMajor: 1, protocolMinor: 84, client: 'liturgi-app' } }));
		logg.push('Koblet til');
		const cards = {};
		for (const sang of pakke.songs) {
			const pr = await ask({ proposeSong: { text: sang.text, name: sang.name, linesPerSlide: pakke.linesPerSlide || 2, library: 'Song' } });
			const p = pr.songProposal.presentation;
			p.id = p.id || crypto.randomUUID();
			await ask({ editPresentation: { id: p.id, ops: [{ replace: p }] } });
			cards[sang.name] = { id: crypto.randomUUID(), presentation: { name: sang.name, presentationId: p.id, libraryCategory: 'Song' } };
			logg.push('Salme importert: ' + sang.name);
		}
		const segments = pakke.segments.map((s) => ({
			id: crypto.randomUUID(),
			name: s.name,
			items: s.items.map((it) => (it.presentation
				? { ...cards[it.presentation.name], operator_note: it.note || '' }
				: { id: crypto.randomUUID(), placeholder: it.placeholder, operator_note: it.note || '' })),
		}));
		let done;
		try {
			done = await ask({ editRundown: { replace: { name: pakke.name, date: pakke.date || undefined, segments } } });
			logg.push('Rundown opprettet: ' + pakke.name + ' (id ' + (done.done?.id ?? '?') + ')');
		} catch (e) {
			// 22.12: rå responsen med i loggen — 'REJECTED'/valideringsfeil fra
			// kjernen må være lesbare for å kunne rette payloaden
			logg.push('editRundown FEILET: ' + e.message);
			throw e;
		}
		try { await ask({ live: { selectRundown: done.done.id } }); logg.push('Valgt i myPresenter'); } catch { logg.push('(valg av rundown hoppet over)'); }
		try { ws.close(); } catch { /* allerede lukket */ }
		return { ok: true, logg, rundownId: done.done?.id ?? null };
	} catch (err) {
		return { ok: false, error: String(err?.message ?? err), logg };
	}
});

ipcMain.handle('liturgi:save-file', async (_e, payload) => {
	try {
		const { defaultName = 'gudstjeneste.liturgi', json, testPath, filters: velgFilters } = payload ?? {};
		// JSON-eksporter (.json) må ikke foreslås som .liturgi-fil
		const filters = velgFilters
			?? (/\.json$/i.test(defaultName)
				? [{ name: 'JSON', extensions: ['json'] }]
				: [
					{ name: 'Liturgi-filer', extensions: ['liturgi', 'limal'] },
					{ name: 'JSON', extensions: ['json'] }
				]);
		let filePath;
		if (testPath) {
			// direkte-skriv (brukes av automatisert testing)
			filePath = testPath;
		} else {
			const win = BrowserWindow.getFocusedWindow();
			const { canceled, filePath: chosen } = await dialog.showSaveDialog(win, {
				title: 'Lagre liturgi',
				defaultPath: path.join(app.getPath('documents'), defaultName),
				filters
			});
			if (canceled || !chosen) return { ok: false, canceled: true };
			filePath = chosen;
		}
		fs.writeFileSync(filePath, json, 'utf8');
		return { ok: true, filePath };
	} catch (err) {
		return { ok: false, error: String(err?.message ?? err) };
	}
});

ipcMain.handle('liturgi:open-file', async () => {
	try {
		const win = BrowserWindow.getFocusedWindow();
		const { canceled, filePaths } = await dialog.showOpenDialog(win, {
			title: 'Åpne liturgi',
			defaultPath: app.getPath('documents'),
			filters: [
				{ name: 'Liturgi-filer', extensions: ['liturgi', 'limal', 'json'] }
			],
			properties: ['openFile']
		});
		if (canceled || !filePaths?.length) return { ok: false, canceled: true };
		return { ok: true, json: fs.readFileSync(filePaths[0], 'utf8'), filePath: filePaths[0] };
	} catch (err) {
		return { ok: false, error: String(err?.message ?? err) };
	}
});

// Lokale maler lagres som .liturgi-filer i ~/.config/Liturgi/maler
// Lokale maler lagres som .liturgi-filer i ~/.config/Liturgi/maler/
//   - originaler/    : innebygde originalmaler (gjenopprettes hvis mangler)
//   - brukermaler/   : maler laget i appen
const TPL_SUBDIRS = ['originaler', 'brukermaler'];
let tplFolder = null;
function templatesDir(sub = 'brukermaler') {
	if (!tplFolder) {
		// Windows: %APPDATA%\Liturgi\maler (userData); mac/linux: ~/.config/Liturgi/maler
		// (Electrons userData på linux ER ~/.config/<navn>, så stien er identisk der).
		tplFolder = process.platform === 'win32'
			? path.join(app.getPath('userData'), 'maler')
			: path.join(os.homedir(), '.config', 'Liturgi', 'maler');
	}
	const d = path.join(tplFolder, sub);
	try { fs.mkdirSync(d, { recursive: true }); } catch {}
	return d;
}

function readTplMeta(p) {
	try {
		const d = JSON.parse(fs.readFileSync(p, 'utf8'));
		const data = d?.liturgiFormat ? d.data : d;
		if (!data?.sections) return null;
		return { path: p, name: data.name ?? path.basename(p, '.liturgi'), mtime: fs.statSync(p).mtimeMs };
	} catch { return null; }
}

ipcMain.handle('tpl:list', async () => {
	try {
		const dirs = {};
		for (const sub of TPL_SUBDIRS) dirs[sub] = templatesDir(sub);
		const readDir = (dir) => fs.readdirSync(dir)
			.filter((f) => /\.(liturgi|limal)$/i.test(f))
			.map((f) => readTplMeta(path.join(dir, f)))
			.filter(Boolean)
			.sort((a, b) => a.name.localeCompare(b.name, 'nb'));
		return { ok: true, dirs, originaler: readDir(dirs.originaler), brukermaler: readDir(dirs.brukermaler) };
	} catch (err) {
		return { ok: false, error: String(err?.message ?? err) };
	}
});

ipcMain.handle('tpl:read', async (_e, { path: p }) => {
	try { return { ok: true, json: fs.readFileSync(p, 'utf8'), filePath: p }; }
	catch (err) { return { ok: false, error: String(err?.message ?? err) }; }
});

// Konverter en Word/PDF-liturgi til .limal-mal og lagre som brukermal.
// Heuristisk førsteutkast (rolle-markering, bibelreferanser, notater) —
// malen kan finpusses i redigeringsvisningen etterpå.
async function konverterOgLagre(fil) {
	const { mal, advarsler } = konverterLiturgi(fil);
	// unikt filnavn i brukermaler
	const safe = (mal.name || 'mal').replace(/[\\/:*?"<>|]+/g, '').trim() || 'mal';
	const dir = templatesDir('brukermaler');
	const taken = new Set(fs.readdirSync(dir).map((f) => f.toLowerCase()));
	let navnFil = `${safe}.limal`, n = 2;
	while (taken.has(navnFil.toLowerCase())) { navnFil = `${safe} (${n}).limal`; n++; }
	const sti = path.join(dir, navnFil);
	const json = JSON.stringify({ liturgiFormat: 1, kind: 'template', data: mal }, null, '	');
	fs.writeFileSync(sti, json, 'utf8');
	const antLedd = mal.sections.reduce((sum, s) => sum + s.items.length, 0);
	return { ok: true, path: sti, name: mal.name, seksjoner: mal.sections.length, ledd: antLedd, advarsler };
}

ipcMain.handle('mal:konverter', async () => {
	try {
		const win = BrowserWindow.getFocusedWindow();
		const { canceled, filePaths } = await dialog.showOpenDialog(win, {
			title: 'Konverter liturgi til mal',
			defaultPath: app.getPath('documents'),
			filters: [
				{ name: 'Word eller PDF', extensions: ['docx', 'pdf'] }
			],
			properties: ['openFile']
		});
		if (canceled || !filePaths?.length) return { ok: false, canceled: true };
		return konverterOgLagre(filePaths[0]);
	} catch (err) {
		return { ok: false, error: String(err?.message ?? err) };
	}
});

// Konverter en spesifikk fil (drag-and-drop fra konverter-modalen)
ipcMain.handle('mal:konverter-fil', async (_e, { sti }) => {
	try {
		if (!sti || !/\.(docx|pdf)$/i.test(sti)) return { ok: false, error: 'Filformatet støttes ikke — bruk .docx eller .pdf' };
		return konverterOgLagre(sti);
	} catch (err) {
		return { ok: false, error: String(err?.message ?? err) };
	}
});



ipcMain.handle('tpl:write', async (_e, { path: p, json }) => {
	try {
		fs.mkdirSync(path.dirname(p), { recursive: true });
		fs.writeFileSync(p, json, 'utf8'); return { ok: true, filePath: p };
	}
	catch (err) { return { ok: false, error: String(err?.message ?? err) }; }
});

ipcMain.handle('tpl:delete', async (_e, { path: p }) => {
	try {
		// flytt til papirkurven (plattformuavhengig Electron-API)
		await shell.trashItem(p);
		return { ok: true };
	} catch (err) {
		return { ok: false, error: String(err?.message ?? err) };
	}
});

const { dbGet, dbSet, recList, recTouch, recRemove, bibCounts, bibSig, bibSync, bibSearch, bibUserList, bibUserAdd, bibUserUpdate, bibUserDelete } = require('./db.cjs');

ipcMain.handle('db:get', (_e, key) => { try { return { ok: true, value: dbGet(key) }; } catch (err) { return { ok: false, error: String(err?.message ?? err) }; } });
ipcMain.handle('db:set', (_e, { key, value }) => { try { dbSet(key, value); return { ok: true }; } catch (err) { return { ok: false, error: String(err?.message ?? err) }; } });
ipcMain.handle('rec:list', () => { try { return { ok: true, list: recList() }; } catch (err) { return { ok: false, error: String(err?.message ?? err) }; } });
ipcMain.handle('rec:touch', (_e, { path: p, name, date, kirkeaar }) => { try { recTouch(p, name, date, kirkeaar); return { ok: true }; } catch (err) { return { ok: false, error: String(err?.message ?? err) }; } });
ipcMain.handle('rec:remove', (_e, { path: p }) => { try { recRemove(p); return { ok: true }; } catch (err) { return { ok: false, error: String(err?.message ?? err) }; } });
ipcMain.handle('bib:counts', () => { try { return { ok: true, counts: bibCounts(), sig: bibSig() }; } catch (err) { return { ok: false, error: String(err?.message ?? err) }; } });

// NATIV kontekstmeny (macOS-stil, Menu.popup): renderer sender en punktliste
// [{ id, label, enabled }] eller 'sep' — klikk sendes tilbake som meny:handling
// og kjøres av rendererens kjorMenyId (samme rute som menylinjen).
ipcMain.handle('ctx:nativ', (e, punkter) => {
	try {
		const mal = (punkter ?? [])
			.map((p) => (p === 'sep' ? { type: 'separator' } : p))
			.filter((p) => p && (p.type === 'separator' || (p.label && p.id)))
			.map((p) => (p.type === 'separator'
				? p
				: { label: p.label, enabled: p.enabled !== false, click: () => e.sender.send('meny:handling', p.id) }));
		// NB: uten callback blokkerer popup() hovedtråden til menyen lukkes —
		// da går invoke-svaret tapt og rendereren fryser. Med callback er den asynkron.
		Menu.buildFromTemplate(mal).popup({ window: BrowserWindow.fromWebContents(e.sender), callback: () => {} });
		return { ok: true };
	} catch (err) { return { ok: false, error: String(err?.message ?? err) }; }
});

// ---------- prekenforberedelser: mappe-tre, filer og prosjekt-oppsett ----------
const FORB_STD = () => path.join(app.getPath('documents'), 'Liturgi', 'forberedelse');
const forbMappeLagret = () => dbGet('prekenforberedelseMappe') || '';

/** Katalog-oppføring ÉN mapper-nivå om gangen (lazyes i treet): mapper + .md-filer.
 *  Ingen rekursjon og ingen symlink-following — en stor mappe (eller en sky-mappe
 *  med aliaser) kan ellers fryse appen i minutter ved mount/oppdatering. */
function forbListe(dir) {
	const ut = [];
	for (const navn of fs.readdirSync(dir).sort((a, b) => a.localeCompare(b, 'nb'))) {
		if (navn.startsWith('.')) continue;
		const full = path.join(dir, navn);
		let st;
		try { st = fs.lstatSync(full); } catch { continue; } // f.eks. forsvunnet fil
		if (st.isSymbolicLink()) continue; // aldri følg lenker (loop- og skymappe-vern)
		if (st.isDirectory()) ut.push({ navn, sti: full, mappe: true });
		else if (navn.toLowerCase().endsWith('.md')) ut.push({ navn, sti: full, mappe: false });
	}
	return ut;
}

ipcMain.handle('forb:velg-mappe', async (_e, { defaultSti }) => {
	try {
		const win = BrowserWindow.getFocusedWindow();
		const { canceled, filePaths } = await dialog.showOpenDialog(win, {
			title: 'Velg mappe for prekenforberedelser',
			defaultPath: defaultSti || forbMappeLagret() || FORB_STD(),
			properties: ['openDirectory', 'createDirectory']
		});
		if (canceled || !filePaths?.length) return { ok: false, canceled: true };
		return { ok: true, sti: filePaths[0] };
	} catch (err) {
		return { ok: false, error: String(err?.message ?? err) };
	}
});

ipcMain.handle('forb:mappe', (_e, { path: p }) => {
	try {
		const mappe = forbMappeLagret() || p;
		if (!mappe || !fs.existsSync(mappe)) return { ok: true, entries: [], tom: true };
		return { ok: true, entries: forbListe(p || mappe) };
	} catch (err) {
		return { ok: false, error: String(err?.message ?? err) };
	}
});

ipcMain.handle('forb:les-fil', (_e, { path: p }) => {
	try {
		return { ok: true, tekst: fs.readFileSync(p, 'utf8'), mtime: fs.statSync(p).mtimeMs };
	} catch (err) {
		return { ok: false, error: String(err?.message ?? err) };
	}
});

ipcMain.handle('forb:lagre-fil', (_e, { path: p, tekst }) => {
	try {
		fs.mkdirSync(path.dirname(p), { recursive: true });
		fs.writeFileSync(p, tekst, 'utf8');
		return { ok: true, mtime: fs.statSync(p).mtimeMs };
	} catch (err) {
		return { ok: false, error: String(err?.message ?? err) };
	}
});

ipcMain.handle('forb:lag-prosjekt', (_e, { mappe, dagNavn, filer }) => {
	try {
		const dagMappe = path.join(mappe, dagNavn);
		fs.mkdirSync(dagMappe, { recursive: true });
		const laget = [];
		for (const [navn, innhold] of Object.entries(filer ?? {})) {
			const full = path.join(dagMappe, navn);
			if (!fs.existsSync(full)) {
				// base64-innhold (Word-filer fra renderer) skrives binrt
				if (innhold && typeof innhold === 'object' && typeof innhold.base64 === 'string') {
					fs.writeFileSync(full, Buffer.from(innhold.base64, 'base64'));
				} else {
					fs.writeFileSync(full, String(innhold ?? ''), 'utf8');
				}
				laget.push(navn);
			}
		}
		const eksisterende = Object.keys(filer ?? {}).length - laget.length;
		return { ok: true, sti: dagMappe, laget, eksisterende };
	} catch (err) {
		return { ok: false, error: String(err?.message ?? err) };
	}
});

ipcMain.handle('forb:migrer', (_e, { fra, til }) => {
	try {
		if (!fra || !til || fra === til) return { ok: true, antall: 0 };
		fs.mkdirSync(til, { recursive: true });
		let antall = 0;
		if (fs.existsSync(fra)) {
			for (const navn of fs.readdirSync(fra)) {
				fs.renameSync(path.join(fra, navn), path.join(til, navn));
				antall++;
			}
			// gammel mappe fjernes bare hvis den nå er tom (aldri slette innhold)
			try { fs.rmdirSync(fra); } catch { /* ikke tom — beholdes */ }
		}
		return { ok: true, antall };
	} catch (err) {
		return { ok: false, error: String(err?.message ?? err) };
	}
});
ipcMain.handle('bib:user:list', () => { try { return { ok: true, rows: bibUserList() }; } catch (err) { return { ok: false, error: String(err?.message ?? err) }; } });
ipcMain.handle('bib:user:add', (_e, r) => { try { return { ok: true, id: bibUserAdd(r) }; } catch (err) { return { ok: false, error: String(err?.message ?? err) }; } });
ipcMain.handle('bib:user:update', (_e, { id, r }) => { try { bibUserUpdate(id, r); return { ok: true }; } catch (err) { return { ok: false, error: String(err?.message ?? err) }; } });
ipcMain.handle('bib:user:delete', (_e, { id }) => { try { bibUserDelete(id); return { ok: true }; } catch (err) { return { ok: false, error: String(err?.message ?? err) }; } });
ipcMain.handle('bib:sync', (_e, { source, entries }) => { try { bibSync(source, entries); return { ok: true }; } catch (err) { return { ok: false, error: String(err?.message ?? err) }; } });
ipcMain.handle('bib:search', (_e, { q }) => { try { return { ok: true, rows: bibSearch(q) }; } catch (err) { return { ok: false, error: String(err?.message ?? err) }; } });

// Gudstjenester lagres som .liturgi-filer i ~/Documents/Liturgi
let svcFolder = null;
function servicesDir() {
	if (!svcFolder) {
		svcFolder = path.join(app.getPath('documents'), 'Liturgi');
		try { fs.mkdirSync(svcFolder, { recursive: true }); } catch {}
	}
	return svcFolder;
}

function readSvcMeta(p) {
	try {
		const d = JSON.parse(fs.readFileSync(p, 'utf8'));
		const data = d?.liturgiFormat ? d.data : d;
		if (!data?.sections) return null;
		return { path: p, name: data.name ?? path.basename(p, '.liturgi'), date: data.date ?? '' };
	} catch { return null; }
}

ipcMain.handle('svc:list', async () => {
	try {
		const dir = servicesDir();
		const files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.liturgi'));
		const list = files
			.map((f) => {
				const p = path.join(dir, f);
				const m = readSvcMeta(p);
				return m ? { ...m, mtime: fs.statSync(p).mtimeMs } : null;
			})
			.filter(Boolean)
			.sort((a, b) => b.mtime - a.mtime);
		return { ok: true, list, dir };
	} catch (err) {
		return { ok: false, error: String(err?.message ?? err) };
	}
});

ipcMain.handle('svc:read', async (_e, { path: p }) => {
	try { return { ok: true, json: fs.readFileSync(p, 'utf8'), filePath: p }; }
	catch (err) { return { ok: false, error: String(err?.message ?? err) }; }
});

// ---------- eksternt innhold (vedlegg) til ledd: sidekatalog ved siden av .liturgi ----------
function vedleggMappe(litPath) {
	// fast «vedlegg»-mappe ved siden av .liturgi-fila; ulagrede dokumenter
	// får tmp-mappen (flyttes til plassen ved lagring, se vedlegg:flytt-tmp)
	return vedleggMappeModul.vedleggMappe(litPath);
}
const VEDLEGG_TYPER = {
	'.png': 'bilde', '.jpg': 'bilde', '.jpeg': 'bilde', '.webp': 'bilde', '.gif': 'bilde',
	'.mp4': 'video', '.mov': 'video', '.m4v': 'video',
	'.mp3': 'lyd', '.m4a': 'lyd', '.wav': 'lyd',
	'.pdf': 'pdf', '.pptx': 'pptx'
};
const MIME_TYPER = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.m4v': 'video/mp4', '.mp3': 'audio/mpeg', '.m4a': 'audio/mpeg', '.wav': 'audio/wav', '.pdf': 'application/pdf' };
/** Reserver vedleggsnavn og returner entry med en gang — selve kopieringa
 *  går i bakgrunnen (startVedleggKopi) så main-prosessen ikke blokkerer på
 *  store filmfiler (applokket stod og spant før). Filen kopieres til
 *  '<navn>.part' og døpes om når den er komplett. */
/** Metadata for en kildefil uten å reservere navn (brukes når innholdet
 *  allerede finnes i vedlegg-mappen og vi gjenbruker den eksisterende fila). */
function vedleggReserverMeta(sti) {
	const navn = path.basename(sti);
	return { navn: path.basename(navn, path.extname(navn)) || navn, type: VEDLEGG_TYPER[path.extname(navn).toLowerCase()] ?? 'annet', bytes: fs.statSync(sti).size };
}
function vedleggReserver(litPath, sti) {
	const mappe = vedleggMappe(litPath);
	fs.mkdirSync(mappe, { recursive: true });
	let navn = path.basename(sti);
	let full = path.join(mappe, navn);
	let nr = 1;
	while (fs.existsSync(full)) {
		const ext = path.extname(navn); const stamme = navn.slice(0, navn.length - ext.length);
		full = path.join(mappe, stamme + ' (' + (nr++) + ')' + ext);
	}
	return { navn: path.basename(navn, path.extname(navn)) || navn, fil: path.basename(full), type: VEDLEGG_TYPER[path.extname(full).toLowerCase()] ?? 'annet', bytes: fs.statSync(sti).size };
}

// pågående bakgrunnskopier (filnavn → promise) — flytt-tmp venter på dem
const vedleggKopierer = new Map();
function startVedleggKopi(litPath, entry, sti, sender) {
	const mappe = vedleggMappe(litPath);
	const full = path.join(mappe, entry.fil);
	const part = full + '.part';
	const p = fs.promises.copyFile(sti, part)
		.then(() => fs.promises.rename(part, full))
		.then(() => { try { sender.send('vedlegg:kopi-status', { fil: entry.fil, status: 'ferdig', bytes: fs.statSync(full).size }); } catch { } })
		.catch((feil) => {
			try { fs.rmSync(part, { force: true }); } catch { }
			try { sender.send('vedlegg:kopi-status', { fil: entry.fil, status: 'feil', error: String(feil?.message ?? feil) }); } catch { }
		})
		.finally(() => vedleggKopierer.delete(entry.fil));
	vedleggKopierer.set(entry.fil, p);
}
function vedleggFullSti(litPath, fil) {
	// først den navngitte mappen, så fallback-sæk etter '*.filer/<fil>' i mappen
	const eksakt = path.join(vedleggMappe(litPath), fil);
	if (fs.existsSync(eksakt)) return eksakt;
	const dir = path.dirname(litPath || '');
	const treff = path.resolve(dir, fil);
	if (fs.existsSync(treff) && treff.startsWith(path.resolve(dir))) return treff;
	for (const n of fs.readdirSync(dir)) {
		if (n.endsWith('.filer')) {
			const f = path.join(dir, n, fil);
			if (fs.existsSync(f)) return f;
		}
	}
	return null;
}
// --- Hash-dedupe: samme filinnhold legges aldri to ganger i vedleggs-mappen.
// Nye vedlegg gjenbruker en eksisterende fil med identisk innhold (sha256) —
// lesbare navn beholdes, og 'navn (2).ext'-duplikater oppstår ikke.
const crypto = require('node:crypto');
function filHash(sti) {
	return new Promise((res) => {
		try {
			const h = crypto.createHash('sha256');
			const s = fs.createReadStream(sti);
			s.on('data', (d) => h.update(d));
			s.on('end', () => res(h.digest('hex')));
			s.on('error', () => res(null));
		} catch { res(null); }
	});
}
const vedleggHashCache = new Map(); // sti → { hash, mtimeMs, size } (filene i vedlegg-mappen)
async function finnVedleggDuplikat(litPath, sti) {
	try {
		const hash = await filHash(sti);
		if (!hash) return null;
		const mappe = vedleggMappe(litPath);
		if (!fs.existsSync(mappe)) return null;
		for (const navn of fs.readdirSync(mappe)) {
			if (navn.endsWith('.part') || navn.endsWith('.poster.jpg')) continue;
			const full = path.join(mappe, navn);
			let st; try { st = fs.statSync(full); } catch { continue; }
			if (!st.isFile()) continue;
			let oppf = vedleggHashCache.get(full);
			if (!oppf || oppf.mtimeMs !== st.mtimeMs || oppf.size !== st.size) {
				const h2 = await filHash(full);
				if (!h2) continue;
				oppf = { hash: h2, mtimeMs: st.mtimeMs, size: st.size };
				vedleggHashCache.set(full, oppf);
			}
			if (oppf.hash === hash) return navn;
		}
	} catch { }
	return null;
}

ipcMain.handle('vedlegg:legg-fra-dialog', async (_e, { litPath }) => {
	try {
		const win = BrowserWindow.getFocusedWindow() ?? undefined;
		const { canceled, filePaths } = await dialog.showOpenDialog(win ?? undefined, {
			title: 'Legg til eksternt innhold',
			properties: ['openFile', 'multiSelections'],
			filters: [{ name: 'Medie og dokumenter', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'mov', 'm4v', 'mp3', 'm4a', 'wav', 'pdf'] }]
		});
		if (canceled || !filePaths?.length) return { ok: true, filer: [] };
		const filer = [];
		for (const sti of filePaths) {
			const dup = await finnVedleggDuplikat(litPath, sti);
			if (dup) { filer.push({ ...vedleggReserverMeta(sti), fil: dup }); continue; }
			const e = vedleggReserver(litPath, sti);
			filer.push(e);
			startVedleggKopi(litPath, e, sti, _e.sender);
		}
		return { ok: true, filer };
	} catch (err) { return { ok: false, error: String(err?.message ?? err) }; }
});
ipcMain.handle('vedlegg:legg-kopi', async (_e, { litPath, stier }) => {
	try {
		const stier2 = (stier ?? []).filter(Boolean);
		const finnes = await Promise.all(stier2.map((s) => fs.promises.stat(s).then((st) => st.isFile()).catch(() => false)));
		const gyldige = stier2.filter((s, i) => finnes[i]);
		const filer = [];
		for (const sti of gyldige) {
			const dup = await finnVedleggDuplikat(litPath, sti);
			if (dup) { filer.push({ ...vedleggReserverMeta(sti), fil: dup }); continue; }
			const e = vedleggReserver(litPath, sti);
			filer.push(e);
			startVedleggKopi(litPath, e, sti, _e.sender);
		}
		for (let i = 0; i < filer.length; i++) startVedleggKopi(litPath, filer[i], gyldige[i], _e.sender);
		return { ok: true, filer };
	} catch (err) { return { ok: false, error: String(err?.message ?? err) }; }
});
ipcMain.handle('vedlegg:les', async (_e, { litPath, fil }) => {
	try {
		const full = vedleggFullSti(litPath, fil);
		if (!full) return { ok: false, error: 'Filen ble ikke funnet' };
		const buf = await fs.promises.readFile(full); // asynkron — main forblir responsiv på store filmfiler
		return { ok: true, data: buf.toString('base64'), mime: MIME_TYPER[path.extname(full).toLowerCase()] ?? 'application/octet-stream' };
	} catch (err) { return { ok: false, error: String(err?.message ?? err) }; }
});
ipcMain.handle('vedlegg:apne', (_e, { litPath, fil }) => {
	try {
		const full = vedleggFullSti(litPath, fil);
		if (full) shell.showItemInFolder(full);
		return { ok: true };
	} catch (err) { return { ok: false, error: String(err?.message ?? err) }; }
});
ipcMain.handle('vedlegg:slett', async (_e, { litPath, fil }) => {
	try {
		const full = vedleggFullSti(litPath, fil);
		if (full) { try { await shell.trashItem(full); } catch { } }
		return { ok: true };
	} catch (err) { return { ok: false, error: String(err?.message ?? err) }; }
});

const SOFFICE_KANDIDATER = [
	'/Applications/LibreOffice.app/Contents/MacOS/soffice',
	'/usr/bin/soffice', '/opt/libreoffice/program/soffice',
	'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
];
ipcMain.handle('vedlegg:soffice-pdf', async (_e, { litPath, fil }) => {
	try {
		const full = vedleggFullSti(litPath, fil);
		if (!full) return { ok: false, error: 'Filen ble ikke funnet' };
		let soffice = SOFFICE_KANDIDATER.find((k) => fs.existsSync(k));
		if (!soffice) {
			try { execFileSync('soffice', ['--version'], { stdio: 'ignore', timeout: 15000 }); soffice = 'soffice'; }
			catch { return { ok: false, error: 'LibreOffice (soffice) er ikke installert på maskinen' }; }
		}
		const outDir = path.dirname(full);
		const pdfNavn = path.basename(full, path.extname(full)) + '.pdf';
		const pdfFull = path.join(outDir, pdfNavn);
		const trenger = !fs.existsSync(pdfFull) || fs.statSync(full).mtimeMs > fs.statSync(pdfFull).mtimeMs;
		if (trenger) {
			await new Promise((res, avv) => {
				execFile(soffice, ['--headless', '--norestore', '--convert-to', 'pdf', '--outdir', outDir, full], { timeout: 180000 }, (feil) => feil ? avv(feil) : res());
			});
		}
		if (!fs.existsSync(pdfFull)) return { ok: false, error: 'Konverteringa ga ingen PDF' };
		return { ok: true, data: fs.readFileSync(pdfFull).toString('base64'), mime: 'application/pdf' };
	} catch (err) { return { ok: false, error: String(err?.message ?? err) }; }
});

// ffmpeg: finnes på maskinen? (PATH + vanlige homebrew-steder) — resultatet caches
let ffmpegSti = null;
function finnFfmpeg() {
	if (ffmpegSti) return ffmpegSti;
	const kandidater = ['ffmpeg', '/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg'];
	for (const k of kandidater) {
		try { execFileSync(k, ['-version'], { stdio: 'ignore', timeout: 10000 }); ffmpegSti = k; return k; }
		catch { /* neste kandidat */ }
	}
	return null;
}

ipcMain.handle('vedlegg:ffmpeg-finnes', () => ({ ok: !!finnFfmpeg() }));

/** Ved lagring: vedleggsfiler for ulagrede dokumenter ligger i tmp-mappen —
 *  flytt de til «vedlegg»-mappen ved siden av den lagrede fila (og oppgi
 *  ev. nye navn så .liturgi-JSON'en kan skrives med riktige filreferanser).
 *  Lagre-som til ny mappe: vedleggene i den GAMLE mappen KOPIERES (begge
 *  dokumentene virker videre). Returnerer { flyttet: {gammel: ny} }. */
ipcMain.handle('vedlegg:flytt-tmp', async (_e, { litPath, gammelSti, filer }) => {
	try {
		if (!litPath) return { ok: true, flyttet: {} }; // fortsatt ulagret — ingenting å flytte til
		const malMappe = vedleggMappe(litPath);
		const kilder = [{ mappe: vedleggMappeModul.tmpMappe(), kopi: false }];
		if (gammelSti && gammelSti !== litPath) {
			// lagre-som til ny mappe: filene i den GAMLE mappen KOPIERES (sist
			// i rekken), så begge dokumentene beholder vedleggene sine
			kilder.push({ mappe: path.join(path.dirname(gammelSti), vedleggMappeModul.VEDLEGG_MAPPE_NAVN), kopi: true });
		}
		// vent på bakgrunnskopier av de listede filene («.part» skal være ferdig døpt)
		await Promise.allSettled(filer.filter((f) => vedleggKopierer.has(f)).map((f) => vedleggKopierer.get(f)));
		const r = vedleggMappeModul.flyttVedleggFiler(malMappe, kilder, filer);
		return { ok: true, flyttet: r.flyttet, oppdatert: r.oppdatert };
	} catch (err) { return { ok: false, error: String(err?.message ?? err) }; }
});

/** Konverter film/lyd til universelt avspillbart format (MP4 H.264 + AAC,
 *  respektive M4A for lyd) — CRF 18 (nær transparent) så kvalitetstapet er
 *  minimalt, +faststart for strømming fra filstart. Originalen beholdes. */
/** Poster-frame til filmvedlegg (brukes som forhåndsvisning + 'cover' i
 *  pptx-mediet) — genereres med ffmpeg og hurtiglagres som '<fil>.poster.jpg'. */
/** Kopier vedleggsfilene fra en tidligere gudstjeneste inn i tmp-mappen
 *  («Opprett fra gudstjeneste») — KOPI, aldri flytt: originalen beholder
 *  sine. Navnekollisjoner i tmp løses med ledigNavn ('navn (2).ext'). */
/** Foreldreløs-sjekk: hvilke vedleggsreferanser peker på filer som ikke
 *  finnes («flyttet du fila uten 'vedlegg'-mappen?»). */
ipcMain.handle('vedlegg:manglende', async (_e, { litPath, filer }) => {
	try {
		const mangler = (filer ?? []).filter((f) => typeof f === 'string' && f && !vedleggFullSti(litPath ?? '', f));
		return { ok: true, mangler };
	} catch (err) { return { ok: false, error: String(err?.message ?? err) }; }
});

/** Flytt gudstjenesten (fil + vedlegg-mappe) som én pakke: mappe-dialog,
 *  rename av fila, så-sammenslåing av vedlegg-mappen (flyttPakke). Gammel
 *  vedlegg-mappe ryddes i papirkurven hvis den er tom etter flytten. */
ipcMain.handle('fil:flytt-dialog', async (_e, { gammelSti }) => {
	try {
		if (!gammelSti || !fs.existsSync(gammelSti)) return { ok: false, error: 'Fila finnes ikke' };
		const win = BrowserWindow.getFocusedWindow() ?? undefined;
		const { canceled, filePaths } = await dialog.showOpenDialog(win ?? undefined, {
			title: 'Flytt gudstjenesten (fil og vedleggsmappe flyttes sammen)',
			properties: ['openDirectory', 'createDirectory'],
			buttonLabel: 'Flytt hit'
		});
		if (canceled || !filePaths?.length) return { ok: true, avbrutt: true };
		const r = vedleggMappeModul.flyttPakke(gammelSti, filePaths[0]);
		if (!r.ok) return { ok: false, error: r.feil };
		// gammel vedlegg-mappe er nå tom eller inneholder bare filer som fanns
		// i målet fra før — ryddes i papirkurven (aldri rm)
		const gammelVed = path.join(path.dirname(gammelSti), vedleggMappeModul.VEDLEGG_MAPPE_NAVN);
		try {
			if (fs.existsSync(gammelVed) && fs.readdirSync(gammelVed).length === 0) await shell.trashItem(gammelVed);
		} catch { }
		return { ok: true, nySti: r.nySti };
	} catch (err) { return { ok: false, error: String(err?.message ?? err) }; }
});

ipcMain.handle('vedlegg:kopi-til-tmp', async (_e, { gammelSti, filer }) => {
	try {
		if (!gammelSti || !Array.isArray(filer) || !filer.length) return { ok: true, flyttet: {} };
		const kildeMappe = path.join(path.dirname(gammelSti), vedleggMappeModul.VEDLEGG_MAPPE_NAVN);
		if (!fs.existsSync(kildeMappe)) return { ok: true, flyttet: {} };
		const tmp = vedleggMappeModul.tmpMappe();
		fs.mkdirSync(tmp, { recursive: true });
		const flyttet = {};
		await Promise.all(filer.filter((f) => typeof f === 'string' && f).map(async (f) => {
			const sikker = path.basename(f); // aldri stier inn fra rendereren
			const kilde = path.join(kildeMappe, sikker);
			if (!fs.existsSync(kilde)) return;
			const nytt = vedleggMappeModul.ledigNavn(tmp, sikker);
			const mal = path.join(tmp, nytt);
			const part = mal + '.part';
			try {
				await fs.promises.copyFile(kilde, part);
				await fs.promises.rename(part, mal);
				flyttet[sikker] = nytt;
			} catch { try { fs.rmSync(part, { force: true }); } catch { } }
		}));
		return { ok: true, flyttet };
	} catch (err) { return { ok: false, error: String(err?.message ?? err) }; }
});

ipcMain.handle('vedlegg:poster', async (_e, { litPath, fil }) => {
	try {
		const ff = finnFfmpeg();
		if (!ff) return { ok: false, error: 'ffmpeg er ikke installert på maskinen' };
		const full = vedleggFullSti(litPath, fil);
		if (!full) return { ok: false, error: 'Filen ble ikke funnet' };
		if (!/\.(mp4|m4v|mov|avi|mkv|webm)$/i.test(full)) return { ok: false, error: 'ikke en filmfil' };
		const posterNavn = path.basename(full, path.extname(full)) + '.poster.jpg';
		const posterFull = path.join(path.dirname(full), posterNavn);
		if (!fs.existsSync(posterFull)) {
			await new Promise((res, avv) => {
				// ramme fra 0,5 s (unngå svart førsteramme), skalert til 1280 bred
				execFile(ff, ['-y', '-ss', '0.5', '-i', full, '-frames:v', '1', '-vf', 'scale=1280:-2', '-q:v', '4', posterFull], { timeout: 60 * 1000 }, (feil) => feil ? avv(feil) : res());
			});
		}
		if (!fs.existsSync(posterFull)) return { ok: false, error: 'ffmpeg ga ingen poster' };
		return { ok: true, data: fs.readFileSync(posterFull).toString('base64'), mime: 'image/jpeg', fil: posterNavn };
	} catch (err) { return { ok: false, error: String(err?.message ?? err) }; }
});

ipcMain.handle('vedlegg:ffmpeg-konverter', async (_e, { litPath, fil }) => {
	try {
		const ff = finnFfmpeg();
		if (!ff) return { ok: false, error: 'ffmpeg er ikke installert på maskinen' };
		const full = vedleggFullSti(litPath, fil);
		if (!full) return { ok: false, error: 'Filen ble ikke funnet' };
		const erLyd = /\.(mp3|m4a|wav|aiff?|flac|ogg|opus)$/i.test(full);
		const utNavn = path.basename(full, path.extname(full)) + (erLyd ? '.m4a' : '.mp4');
		const utFull = path.join(path.dirname(full), utNavn);
		if (utNavn === path.basename(full)) return { ok: false, error: 'Filen er allerede i riktig format' };
		const args = erLyd
			? ['-y', '-i', full, '-c:a', 'aac', '-b:a', '192k', utFull]
			: ['-y', '-i', full, '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', utFull];
		await new Promise((res, avv) => {
			execFile(ff, args, { timeout: 30 * 60 * 1000, maxBuffer: 1024 * 1024 }, (feil) => feil ? avv(feil) : res());
		});
		if (!fs.existsSync(utFull)) return { ok: false, error: 'ffmpeg ga ingen fil' };
		return { ok: true, fil: utNavn, navn: path.basename(utNavn, path.extname(utNavn)), type: erLyd ? 'lyd' : 'video', bytes: fs.statSync(utFull).size };
	} catch (err) { return { ok: false, error: String(err?.message ?? err) }; }
});

ipcMain.handle('svc:write', async (_e, { path: p, json }) => {
	try {
		fs.mkdirSync(path.dirname(p), { recursive: true });
		fs.writeFileSync(p, json, 'utf8'); return { ok: true, filePath: p };
	}
	catch (err) { return { ok: false, error: String(err?.message ?? err) }; }
});

ipcMain.handle('svc:save-as', async (_e, { defaultName, json }) => {
	try {
		const win = BrowserWindow.getFocusedWindow();
		const { canceled, filePath } = await dialog.showSaveDialog(win, {
			title: 'Lagre liturgi',
			defaultPath: path.join(servicesDir(), defaultName),
			filters: /\.limal$/i.test(defaultName)
				? [
					{ name: 'Mal-fil (.limal)', extensions: ['limal'] },
					{ name: 'Liturgi-fil (.liturgi)', extensions: ['liturgi'] },
					{ name: 'JSON', extensions: ['json'] }
				]
				: [
					{ name: 'Liturgi-filer', extensions: ['liturgi', 'limal'] },
					{ name: 'JSON', extensions: ['json'] }
				]
		});
		if (canceled || !filePath) return { ok: false, canceled: true };
		// aldri dobbelt-etternavn: mangler valgt sti filens etternavn, legges det på
		const ønsketEtternavn = path.extname(defaultName);
		if (ønsketEtternavn && !filePath.toLowerCase().endsWith(ønsketEtternavn.toLowerCase())) {
			filePath = filePath.replace(/\.(liturgi|limal|json)$/i, '') + ønsketEtternavn;
		}
		fs.writeFileSync(filePath, json, 'utf8');
		return { ok: true, filePath };
	} catch (err) {
		return { ok: false, error: String(err?.message ?? err) };
	}
});

ipcMain.handle('svc:delete', async (_e, { path: p }) => {
	// flytt til papirkurven (plattformuavhengig Electron-API)
	try {
		await shell.trashItem(p);
		return { ok: true };
	} catch (err) {
		return { ok: false, error: String(err?.message ?? err) };
	}
});

// Dobbeltklikk på .liturgi/.limal-filer i Finder: macOS sender open-file.
// Kan komme FØR appen/vinduet er klar — legg i kø og lever når siden er lastet.
// NB: hvis appen startes med filen som argument (ny prosess), ligger den i process.argv
// og open-file utløses aldri — fang den opp eksplisitt.
let pendingOpenPath = null;

function queueFileArg(p) {
	if (!p) return false;
	if (!/\.(liturgi|limal|json)$/i.test(p)) return false;
	const json = readLiturgiFile(p);
	if (json != null) { pendingOpenPath = JSON.stringify({ json, filePath: p }); return true; }
	return false;
}
// finn fil-argument blant argv (starter på indeks 2; flagg som --remote-debugging-port tar verdi)
for (let i = 2; i < process.argv.length; i++) {
	const a = process.argv[i];
	if (a.startsWith('--')) { if (a.includes('=') === false && !/debugging|inspect/i.test(a)) { /* flagg med verdi hoppes over av neste i++ når relevant */ } continue; }
	if (queueFileArg(a)) break;
}

app.on('open-file', (_e, filePath) => {
	try {
		const json = readLiturgiFile(filePath);
		if (!json) return;
		// send både innhold og sti — filen åpnes der den ligger, ikke kopieres
		const payload = JSON.stringify({ json, filePath });
		if (mainWin && !mainWin.isDestroyed() && rendererReady) {
			mainWin.webContents.send('liturgi:open-path', payload);
			mainWin.show();
		} else {
			pendingOpenPath = payload;
		}
	} catch (err) {
		console.error('open-file feilet:', err);
	}
});

// ---------- splash (oppstartsvindu) ----------
// Rammeløst vindu med logo + fremdrift; lukkes (fade) når rendereren er klar.
let splash = null;
let mainWin = null;
let splashStartTid = 0;
let splashLuktLukke = false;
function splashFase(prosent, tekst) {
	if (!splash || splash.isDestroyed()) return;
	splash.webContents.executeJavaScript(
		`window.liturgiFase && window.liturgiFase(${JSON.stringify(prosent)}, ${JSON.stringify(tekst)})`
	).catch(() => {});
}
function splashLukk(hurtig = false) {
	if (!splash || splash.isDestroyed() || splashLuktLukke) return;
	splashLuktLukke = true;
	splashFase(100, 'Klar');
	const gaatt = Date.now() - splashStartTid;
	const vent = hurtig ? 0 : Math.max(0, 900 - gaatt); // min. visningstid så animasjonen oppleves
	setTimeout(() => {
		try { splash.webContents.executeJavaScript('window.liturgiLukk && window.liturgiLukk()').catch(() => {}); } catch {}
		// cross-fade: hovedvinduet kommer frem mens splash-toner ut
		try { if (mainWin && !mainWin.isDestroyed()) mainWin.show(); } catch {}
		setTimeout(() => {
			try { if (splash && !splash.isDestroyed()) splash.close(); } catch {}
			splash = null;
		}, 360);
	}, vent);
}
function createSplash() {
	if (splash) return;
	console.log('[splash] opprettes');
	splashStartTid = Date.now();
	splash = new BrowserWindow({
		width: 380,
		height: 300,
		frame: false,
		transparent: true,
		resizable: false,
		movable: true,
		center: true,
		alwaysOnTop: true,
		skipTaskbar: true,
		hasShadow: false,
		show: true,
		webPreferences: { contextIsolation: true, sandbox: false }
	});
	// sikkerhetsnett: skal aldri henge igjen hvis noe feiler under oppstarten
	setTimeout(() => splashLukk(true), 15000);
	splash.loadFile(path.join(__dirname, 'splash.html'));
	splashFase(8, 'Starter opp …');
}
// renderer melder fra når siden er lastet (og lytteren er registrert) — flush evt. kø
let rendererReady = false;
ipcMain.on('liturgi:renderer-ready', (e) => {
	rendererReady = true;
	splashLukk();
	if (pendingOpenPath) {
		e.sender.send('liturgi:open-path', pendingOpenPath);
		pendingOpenPath = null;
	}
});

function readLiturgiFile(p) {
	try { return fs.readFileSync(p, 'utf8'); } catch { return null; }
}

app.on('second-instance', () => {
	const w = mainWin && !mainWin.isDestroyed() ? mainWin : BrowserWindow.getAllWindows().find((x) => x !== splash);
	if (w) { if (w.isMinimized()) w.restore(); w.focus(); }
});

const PORT = 42_317;
// LITURGI_BUILD_DIR lar dev-testing peke på en annen byggmappe (unngår kollisjon
// når flere sesjoner bygger parallelt): LITURGI_BUILD_DIR=/tmp/devbuild electron .
const BUILD = process.env.LITURGI_BUILD_DIR || path.join(__dirname, '..', 'build');

// ---------- statisk server + bibel-proxy ----------
const MIME = {
	'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
	'.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
	'.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
	'.woff': 'font/woff', '.woff2': 'font/woff2', '.map': 'application/json'
};

function serveStatic(req, res) {
	let p = decodeURIComponent(req.url.split('?')[0]);
	if (p === '/' || p === '') p = '/index.html';
	let file = path.join(BUILD, p);
	if (!file.startsWith(BUILD)) { res.statusCode = 403; return res.end(); }
	if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
		// SPA-fallback
		file = path.join(BUILD, 'index.html');
	}
	res.setHeader('content-type', MIME[path.extname(file)] || 'application/octet-stream');
	// aldri cache: ellers kjører dev-utgaven gammel kode etter rebuild
	// (samme origin hver gang — porten er konstant)
	res.setHeader('Cache-Control', 'no-store');
	fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
	if (req.url?.startsWith('/api/bibel/')) {
		try {
			const target = 'https://bibel.no' + req.url.replace('/api/bibel', '/nettbibelen');
			const r = await fetch(target, { headers: { 'user-agent': 'Mozilla/5.0 (liturgi-app)' } });
			res.setHeader('content-type', r.headers.get('content-type') || 'text/html');
			res.end(await r.text());
		} catch {
			res.statusCode = 502;
			res.end('Klarte ikke hente fra bibel.no');
		}
		return;
	}
	serveStatic(req, res);
});

// synkroniser nativeTheme med appens tema (vibrancy følger med)
ipcMain.on('tema:naativ', (_e, t) => {
	nativeTheme.themeSource = t === 'dark' ? 'dark' : 'light';
});

// «Åpne mappe»: vis gudstjenestefilen i Finder
ipcMain.handle('apne:mappe', (_e, p) => {
	if (typeof p === 'string' && p) {
		// res: { ok } s rendereren kan falle tilbake til mindre spesifikke mapper
		if (!fs.existsSync(p)) return { ok: false };
		shell.showItemInFolder(p);
		return { ok: true };
	}
});

// ---------- DEV: malredigeringsverktøy (aldri med i pakkede bygg) ----------
// Rendereren spør om den kjører i en dev-utgave; malredigeringsvisningen vises
// bare når byggflagget __DEV_MODE__ er satt OG appen er upakket.
ipcMain.handle('dev:tilstand', () => ({ devModus: !app.isPackaged }));

// ---------- DEV: malutkast ved feil i «Lagre til prosjektet» ----------
// Ved feil i dev:lagre-datajs skrives malen som utkast til
// ~/.config/Liturgi/malutkast/<tid>-<id>.json — neste dev-økt kan åpne den
// i Malverktøyet og lagre tilbake til prosjektet senere.
const utkastDir = () => path.join(app.getPath('userData'), 'malutkast');
ipcMain.handle('dev:utkast', async () => {
	if (app.isPackaged) return { ok: false, error: 'Kun tilgjengelig i dev-modus' };
	try {
		const dir = utkastDir();
		fs.mkdirSync(dir, { recursive: true });
		const filer = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().reverse();
		const utkast = [];
		for (const f of filer) {
			try {
				const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
				utkast.push({ fil: f, id: j.id ?? '', name: j.name ?? '', tid: (j.__utkastTid ?? f.replace(/\.json$/, '')) });
			} catch { }
		}
		return { ok: true, utkast };
	} catch (err) { return { ok: false, error: err.message }; }
});
// ---------- Diff-modul — sammenlign .limal-filer side om side ----------
// Agent-maler: .limal-filer i ~/skill-agent-*/ (konverterings-tester).
// LES-KUN og brukerstyrt: modulen kan ikke skrive, så den er tilgjengelig
// også i pakket app (behøver ikke dev-modus).
ipcMain.handle('dev:diff-agenter', async () => {
	if (app.isPackaged) return { ok: false, error: 'Kun tilgjengelig i dev-modus' };
	try {
		const hjem = os.homedir();
		const kataloger = fs.readdirSync(hjem, { withFileTypes: true })
			.filter((d) => d.isDirectory() && /^skill-agent-/i.test(d.name))
			.map((d) => path.join(hjem, d.name));
		const maler = [];
		for (const kat of kataloger) {
			let filer = [];
			try { filer = fs.readdirSync(kat); } catch { continue; }
			for (const f of filer) {
				if (!/\.limal$/i.test(f)) continue;
				const p = path.join(kat, f);
				try {
					const d = JSON.parse(fs.readFileSync(p, 'utf8'));
					const data = d?.liturgiFormat ? d.data : d;
					if (!data?.sections) continue;
					maler.push({ fil: p, katalog: path.basename(kat), navn: data.name ?? f.replace(/\.limal$/i, ''), mtime: fs.statSync(p).mtimeMs });
				} catch { }
			}
		}
		maler.sort((a, b) => b.mtime - a.mtime);
		return { ok: true, maler };
	} catch (err) { return { ok: false, error: err.message }; }
});

ipcMain.handle('dev:diff-les', async (_e, fil) => {
	if (app.isPackaged || typeof fil !== 'string' || !fil.toLowerCase().endsWith('.limal')) return { ok: false, error: 'Ugyldig fil' };
	try {
		const d = JSON.parse(fs.readFileSync(fil, 'utf8'));
		const data = d?.liturgiFormat ? d.data : d;
		if (!data?.sections) return { ok: false, error: 'Filen har ingen sections' };
		return { ok: true, mal: data, filePath: fil };
	} catch (err) { return { ok: false, error: err.message }; }
});

ipcMain.handle('dev:les-utkast', async (_e, fil) => {
	if (app.isPackaged || typeof fil !== 'string' || fil.includes('/') || fil.includes('\\')) return { ok: false, error: 'Ugyldig utkast' };
	try {
		const j = JSON.parse(fs.readFileSync(path.join(utkastDir(), fil), 'utf8'));
		return { ok: true, mal: j };
	} catch (err) { return { ok: false, error: err.message }; }
});
ipcMain.handle('dev:slett-utkast', async (_e, fil) => {
	if (app.isPackaged || typeof fil !== 'string' || fil.includes('/') || fil.includes('\\')) return { ok: false, error: 'Ugyldig utkast' };
	try { fs.unlinkSync(path.join(utkastDir(), fil)); return { ok: true }; }
	catch (err) { return { ok: false, error: err.message }; }
});
ipcMain.handle('dev:lagre-utkast', async (_e, { mal, fast }) => {
	if (app.isPackaged) return { ok: false, error: 'Kun tilgjengelig i dev-modus' };
	if (!mal || typeof mal !== 'object' || !mal.id) return { ok: false, error: 'Ugyldig mal-objekt' };
	try {
		const dir = utkastDir();
		fs.mkdirSync(dir, { recursive: true });
		// fast=true (autolagring): én fil per mal som overskrives — ellers
		// tidstemplet kopi (manuelt «Lagre som utkast»)
		const navn = String(mal.id).replace(/[^a-zA-Z0-9_-]/g, '_');
		const fil = fast ? `auto-${navn}.json` : `${new Date().toISOString().replace(/[:.]/g, '-')}-${navn}.json`;
		const kopi = { ...mal, __utkastTid: new Date().toLocaleString('no-NO') };
		fs.writeFileSync(path.join(dir, fil), JSON.stringify(kopi, null, '\t'));
		return { ok: true, fil };
	} catch (err) { return { ok: false, error: err.message }; }
});
// Skriv en redigert originalmal tilbake til src/lib/data.js så den blir med
// i byggprosessen. Handleren nekter å kjøre i en pakket app.
ipcMain.handle('dev:slett-seed', async (_e, { id, filnavn }) => {
	if (app.isPackaged) return { ok: false, error: 'Kun tilgjengelig i dev-modus' };
	if (!id || typeof id !== 'string') return { ok: false, error: 'Ugyldig id' };
	const fil = path.join(app.getAppPath(), 'src', 'lib', 'data.js');
	let src;
	try { src = fs.readFileSync(fil, 'utf8'); }
	catch (err) { return { ok: false, error: 'Fant ikke data.js: ' + err.message }; }
	const linjer = src.split('\n');
	// NB: id-søket MÅ være RegExp-konstruktør — et regex-literal /..."${id}".../
	// interpoleres IKKE (matcher bokstavelig "${id}") → idLinje alltid -1 →
	// hver lagring appendet en duplikat-seed i stedet for å erstatte.
	const idRe = new RegExp('^		"id": "' + String(id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '",?\s*$');
	const idLinje = linjer.findIndex((l) => idRe.test(l));
	// manglende seed er IKKE en feil: maler uten seed i data.js (brukermaler,
	// gjenlevende kopier) skal likevel kunne slettes — da ryddes bare filen
	const harSeed = idLinje >= 0;
	// entry-grensene: samme skanner som dev:lagre-datajs
	if (harSeed) {
		let start = idLinje;
		while (start > 0 && !/^\t\{$/.test(linjer[start])) start--;
		let slutt = idLinje;
		while (slutt < linjer.length && !/^\t},?$/.test(linjer[slutt])) slutt++;
		if (start <= 0 || slutt >= linjer.length) return { ok: false, error: 'Ugyldige entry-grenser i data.js' };
		linjer.splice(start, slutt - start + 1);
		// forrige entry må ikke ende med komma hvis entryen var den siste i arrayet
		for (let pi = start - 1; pi > 0; pi--) {
			const tr = linjer[pi].trim();
			if (!tr) continue;
			if (tr.endsWith('},') && linjer[pi + 1] !== undefined && /^\t?\]/.test((linjer[pi + 1] ?? '').trim())) linjer[pi] = linjer[pi].slice(0, -1);
			break;
		}
		fs.writeFileSync(fil, linjer.join('\n'));
	}
	try {
		await import(url.pathToFileURL(fil).href + '?v=' + Date.now());
	} catch (err) {
		fs.writeFileSync(fil, src);
		return { ok: false, error: 'data.js var ugyldig etter sletting (gjenopprettet): ' + err.message };
	}
	// seed-filen på disk (originaler/brukermaler) slettes også — til papirkurven
	let filSlettet = false;
	try {
		const base = app.getPath('home');
		for (const sub of ['originaler', 'brukermaler']) {
			const mappe = path.join(base, '.config', 'Liturgi', 'maler', sub);
			for (const f of fs.readdirSync(mappe)) {
				const fp = path.join(mappe, f);
				try {
					const d = JSON.parse(fs.readFileSync(fp, 'utf8'));
					if ((d?.data ?? d)?.id === id) {
						await shell.trashItem(fp);
						filSlettet = true;
					}
				} catch {}
			}
		}
	} catch {}
	return { ok: true, filSlettet };
});

ipcMain.handle('dev:lagre-datajs', async (_e, { mal }) => {
	if (app.isPackaged) return { ok: false, error: 'Kun tilgjengelig i dev-modus' };
	if (!mal || typeof mal !== 'object' || !mal.id) return { ok: false, error: 'Ugyldig mal-objekt' };
	const fil = path.join(app.getAppPath(), 'src', 'lib', 'data.js');
	let src;
	try { src = fs.readFileSync(fil, 'utf8'); }
	catch (err) { return { ok: false, error: 'Fant ikke data.js: ' + err.message }; }
	const linjer = src.split('\n');
	// Samme RegExp-konstruktør-krav som i dev:slett-seed (regex-literal
	// /..."${mal.id}".../ interpoleres ikke → alltid «ny seed» → duplikat).
	const idRe = new RegExp('^		"id": "' + String(mal.id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '",?\s*$');
	const idLinje = linjer.findIndex((l) => idRe.test(l));
	// NY SEED: id-en finnes ikke i data.js fra før (wip-mal som skal
	// fremmes til original) \u2014 legg den inn som nytt entry i
	// BUILTIN_TEMPLATES, f\u00f8r arrayets avsluttende \u00ab];\u00bb.
	if (idLinje < 0) {
		// BUILTIN-arrayens ekte slutt: dyttelling fra deklarasjonen — den SISTE
		// ']' i filen tilhører DEAKTIVERTE_MALER, ikke BUILTIN (nye seeds havnet
		// tidligere i feil array og dukket aldri opp som originalmal).
		let dyp = 0, arrSlutt = -1, iArr = linjer.findIndex((l) => l.includes('BUILTIN_TEMPLATES') && l.includes('['));
		if (iArr < 0) return { ok: false, error: 'Fant ikke BUILTIN_TEMPLATES-deklarasjonen i data.js' };
		for (let i = iArr; i < linjer.length; i++) {
			dyp += (linjer[i].match(/\[/g) ?? []).length - (linjer[i].match(/\]/g) ?? []).length;
			if (dyp === 0 && i > iArr) { arrSlutt = i; break; }
		}
		if (arrSlutt < 1) return { ok: false, error: 'Fant ikke BUILTIN_TEMPLATES-arrayens slutt i data.js' };
		// forrige siste entry mangler typisk komma — legg det på før innsettingen
		for (let pi = arrSlutt - 1; pi > 0; pi--) {
			const tr = linjer[pi].trim();
			if (!tr) continue;
			if (tr.endsWith('}') && !tr.endsWith(',')) linjer[pi] += ',';
			break;
		}
		const ny = JSON.stringify(mal, null, '	').split('\n').map((l) => '	' + l);
		ny[ny.length - 1] += ',';
		linjer.splice(arrSlutt, 0, ...ny);
		fs.writeFileSync(fil, linjer.join('\n'));
		try {
			await import(url.pathToFileURL(fil).href + '?v=' + Date.now());
			return { ok: true, nySeed: true };
		} catch (err) {
			fs.writeFileSync(fil, src);
			return { ok: false, error: 'data.js var ugyldig etter skriving (gjenopprettet): ' + err.message };
		}
	}
	// data.js er tab-innrykket: toppniv\u00e5-entries \u00e5pner med en linje som kun er
	// \u00ab\	{\u00bb og lukker med \u00ab\	},\u00bb/\\u00ab\	}\u00bb. (Den gamle /^},?$/-regexen passet aldri \u2014
	// hver dev-lagring feilet med \u00abUgyldige entry-grenser i data.js\u00bb.)
	let start = idLinje;
	while (start > 0 && !/^	\{$/.test(linjer[start])) start--;
	let slutt = idLinje;
	while (slutt < linjer.length && !/^	},?$/.test(linjer[slutt])) slutt++;
	if (start <= 0 || slutt >= linjer.length) return { ok: false, error: 'Ugyldige entry-grenser i data.js' };
	const komma = linjer[slutt].trim().endsWith(',');
	const ny = JSON.stringify(mal, null, '	').split('\n');
	ny[0] = '	' + ny[0]; // entry-objektet innrykkes ett hakk (filens format)
	if (komma) ny[ny.length - 1] += ',';
	linjer.splice(start, slutt - start + 1, ...ny);
	fs.writeFileSync(fil, linjer.join('\n'));
	// valider ved å importere; rull tilbake ved feil
	try {
		await import(url.pathToFileURL(fil).href + '?v=' + Date.now());
		return { ok: true };
	} catch (err) {
		fs.writeFileSync(fil, src);
		// utkast til config-dir så arbeidet kan gjenopptas neste dev-økt
		let utkastFil = null;
		try {
			const dir = utkastDir();
			fs.mkdirSync(dir, { recursive: true });
			const tid = new Date().toISOString().replace(/[:.]/g, '-');
			utkastFil = `${tid}-${String(mal.id).replace(/[^a-zA-Z0-9_-]/g, '_')}.json`;
			fs.writeFileSync(path.join(dir, utkastFil), JSON.stringify({ ...mal, __utkastTid: new Date().toLocaleString('no-NO') }, null, '\t'));
		} catch { }
		return { ok: false, error: 'data.js var ugyldig etter skriving (gjenopprettet): ' + err.message, utkast: utkastFil };
	}
});

// Salmedatabasen (gudstjeneste.no) – login + henting av salmetekster
require('./salmer.cjs');

// ---------- mac-menylinjen ----------
// Alle handlingene fra venstre og høyre sidemeny; dokumenthandlinger deaktivert
// uten åpne dokument (renderer melder tilstand på 'app:meny-tilstand').
// alle eksportverktøylinje-valgene som menylinje-submeny (6)
function eksMenyMal(st, send) {
	const t = st.eks ?? {};
	if (t.skjerm) {
		return [
			{ label: 'Leddtitler', type: 'checkbox', checked: !!t.leddtitler, click: () => send('eks:leddtitler') },
			{ label: 'Blank side mellom ledd', type: 'checkbox', checked: !!t.blank, click: () => send('eks:blank') },
			{ label: 'Tittelslide', type: 'checkbox', checked: !!t.tittelslide, click: () => send('eks:tittelslide') },
			{ label: 'Instruksjoner', type: 'checkbox', checked: !!t.instr, click: () => send('eks:instr') },
			{ label: 'Salmeinfo', type: 'checkbox', checked: !!t.salmeinfo, click: () => send('eks:salmeinfo') },
			{ label: 'Lys bakgrunn', type: 'checkbox', checked: !!t.lys, click: () => send('eks:lys') },
			{ type: 'separator' },
			{ label: 'Justering', submenu: [
				{ label: 'Venstrejustert', type: 'radio', checked: t.justering === 'left', click: () => send('eks:justering:left') },
				{ label: 'Sentrert', type: 'radio', checked: t.justering !== 'left' && t.justering !== 'right', click: () => send('eks:justering:center') },
				{ label: 'Høyrejustert', type: 'radio', checked: t.justering === 'right', click: () => send('eks:justering:right') }
			] }
		];
	}
	return [
		{ label: 'Vis navn', type: 'checkbox', checked: t.tittel !== false, click: () => send('eks:tittel') },
		{ label: 'Hovedtitler', type: 'checkbox', checked: t.avsnitt !== false, click: () => send('eks:avsnitt') },
		{ label: 'Instruksjoner', type: 'checkbox', checked: !!t.instr, click: () => send('eks:instr') },
		{ label: 'Salmeinfo', type: 'checkbox', checked: !!t.salmeinfo, click: () => send('eks:salmeinfo') },
		{ type: 'separator' },
		{ label: 'Format', submenu: [
			{ label: 'A4', type: 'radio', checked: t.format === 'A4', click: () => send('eks:format:A4') },
			{ label: 'A5', type: 'radio', checked: t.format !== 'A4', click: () => send('eks:format:A5') }
		] },
		{ label: 'Kolonner', submenu: [
			{ label: '1 kolonne', type: 'radio', checked: t.kolonner !== 2, click: () => send('eks:kolonner:1') },
			{ label: '2 kolonner', type: 'radio', checked: t.kolonner === 2, click: () => send('eks:kolonner:2') }
		] },
		{ label: 'Marger', submenu: [
			{ label: 'Bred', type: 'radio', checked: t.marger === 'bred', click: () => send('eks:marger:bred') },
			{ label: 'Normal', type: 'radio', checked: t.marger !== 'bred' && t.marger !== 'smal', click: () => send('eks:marger:normal') },
			{ label: 'Smal', type: 'radio', checked: t.marger === 'smal', click: () => send('eks:marger:smal') }
		] },
		{ label: 'Avstand', submenu: [
			{ label: 'Tett', type: 'radio', checked: t.avstand === 'tett', click: () => send('eks:avstand:tett') },
			{ label: 'Normal', type: 'radio', checked: t.avstand !== 'tett' && t.avstand !== 'luft', click: () => send('eks:avstand:normal') },
			{ label: 'Luftig', type: 'radio', checked: t.avstand === 'luft', click: () => send('eks:avstand:luft') }
		] }
	];
}

function byggMeny(win, st = {}) {
	const dok = !!st.dokumentÅpen;
	const erTjeneste = st.kind === 'service';
	const send = (id) => win.webContents.send('meny:handling', id);
	const mal = [
		{
			label: 'Liturgi',
			submenu: [
				{ role: 'about', label: 'Om Liturgi' },
				{ type: 'separator' },
				{ label: 'Innstillinger …', accelerator: 'CmdOrCtrl+,', click: () => send('innstillinger') },
				{ type: 'separator' },
				{ role: 'quit', label: 'Avslutt Liturgi' }
			]
		},
		{
			label: 'Fil',
			submenu: [
				{ label: 'Ny gudstjeneste …', accelerator: 'CmdOrCtrl+N', click: () => send('ny-gudstjeneste') },
			{ label: 'Ny gravferd …', accelerator: 'CmdOrCtrl+Shift+G', click: () => send('ny-gravferd') },
				{ label: 'Åpne fil …', accelerator: 'CmdOrCtrl+O', click: () => send('apne-fil') },
				{ label: 'Åpne sist brukte …', accelerator: 'Shift+CmdOrCtrl+O', click: () => send('apne-sist') },
				{ label: 'Sist brukte: fjern fra lista …', click: () => send('fjern-sist') },
				{ type: 'separator' },
				// Lagre-etiketten følger dokumenttypen: gudstjeneste/brukermal → Lagre,
				// originalmal → Lagre som kopi, dev-original → Lagre til prosjektet
				{ label: st.malKilde === 'original' ? 'Lagre som kopi' : (st.malKilde === 'dev' ? 'Lagre til prosjektet' : 'Lagre'), accelerator: 'CmdOrCtrl+S', enabled: dok, click: () => send(st.malKilde === 'original' ? 'lagre-som-kopi' : 'lagre') },
				{ label: 'Lagre som …', accelerator: 'CmdOrCtrl+Shift+S', enabled: dok, click: () => send('lagre-som') },
				{ label: 'Lagre som mal', enabled: dok, click: () => send('lagre-som-mal') },
				{ type: 'separator' },
				{ label: 'Lukk dokument', accelerator: 'CmdOrCtrl+W', enabled: dok, click: () => send('lukk-dok') }
			]
		},
		{
			label: 'Rediger',
			submenu: [
				{ role: 'undo', label: 'Angre' },
				{ role: 'redo', label: 'Gjør om' },
				{ type: 'separator' },
				{ role: 'cut', label: 'Klipp ut' },
				{ role: 'copy', label: 'Kopier' },
				{ role: 'paste', label: 'Lim inn' },
				{ role: 'selectAll', label: 'Velg alt' }
			]
		},
		{
			label: 'Vis',
			submenu: [
				{ label: 'Sidemeny', accelerator: 'CmdOrCtrl+\\', click: () => send('veksle-sidebar') },
				{ label: 'Dokumentpanel (⌥⌘@)', click: () => send('veksle-toc') },
				{ type: 'separator' },
				// Chrome DevTools: egne acceleratorer (⌥⌘I / F12) — standardmenyen
				// med role: 'toggleDevTools' ble borte da menyen ble bygget selv
				{ label: 'Utviklerverktøy', accelerator: 'Alt+CmdOrCtrl+I', click: () => { const w = BrowserWindow.getFocusedWindow(); if (w) w.webContents.toggleDevTools(); } },
				{ label: 'Utviklerverktøy (F12)', accelerator: 'F12', visible: process.platform !== 'darwin', click: () => { const w = BrowserWindow.getFocusedWindow(); if (w) w.webContents.toggleDevTools(); } },
				{ type: 'separator' },
				{ label: 'Prekenforberedelse', enabled: !!st.forbModul, click: () => send('forb-modul') },
				{ type: 'separator' },
				{ label: 'Vis navn (eksport)', enabled: st.visning === 'eksport' && st.kind === 'service', click: () => send('eks-tittel') },
				{ label: 'Hovedtitler (eksport)', enabled: st.visning === 'eksport' && st.kind === 'service', click: () => send('eks-avsnitt') },
				{ label: 'Eksportvalg', enabled: st.visning === 'eksport' && st.kind === 'service', submenu: eksMenyMal(st, send) },
				{ label: 'Åpne prekenforberedelse-mappe', enabled: !!st.forbModul, click: () => send('forb-apne-mappe') },
				{ type: 'separator' },
				{ label: 'Hjem', accelerator: 'CmdOrCtrl+1', click: () => send('hjem') },
				{ label: 'Maler', accelerator: 'CmdOrCtrl+2', click: () => send('maler') },
				{ label: 'Bibliotek', accelerator: 'CmdOrCtrl+3', click: () => send('bibliotek') },
				{ label: 'Kirkeåret', accelerator: 'CmdOrCtrl+4', click: () => send('kirkeaar') },
				{ type: 'separator' },
				{ label: st.tema === 'dark' ? 'Bytt til lyst utseende' : 'Bytt til mørkt utseende', click: () => send('tema') }
			]
		},
		{
			label: 'Gudstjeneste',
			submenu: [
				{ label: 'Salmeoversikt …', enabled: dok && erTjeneste, click: () => send('salmeoversikt') },
				{ label: 'Eksport …', accelerator: 'CmdOrCtrl+E', enabled: dok && erTjeneste, click: () => send('eksport') },
				{ label: 'Vis leddinnhold', type: 'checkbox', checked: !!st.visInnhold, enabled: dok && erTjeneste && st.visning === 'eksport', click: () => send('vis-leddinnhold') },
				{ label: 'Koblet visning (liste + forhåndsvisning)', type: 'checkbox', checked: st.koblet !== false, enabled: dok && erTjeneste && st.visning === 'eksport', click: () => send('koblet-visning') },
				{ label: 'Notater i eget vindu', accelerator: 'Shift+CmdOrCtrl+N', enabled: dok && erTjeneste, click: () => send('notat-vindu') },
				{ label: 'Åpne mappe', accelerator: 'CmdOrCtrl+M', enabled: dok && erTjeneste && st.harFil, click: () => send('apne-mappe') }
			]
		},
		{
			label: 'Hjelp',
			submenu: [
				{ label: 'Brukerhåndbok', click: () => send('handbok') }
			]
		}
	];
	Menu.setApplicationMenu(Menu.buildFromTemplate(mal));
}
// Menylinjen bygges på nytt ved hver tilstandsmelding — på macOS er
// Menu.setApplicationMenu dyr, og hyppige ombygginger gjør accelerator-
// dispatch (Cmd+N/Cmd+M …) treg. Dedupe (uendret tilstand = ingen rebuild)
// + debounce (burster slåes sammen til én rebuild etter 250 ms).
const sistMenySerialisering = new WeakMap(); // WebContents → sist sendte JSON
const menyDebounce = new WeakMap();          // WebContents → timer
ipcMain.on('app:meny-tilstand', (e, st) => {
	const win = BrowserWindow.fromWebContents(e.sender);
	if (!win) return;
	const json = JSON.stringify(st ?? {});
	if (sistMenySerialisering.get(e.sender) === json) return; // uendret — ingen rebuild
	sistMenySerialisering.set(e.sender, json);
	clearTimeout(menyDebounce.get(e.sender));
	menyDebounce.set(e.sender, setTimeout(() => {
		menyDebounce.delete(e.sender);
		if (!win.isDestroyed()) byggMeny(win, st);
	}, 250));
});

// ---------- notatvindu ----------
// Notater i et lite eget vindu (alwaysOnTop). Hovedvinduet har sannheten
// (app.current.notater); notatvinduet er en skrivbar visning der tastetrykk
// sendes tilbake over IPC og innhold sendes ut ved endringer i hovedvinduet.
let notatWin = null;
let mainPort = 0;
let notatTittel = '';
let notatTekst = '';
function createNotatWin() {
	if (notatWin) { notatWin.show(); notatWin.focus(); return true; }
	notatWin = new BrowserWindow({
		width: 380,
		height: 460,
		minWidth: 300,
		minHeight: 240,
		title: 'Notater — Liturgi',
		alwaysOnTop: true,
		webPreferences: {
			contextIsolation: true,
			sandbox: false,
			// UTEN denne er window.liturgi udefinert i notatvinduet og alt av
			// IPC (innhold, klar-handshake, tastetrykk) dør stille
			preload: path.join(__dirname, 'preload.cjs')
		},
		backgroundColor: '#211d1a',
		show: false
	});
	// diagnostikk: notatvinduets konsoll → stdout (samme mønster som hovedvinduet)
	notatWin.webContents.on('console-message', (_e, level, message, line, sourceId) => {
		console.log('[notat]', level, message.slice(0, 300), sourceId.split('/').pop() + ':' + line);
	});
	notatWin.setMenuBarVisibility(false);
	notatWin.loadURL(`http://localhost:${mainPort}/?notat=1`);
	notatWin.once('ready-to-show', () => {
		notatWin.show();
		notatWin.webContents.send('notat:innhold', { navn: notatTittel, tekst: notatTekst });
	});
	notatWin.on('closed', () => { notatWin = null; });
	return true;
}
ipcMain.handle('notat:aapne', (e, p) => {
	if (e.sender !== mainWin?.webContents) return false;
	notatTittel = typeof p?.navn === 'string' ? p.navn : '';
	notatTekst = typeof p?.tekst === 'string' ? p.tekst : '';
	if (notatWin) {
		// vinduet finnes fra før — vis og synk innholdet til GJELDENDE gudstjeneste
		notatWin.setTitle('Notater — ' + (notatTittel || 'Liturgi'));
		notatWin.webContents.send('notat:innhold', { navn: notatTittel, tekst: notatTekst });
		notatWin.show();
		notatWin.focus();
		return true;
	}
	return createNotatWin();
});
// notatvindu → hovedvindu (brukeren skriver i notatvinduet)
ipcMain.on('notat:tekst', (e, t) => {
	if (mainWin && e.sender === notatWin?.webContents) mainWin.webContents.send('notat:oppdater', t ?? '');
});
// hovedvindu → notatvindu (innhold/valgt gudstjeneste endret seg)
ipcMain.on('notat:til-notat', (e, p) => {
	if (e.sender !== mainWin?.webContents) return;
	notatTittel = typeof p?.navn === 'string' ? p.navn : notatTittel;
	notatTekst = typeof p?.tekst === 'string' ? p.tekst : notatTekst;
	if (notatWin) {
		notatWin.setTitle('Notater — ' + (notatTittel || 'Liturgi'));
		notatWin.webContents.send('notat:innhold', { navn: notatTittel, tekst: notatTekst });
	}
});
// notatvinduet melder at det er klart — ready-to-show fyrer før Svelte-komponenten
// har registrert sin lytter, så innholdet leveres på nytt her
ipcMain.on('notat:klar', (e) => {
	if (e.sender === notatWin?.webContents) {
		notatWin.webContents.send('notat:innhold', { navn: notatTittel, tekst: notatTekst });
	}
});

// ---------- vindu ----------
function createWindow(port) {
	const win = new BrowserWindow({
		width: 1280,
		height: 900,
		// KRAV 21.12: 620 ga aldri full mobil-tilgang (mobil breakpointen er
		// 640, men mac stopper ofte resize-tidligere) — 560 gir rom for hele
		// mobilmodusen (FAB, samleknapper, fullscreen-editor) som er
		// CDP-verifisert på 560/390 (responsiv-plan fase B + mobil-plan M1/M4).
		// 22.12: 560 var fortsatt for bredt når mange vinduer deler skjermen —
		// 420 gir en brukbar mobilopplevelse (pill-nav, bunndok,
		// fullscreen-editor) også på ganske smale vinduer.
		minWidth: 420,
		minHeight: 480,
		show: false, // vises av splashLukk (cross-fade) når rendereren er klar
		title: 'Liturgi',
		...(process.platform === 'darwin' ? {
			titleBarStyle: 'hiddenInset',
			trafficLightPosition: { x: 14, y: 16 },
			vibrancy: 'sidebar',
		} : {}),
		backgroundColor: '#00000000',
		webPreferences: {
			contextIsolation: true,
			sandbox: false,
			preload: path.join(__dirname, 'preload.cjs')
		}
	});
	// diagnostikk: alle renderer-konsollmeldinger → stdout
	win.webContents.on('console-message', (_e, level, message, line, sourceId) => {
		console.log('[renderer]', level, message.slice(0, 300), sourceId.split('/').pop() + ':' + line);
		// Permanent feillogg (post-mortem ved frys): nivå 3 = error
		if (level >= 3) {
			try {
				const fs = require('node:fs');
				const path = require('node:path');
				const fil = path.join(app.getPath('userData'), 'feil.log');
				fs.appendFileSync(fil, new Date().toISOString() + ' [' + level + '] ' + message.slice(0, 2000) + ' @' + sourceId.split('/').pop() + ':' + line + '\n');
			} catch {}
		}
	});
	win.webContents.on('did-finish-load', () => {
		splashFase(72, 'Laster visningen …');
		win.webContents.executeJavaScript(`window.addEventListener('error', (e) => console.error('WINDOW-ERROR:', e.message, e.filename, e.lineno, e.colno, e.error && e.error.stack ? e.error.stack.slice(0, 3000) : '', 'LAST-EFFECT:', window.__lastEffect ?? 'ukjent', 'VISNING:', window.__app?.visning ?? '?')); window.addEventListener('unhandledrejection', (e) => console.error('WINDOW-REJ:', String(e.reason && e.reason.stack || e.reason).slice(0, 3000), 'LAST-EFFECT:', window.__lastEffect ?? 'ukjent'));`).catch(() => {});
	});
	win.webContents.on('render-process-gone', (_e, d) => {
		console.log('[RENDER-PROSESS BORT]', JSON.stringify(d).slice(0, 300));
	});

	byggMeny(win);
	mainWin = win;
	mainPort = port; // notatvinduet laster samme dev-server/port
	win.loadURL(`http://localhost:${port}/`);
	// merknad: filer som åpnes ved oppstart leveres når rendereren melder 'liturgi:renderer-ready'
	// (did-finish-load fyrer før SPA-modulene har registrert lytteren)
	// åpne eksterne lenker (f.eks. bibel.no) i standardnettleseren
	win.webContents.setWindowOpenHandler(({ url }) => {
		if (!url.startsWith(`http://localhost:${port}`)) {
			shell.openExternal(url);
			return { action: 'deny' };
		}
		return { action: 'allow' };
	});
	// avsluttingsbekreftelse ved ulagrede endringer
	let quitting = false;
	app.on('before-quit', () => { quitting = true; if (process.env.LITURGI_DEBUG) console.log('[lukk] before-quit'); });
	win.on('close', async (e) => {
		if (win.__forceClose || !win.__dirty) return;
		e.preventDefault();
		if (process.env.LITURGI_DEBUG) console.log('[lukk] close forhindret, dialog vises');
		let response;
		if (process.env.LITURGI_TEST_CLOSE === 'lukk-uten') response = 1;
		else if (process.env.LITURGI_TEST_CLOSE === 'lagre') response = 0;
		else ({ response } = await dialog.showMessageBox(win, {
			type: 'warning',
			message: 'Du har ulagrede endringer',
			detail: 'Vil du lagre gudstjenesten/malen før appen avsluttes?',
			buttons: ['Lagre', 'Lukk uten å lagre', 'Avbryt'],
			defaultId: 0,
			cancelId: 2
		}));
		if (process.env.LITURGI_DEBUG) console.log('[lukk] svar:', response);
		if (response === 0) {
			// renderer lagrer og kaller app:force-close når den er ferdig
			win.webContents.send('app:save-then-close');
		} else if (response === 1) {
			win.__forceClose = true;
			// app.quit() virker ikke etter at quit er kansellert med preventDefault — avslutt hardt
			app.exit(0);
		}
	});
	win.on('closed', () => {
		// notatvinduet hører til hovedvinduets dokument — uten det er det ubrukelig
		if (notatWin) try { notatWin.close(); } catch { }
		notatWin = null;
	});
	return win;
}

app.whenReady().then(() => {
	// splash vises med en gang; faser melder framgang mot 'Klar'
	createSplash();
	// prøv ønsket port, fall tilbake til senere porter hvis opptatt (f.eks. hvis appen allerede kjører)
	let port = PORT;
	server.on('error', () => {
		port += 1;
		server.listen(port, '127.0.0.1');
	});
	server.on('listening', () => {
		splashFase(38, 'Forbereder …');
		createWindow(port);
	});
	server.listen(port, '127.0.0.1');
	app.on('activate', () => {
		if (BrowserWindow.getAllWindows().length === 0) createWindow(port);
	});
});

app.on('window-all-closed', () => {
	// enkeltvindus-app: avslutt hele appen når vinduet lukkes (også på macOS)
	app.quit();
});
