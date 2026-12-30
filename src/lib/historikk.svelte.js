/** Historikk for gudstjenester (26.12): hvert innholdssnapshot for en
 *  gudstjeneste lagres i localStorage, slik at siste endring kan angra
 *  (⌘Z/Ctrl+Z når ingen redigering/modal er åpen). Gudstjenester er rene
 *  tekstobjekter — snapshots er JSON-kopier. Node-testbar: localStorage
 *  kan shimmes av testene. */
const NOEKKEL = 'liturgi-historikk-v1';
const DB_NOEKKEL = 'historikk';
const MAKS = 40; // snapshots totalt (eldeste kastes først)

let cache = null;

function les() {
	if (cache) return cache;
	try {
		const v = JSON.parse(globalThis.localStorage?.getItem(NOEKKEL) ?? '[]');
		cache = Array.isArray(v) ? v : [];
	} catch { cache = []; }
	return cache;
}

function skriv(h) {
	cache = h;
	try { globalThis.localStorage?.setItem(NOEKKEL, JSON.stringify(h)); } catch { /* kvote — best effort */ }
	// 26.12: Mac-appen — SQLite (liturgi.db) er kilden via dbSet (generisk
	// KV-tabell, samme mønster som malFavoritter/maalformer). Brann-og-glem;
	// localStorage beholdes som kvote-trygg reservekopi og for web-versjonen.
	globalThis.window?.liturgi?.dbSet?.(DB_NOEKKEL, JSON.stringify(h));
}

// oppstart: i Mac-appen erstatter db-versjonen (union-flettet, sortert på
// tid) localStorage-utgaven når den kommer — db er nyere og mer holdbar
if (typeof window !== 'undefined') {
	window.liturgi?.dbGet?.(DB_NOEKKEL)?.then?.((f) => {
		try {
			const h = JSON.parse(f?.value ?? '[]');
			if (Array.isArray(h) && h.length) skriv(flettHistorikk(les(), h));
		} catch { /* korrupt db-rad — beholder localStorage-utgaven */ }
	});
}

/** Push et snapshot for tjenesten (post-endring-tilstand). Identisk med
 *  siste snapshot for samme id → ignorer (dedupe: angre-tilbakemelding
 *  og markDirty-etter-angre skal ikke stable dubletter). */
export function pushHistorikk(id, obj) {
	if (id == null || !obj) return false;
	let kopi;
	try { kopi = JSON.parse(JSON.stringify(obj, (k, v) => (k === '__dirty' ? undefined : v))); }
	catch { return false; }
	const h = les();
	const siste = [...h].reverse().find((x) => x.id === id);
	if (siste && JSON.stringify(siste.data) === JSON.stringify(kopi)) return false;
	h.push({ id, tid: Date.now(), data: kopi });
	while (h.length > MAKS) h.shift();
	skriv(h);
	return true;
}

/** Siste snapshot for tjenesten (uten å fjerne det) — null hvis ingen. */
export function peekHistorikk(id) {
	const h = les();
	for (let i = h.length - 1; i >= 0; i--) if (h[i].id === id) return h[i].data;
	return null;
}

/** Fjern og returner siste snapshot for tjenesten. */
export function popHistorikk(id) {
	const h = les();
	for (let i = h.length - 1; i >= 0; i--) {
		if (h[i].id === id) {
			const [ut] = h.splice(i, 1);
			skriv(h);
			return ut.data;
		}
	}
	return null;
}

/** Angre-rekkefølgen (26.12): pop fjerner NYESTE snapshot; den NEST-siste
 *  (ny topp etter pop) er tilstanden før siste endring. peek FØR pop ga
 *  samme snapshot to ganger — angre gjorde da ingenting (sim-funnet). */
export function forberedAngre(popFn, peekFn, nokkel) {
	const nyeste = popFn(nokkel);
	const forrige = peekFn(nokkel);
	return { nyeste, forrige };
}

/** Ren plan for angre (node-testbar): gitt de to snapshotene og tjenestene —
 *  hva skal gjenopprettes, og hvordan? Fil-tjenester (Mac) lever bare i
 *  åpneTjenester, ikke services → in-place-erstattning. */
export function angrePlan(nyeste, forrige, services, current) {
	if (!forrige) return { tom: true, tilbake: nyeste ?? null };
	const idx = services.indexOf(current);
	if (idx < 0) return { tom: false, inPlace: true, tilstand: forrige };
	return { tom: false, inPlace: false, idx, tilstand: forrige };
}

/** Union-flett to historikk-stakker (26.12: db + localStorage ved oppstart):
 *  dedupe på id+tid+data, sortert på tid, trimmet til maks. */
export function flettHistorikk(a, b, maks = MAKS) {
	const nøkkel = (x) => x.id + '|' + x.tid + '|' + JSON.stringify(x.data);
	const unik = new Map();
	for (const x of [...(a ?? []), ...(b ?? [])]) unik.set(nøkkel(x), x);
	return [...unik.values()].sort((x, y) => (x.tid ?? 0) - (y.tid ?? 0)).slice(-maks);
}

/** Rydd historikken når tjenesten slettes. */
export function tømHistorikk(id) {
	const h = les();
	const rest = h.filter((x) => x.id !== id);
	if (rest.length !== h.length) skriv(rest);
	return true;
}
