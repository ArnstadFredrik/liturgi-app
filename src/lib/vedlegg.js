// Vedlegg × profil — felles modell for «Behandle vedlegg»-modalen og eksporten.
//
// Ny modell: v.profiler = [profilnavn, …] (multi-select i modalen).
// Legacy: v.maal ('skjerm' | 'print' | 'begge') — der styrte maal BARE
// Skjerm-planen; print-profilene tok med alle vedlegg. Det leniente
// legacy-fallet beholdes for print, så gamle dokumenter med kun maal
// ikke mister print-vedleggene før de er rørt i modalen.

export const VED_PROFILER = ['Prest', 'Medarbeider', 'Menighet', 'Skjerm']; // samme rekkefølge som eksportmodulen

/** Er vedlegget v med i profilen p? */
export function vedleggProfil(v, p) {
	if (Array.isArray(v.profiler)) return v.profiler.includes(p);
	return p === 'Skjerm' ? (v.maal ?? 'skjerm') !== 'print' : true;
}

/** Profil-settet for et vedlegg (ny modell; legacy maal mappes). */
export function vedleggProfilSett(v) {
	if (Array.isArray(v.profiler)) return new Set(v.profiler);
	const m = v.maal ?? 'skjerm';
	return new Set(m === 'begge' ? VED_PROFILER
		: m === 'print' ? VED_PROFILER.filter((x) => x !== 'Skjerm')
		: ['Skjerm']);
}

/** Slå profilen pro av/på for vedlegget (muterer v: profiler + maal i sync). */
export function vedleggSetProfil(v, pro, pa) {
	const s = vedleggProfilSett(v);
	if (pa) s.add(pro); else s.delete(pro);
	v.profiler = [...s];
	// maal holdes i sync for eksportbanene som fortsatt leser det
	v.maal = !v.profiler.length ? 'skjerm' : !v.profiler.includes('Skjerm') ? 'print'
		: v.profiler.some((x) => x !== 'Skjerm') ? 'begge' : 'skjerm';
	return v;
}
