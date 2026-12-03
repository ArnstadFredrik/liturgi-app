/** Ren logikk for kommandosenteret (⌘K) — fuzzy-søk, etiketter og nivå-stack.
 *  Holdes utenfor Kommandopalett.svelte så det kan enhetstestes i node. */

const ORD_SKILLE = /[\s\-–—_/·:,.!?()[\]]/;

/** Fuzzy-poeng for én målstreng. Returnerer { score, pos } eller null.
 *  Direkte delstreng slår delsekvens; treff i ordstart og sammenhengende
 *  tegn belønnes, spredte treff over lang tekst straffes. */
export function fuzzyScore(saml, q) {
	const s = String(saml ?? '');
	const qs = String(q ?? '').trim().toLowerCase();
	if (!qs) return null;
	const S = s.toLowerCase();
	// 1) direkte delstreng: sterk score; tidligere treff = bedre
	const idx0 = S.indexOf(qs);
	if (idx0 !== -1) {
		const pos = [];
		for (let i = 0; i < qs.length; i++) pos.push(idx0 + i);
		const ordstart = idx0 === 0 || ORD_SKILLE.test(s[idx0 - 1] ?? '');
		return { score: 1000 - idx0 * 2 + (ordstart ? 60 : 0), pos };
	}
	// 2) delsekvens (fuzzy): alle tegn i rekkefølge — f.eks. «nygd» → «Ny gudstjeneste»
	const qm = qs.replace(/ /g, '');
	let score = 0;
	const pos = [];
	for (const cq of qm) {
		const fra = pos.length ? pos[pos.length - 1] + 1 : 0;
		const idx = S.indexOf(cq, fra);
		if (idx === -1) return null;
		let bonus = 1; // basistreff
		if (pos.length && idx === pos[pos.length - 1] + 1) bonus += 8; // sammenhengende
		if (idx === 0 || ORD_SKILLE.test(s[idx - 1] ?? '')) bonus += 6; // ordstart
		score += bonus;
		pos.push(idx);
	}
	// straff for spredning: ekstra hull mellom første og siste tegn
	const spredt = (pos[pos.length - 1] - pos[0] + 1) - qm.length;
	score -= Math.max(0, spredt) * 2;
	return { score, pos };
}

/** Filtré + rangér en kommandoliste: delstrenger og fuzzy-delsekvenser
 *  (ufølsomt for store/små bokstaver). Tom søkestreng returnerer lista
 *  uendret. Strengere treff sorteres foran; lik score beholder rekkefølgen. */
export function sok(liste, q) {
	return sokMedPos(liste, q).map((x) => x.item);
}

/** Som sok, men med treffposisjoner (til utheving av tegn i navnet):
 *  [{ item, pos }] der pos er indekser inn i navn-strengen (null = ingenting å utheve). */
export function sokMedPos(liste, q) {
	const qn = String(q ?? '').trim();
	if (!qn) return liste.map((item) => ({ item, pos: null }));
	const nede = qn.toLowerCase();
	const treff = [];
	liste.forEach((item, i) => {
		const navn = String(item.navn ?? '');
		const kat = String(item.kategori ?? '');
		// navnet veier tyngre: scoren mot navnet ganges opp, kategori bare bonus
		const mn = fuzzyScore(navn, nede);
		const mk = fuzzyScore(kat, nede);
		if (!mn && !mk) return;
		let score = 0;
		let pos = null;
		if (mn) { score = mn.score * 2 + 40; pos = mn.pos; }
		if (mk) score += mk.score;
		treff.push({ item, pos, score, i });
	});
	treff.sort((a, b) => b.score - a.score || a.i - b.i);
	return treff.map(({ item, pos }) => ({ item, pos }));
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
