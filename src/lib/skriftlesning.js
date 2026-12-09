/** Vigselens skriftlesning-kilde — ren logikk (ingen runes), enhetstestbar.
 *
 *  NB: HELE skriftlesning-mekanikken (Velg tekster-modalen, bokstavmerking
 *  a/b/c, valgt-bort-skjuling) gjelder KUN vigsel. Gravferdsmaler har ogs\u00e5
 *  seksjoner kalt \u00abSkriftlesninger\u00bb, men der leses tre tekster — \u00e9n fra
 *  hver kirke\u00e5rs-tekstgruppe (1, 2, 3) via bibeltekster-koblingene — og
 *  modalen skal derfor aldri dukke opp (brukerrapport 12.2026). */

export function erVigsel(dok) {
	return (dok?.liturgiType ?? '') === 'vigsel';
}

/** Er denne seksjonstittelen vigsels skriftlesning-kilde? Malen kan si det
 *  eksplisitt (skriftlesningKilde = seksjonstittel); ellers gjelder den gamle
 *  heuristikken (tittelen inneholder \u00abskriftlesning\u00bb) — kun for vigsel. */
export function erSkriftlesningKilde(dok, secTitle) {
	if (!erVigsel(dok)) return false;
	if (dok?.skriftlesningKilde) return secTitle === dok.skriftlesningKilde;
	return /skriftlesning/i.test(secTitle ?? '');
}

/** Finn vigsels skriftlesning-seksjon (null for alle andre liturgityper). */
export function finnSkriftlesningSeksjon(dok) {
	if (!dok?.sections || !erVigsel(dok)) return null;
	if (dok.skriftlesningKilde) {
		const eksplisitt = dok.sections.find((s) => s.title === dok.skriftlesningKilde);
		if (eksplisitt) return eksplisitt;
	}
	return dok.sections.find((s) => /skriftlesning/i.test(s.title) && s.items.length >= 5) ?? null;
}
