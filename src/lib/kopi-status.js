/** «Opprett fra gudstjeneste» — utdatert-status for dynamisk innhold.
 *
 *  Ren logikk (ingen runes) — brukes av indikatoren i høyre sidemeny
 *  (DokInsp) og enhetstestbar uten komponent.
 *
 *  Prinsipp (brukerkrav des 2026):
 *  - En kopi bærer `kopiertFra = { dato, kirkeaar, bibelHentet, bonnHentet }`
 *    — hva innholdet stammer fra, og hva som er hentet på nytt etter kopien.
 *  - SAMME dato OG kirkeårsdag som originalen ⇒ ingenting er utdatert.
 *  - Ulikt dato og/eller kirkeårsdag ⇒ bibeltekst-ledd og/ eller dagens-
 *    bønn-ledd er POTENSIELT utdatert (aldri oppdatert automatisk).
 *  - «Hent bibeltekster på nytt» / «Hent dagens bønn på nytt» setter
 *    hhv. bibelHentet/bonnHentet; når begge er hentet (eller ingen finnes)
 *    fjernes kopiertFra og indikatoren forsvinner.
 */

/** Lesningsledd-heuristikken — SAMME som hentBibelteksterPåNytt i store. */
export function erLesningsLedd(it) {
	const h = (it?.heading || '').toLowerCase();
	return it?.type === 'lesning' ||
		(!h.includes('ingress') && (h.includes('første lesning') || h.includes('andre lesning') || h.includes('evangelium')));
}

/** Dagens-bønn-ledd — SAMME som erBønnLedd i dagens-bonn.js (uten koblinger). */
export function erBonnLeddNavn(it) {
	const h = (it?.heading || '').toLowerCase();
	return !h.includes('ingress') && h.includes('dagens bønn');
}

/** Har gudstjenesten dynamiske ledd i det hele tatt? */
export function harDynamiskeLedd(svc) {
	if (!svc?.sections) return { bibel: false, bonn: false };
	let bibel = false, bonn = false;
	for (const sec of svc.sections) {
		for (const it of (sec.items ?? [])) {
			if (!bibel && ((svc.bibeltekster ?? []).some((b) => b.leddId === it.id) || erLesningsLedd(it))) bibel = true;
			if (!bonn && ((svc.dagensBønn ?? []).some((b) => b.leddId === it.id) || erBonnLeddNavn(it))) bonn = true;
		}
	}
	return { bibel, bonn };
}

/** Utdatert-status for en kopi. Returnerer null når ingenting skal vises,
 *  ellers { dato, kirkeaar, bibelLedd, bonnLedd } (leddnavn per gruppe). */
export function kopiStatus(svc) {
	const kf = svc?.kopiertFra;
	if (!kf) return null;
	const avvikDato = (svc.date ?? '') !== (kf.dato ?? '');
	const avvikK = (svc.kirkeaar?.name ?? null) !== (kf.kirkeaar ?? null);
	if (!avvikDato && !avvikK) return null;
	const bibelLedd = [], bonnLedd = [];
	if (svc?.sections) {
		for (const sec of svc.sections) {
			for (const it of (sec.items ?? [])) {
				if (!kf.bibelHentet && ((svc.bibeltekster ?? []).some((b) => b.leddId === it.id) || erLesningsLedd(it))) {
					bibelLedd.push(it.heading || it.type || 'Ledd');
				}
				if (!kf.bonnHentet && ((svc.dagensBønn ?? []).some((b) => b.leddId === it.id) || erBonnLeddNavn(it))) {
					bonnLedd.push(it.heading || it.type || 'Ledd');
				}
			}
		}
	}
	if (!bibelLedd.length && !bonnLedd.length) return null;
	return { dato: kf.dato, kirkeaar: kf.kirkeaar, bibelLedd, bonnLedd };
}

/** Marker at et hent-på-nytt-kall er kjørt; fjerner kopiertFra når alt er ferskt. */
export function markerHentet(svc, type) {
	const kf = svc?.kopiertFra;
	if (!kf) return;
	if (type === 'bibel') kf.bibelHentet = true;
	else if (type === 'bonn') kf.bonnHentet = true;
	if (kf.bibelHentet && kf.bonnHentet) delete svc.kopiertFra;
}
