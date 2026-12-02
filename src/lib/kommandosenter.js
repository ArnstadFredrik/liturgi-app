/** Ren logikk for kommandosenteret (⌘K) — søking, etiketter og nivå-stack.
 *  Holdes utenfor Kommandopalett.svelte så det kan enhetstestes i node. */

/** Filtré en kommandoliste på delstreng (navn + kategori); tom søkestreng
 *  returnerer lista uendret. Ufølsom for store/små bokstaver. */
export function sok(liste, q) {
	const qn = String(q ?? '').trim().toLowerCase();
	if (!qn) return liste;
	return liste.filter((k) => (String(k.navn ?? '') + ' ' + String(k.kategori ?? '')).toLowerCase().includes(qn));
}

/** Etikett for en sist-brukte-oppføring (db-rad med path/name/date/kirkeaar). */
export function sistEtikett(f) {
	if (!f) return '';
	return String(f.name ?? '') || String(f.path ?? '').split('/').pop() || '';
}

/** Sekundæretikett (kategori-kolumnen) for en sist-brukte-oppføring. */
export function sistKategori(f) {
	if (!f) return '';
	const deler = [f.kirkeaar, f.date].filter(Boolean);
	return deler.join(' ');
}

/** Nivå-stack: push = ytligere nivå (navn + items), pop = tilbake. */
export function gaTilNeste(stak, item, items) {
	return [...stak, { navn: item.navn, items }];
}

export function gaTilbake(stak) {
	return stak.slice(0, -1);
}
