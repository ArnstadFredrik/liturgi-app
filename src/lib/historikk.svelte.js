/** Historikk for gudstjenester (26.12): hvert innholdssnapshot for en
 *  gudstjeneste lagres i localStorage, slik at siste endring kan angra
 *  (⌘Z/Ctrl+Z når ingen redigering/modal er åpen). Gudstjenester er rene
 *  tekstobjekter — snapshots er JSON-kopier. Node-testbar: localStorage
 *  kan shimmes av testene. */
const NOEKKEL = 'liturgi-historikk-v1';
const MAKS = 40; // snapshots totalt (eldeste kastes først)

function les() {
	try {
		const v = JSON.parse(globalThis.localStorage?.getItem(NOEKKEL) ?? '[]');
		return Array.isArray(v) ? v : [];
	} catch { return []; }
}

function skriv(h) {
	try { globalThis.localStorage?.setItem(NOEKKEL, JSON.stringify(h)); } catch { /* kvote — historikken er best effort */ }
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

/** Rydd historikken når tjenesten slettes. */
export function tømHistorikk(id) {
	const h = les();
	const rest = h.filter((x) => x.id !== id);
	if (rest.length !== h.length) skriv(rest);
	return true;
}
