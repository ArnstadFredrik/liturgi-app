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

// —— film/lyd-avspilling i PowerPoint ——

/** Medieformater PowerPoint kan spille av «hvor som helst» (H.264+AAC i
 *  MP4/M4V-kontainer for film; MP3/M4A for lyd). */
export const MEDIE_SPILLEBAR = {
	video: ['mp4', 'm4v'],
	lyd: ['mp3', 'm4a']
};

/** Filendelse (uten prikk) fra vedleggets filnavn/filsti. */
export function medieEndelse(v) {
	return /\.([a-z0-9]+)$/i.exec(String(v?.fil ?? ''))?.[1]?.toLowerCase() ?? '';
}

/** Advarsel hvis filmen/lyden sannsynligvis IKKE kan spilles av i PowerPoint
 *  (kontainer/kodek). null = sannsynligvis grei. Tekstene veileder mot
 *  «Konverter»-knappen (ffmpeg) som lager en universelt avspillbar kopi. */
export function vedleggMedieAdvarsel(v) {
	const t = v?.type ?? '';
	const e = medieEndelse(v);
	if (t === 'video') {
		if (MEDIE_SPILLEBAR.video.includes(e)) return null;
		if (e === 'mov') return 'MOV er usikkert i PowerPoint på Windows — konverter til MP4 for avspilling overalt.';
		if (!e) return 'Filnavnet mangler endelse — PowerPoint trenger MP4 (H.264 + AAC).';
		return '.' + e.toUpperCase() + ' kan sannsynligvis ikke spilles av i PowerPoint — konverter til MP4.';
	}
	if (t === 'lyd') {
		if (MEDIE_SPILLEBAR.lyd.includes(e)) return null;
		if (!e) return 'Filnavnet mangler endelse — PowerPoint spiller best MP3/M4A.';
		return '.' + e.toUpperCase() + ' er usikkert i PowerPoint — konverter til MP3/M4A.';
	}
	return null;
}

/** Kan dette mediet (antatt fra endelsen) spilles av uten konvertering? */
export function medieSpillebar(v) {
	return !vedleggMedieAdvarsel(v);
}
