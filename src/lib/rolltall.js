/** Fase 6 (docs/animasjoner-plan.md): siffer-split for rollende tall.
 *  REN modul (ingen $lib-importer) — node-testbar.
 *  Siffer får rullende kolonne; alle andre tegn passeres urørt. */
export const SIFFER_REKKE = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

/** Splitt en verdi i kolonner: { type: 'siffer', verdi: 0–9 } eller
 *  { type: 'tegn', ch } (mellomrom, komma, …). Ugyldig/tom inngang → '0'. */
export function sifferKolonner(verdi) {
	const s = String(verdi ?? '').trim();
	const ut = [];
	for (const ch of (s === '' ? '0' : s)) {
		if (/^\d$/.test(ch)) ut.push({ type: 'siffer', verdi: Number(ch) });
		else ut.push({ type: 'tegn', ch });
	}
	return ut;
}