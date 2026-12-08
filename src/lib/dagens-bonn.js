/** Dagens bønn (kollekt): dynamisk innhold fra kirkeåret.
 *
 *  Ren logikk (ingen runes) — brukes av applyKirkeaar (oppretting/dato-endring)
 *  og «Hent dagens bønn på nytt» i kommandosenteret.
 *
 *  Dynamisk innhold-prinsipp (brukerkrav des 2026):
 *  - Innholdet opprettes som et ALTERNATIV med stabil id (`dyn: 'dagens-bønn'`)
 *    og settes aktivt (selAlt) — også når leddet alt har egne alternativer.
 *  - Gjenhenting (dato-/kirkeårsdag-skifte eller kommandosenteret) BYTTER UT
 *    innholdet i alternativet med samme dyn-id — det opprettes aldri nye
 *    alternativer for hver gang, og resten av leddet røres ikke.
 */

/** Stabil id for dagens-bønn-alternativet (fremtidsrettet: nye dynamiske
 *  innholdstyper får sine egne dyn-id-er). */
export const DAGENS_BONN_DYN = 'dagens-bønn';

/** Etikett fra før dyn-id-ene (brukes som bakoverkompatibelt Fall back). */
export const DAGENS_BONN_LABEL = 'Dagens bønn (kirkeåret)';

/** Gi bønnen fra kirkeåret rollemerker: L | foran, M | på avsluttende Amen. */
export function formaterBønn(prayer) {
	const lines = (prayer || '').split('\n').map((s) => s.trim()).filter(Boolean);
	if (!lines.length) return '';
	lines[0] = '{{r}}L |{{/r}} ' + lines[0];
	const last = lines.length - 1;
	if (last > 0 && /^amen\.?$/i.test(lines[last])) lines[last] = '{{r}}M |{{/r}} ' + lines[last];
	return lines.join('\n');
}

/** Full bønn-tekst: innledning + kirkeårets bønn med rollemerker. */
export function bønnTekstFor(k) {
	return '{{r}}L |{{/r}} La oss alle be.\n' + formaterBønn(k?.prayer);
}

/** Leddet som knyttes til dagens bønn i malen: [{ leddId }] (samme mønster
 *  som bibeltekster-koblingene). Flerfold? Én kobling er normen, men listen
 *  lar flere ledd hente samme bønn i fremtiden. */
export function bønnKoblinger(svc) {
	const kb = svc?.dagensBønn;
	if (!kb) return [];
	return Array.isArray(kb) ? kb : [kb];
}

/** Finn eksisterende dagens-bønn-alternativ (dyn-id vinner; etikett som
 *  bakoverkompatibel fallback for gudstjenester lagret før dyn-id-ene). */
export function finnDynAlt(alts) {
	return (alts ?? []).find((a) => a.dyn === DAGENS_BONN_DYN)
		?? (alts ?? []).find((a) => a.label === DAGENS_BONN_LABEL);
}

/** Oppdater/opprett dagens bønn i leddet. Returnerer 1 hvis noe ble satt. */
export function oppdaterBønnLedd(it, k) {
	if (!k?.prayer) return 0;
	const bønn = bønnTekstFor(k);
	// plassholder i teksten (gammel malform) — erstattes på stedet
	if (it.text?.includes('[Dagens bønn]')) {
		const innhold = formaterBønn(k.prayer);
		it.text = it.text.replace('[Dagens bønn]', innhold);
		// unngå dobbel avsluttende Amen fra malen (tåler både ren og {{r}}-pakket form)
		if (/amen\.?$/i.test(innhold)) it.text = it.text.replace(/\n*(?:\{\{r\}\}M \|\{\{\/r\}\} ?|M \| ?)Amen\.?\s*$/, '');
		return 1;
	}
	// leddet HAR alternativer: dyn-alternativet byttes ut / opprettes forrest
	// og settes aktivt — lokale alternativer beholdes urørt
	if ((it.alts ?? []).length) {
		const eksisterende = finnDynAlt(it.alts);
		if (eksisterende) {
			eksisterende.text = bønn;
			eksisterende.dyn = DAGENS_BONN_DYN;
			eksisterende.label = eksisterende.label || DAGENS_BONN_LABEL;
		} else {
			it.alts.unshift({ label: DAGENS_BONN_LABEL, text: bønn, dyn: DAGENS_BONN_DYN });
		}
		it.selAlt = it.alts.findIndex((a) => a.dyn === DAGENS_BONN_DYN);
		return 1;
	}
	// lokal bønn i tekstfeltet: bevares som alternativ ved siden av
	if (it.text) {
		it.alts = [
			{ label: DAGENS_BONN_LABEL, text: bønn, dyn: DAGENS_BONN_DYN },
			{ label: 'Lokal bønn', text: it.text }
		];
		it.selAlt = 0;
		it.text = '';
		return 1;
	}
	// tomt ledd: bønnen i tekstfeltet (ingen alternativer å forvalte)
	it.text = bønn;
	return 1;
}

/** Er dette leddet mål for dagens bønn? Kobling (malen) vinner over
 *  leddtittel-heuristikken; ingresser røres aldri. */
export function erBønnLedd(svc, it) {
	const h = (it.heading || '').toLowerCase();
	if (h.includes('ingress')) return false;
	if (bønnKoblinger(svc).some((b) => b.leddId === it.id)) return true;
	return h.includes('dagens bønn');
}

/** Fyll/oppdater dagens bønn i alle mål-ledd. Returnerer antall oppdaterte ledd. */
export function oppdaterDagensBønn(svc, k) {
	if (!svc?.sections || !k?.prayer) return 0;
	let n = 0;
	for (const sec of svc.sections) {
		for (const it of (sec.items ?? [])) {
			if (erBønnLedd(svc, it) && oppdaterBønnLedd(it, k)) n++;
		}
	}
	return n;
}
