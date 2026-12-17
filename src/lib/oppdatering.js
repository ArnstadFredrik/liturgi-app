/** Oppdateringssjekk mot GitHub-releasene (runde 6-oppfølging).
 *
 *  Sammenligner KUN versjonsnummeret: appens versjon (package.json, injisert
 *  som __APP_VERSJON__ av vite) mot «latest»-releasen på
 *  github.com/ArnstadFredrik/liturgi-app. Byggnummer (tidsstempelet i lokale
 *  bygg) er irrelevant for sjekken — en lokal bygg 0.0.8 · bygg 20261217.0713
 *  er «oppdatert» så lenge 0.0.8 er siste release.
 *
 *  Resultatet cachelagres i localStorage i 6 timer så Innstillinger kan
 *  sjekke automatisk uten å hamre mot GitHub-API-et. */

export const APP_VERSJON =
	typeof __APP_VERSJON__ !== 'undefined' ? __APP_VERSJON__ : '0.0.0';

const NOKKEL = 'liturgi-oppdatering-sjekk';
const REPO = 'ArnstadFredrik/liturgi-app';
const CACHE_TID = 6 * 60 * 60 * 1000; // 6 timer

/** «v0.0.10» / «0.0.10» -> [0, 0, 10] (null hvis ikke parses). */
export function parseSemver(tag) {
	const m = /v?(\d+)\.(\d+)\.(\d+)/.exec(tag ?? '');
	return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Er semver-array a nyere enn b? */
export function erNyere(a, b) {
	for (let i = 0; i < 3; i++) {
		if ((a?.[i] ?? 0) > (b?.[i] ?? 0)) return true;
		if ((a?.[i] ?? 0) < (b?.[i] ?? 0)) return false;
	}
	return false;
}

/** Sjekk GitHub for siste release. makt = hopp over cachen.
 *  Returnerer { ok, feil, sisteVersjon, nyVersjon, url }. */
export async function sjekkOppdatering(makt = false) {
	if (!makt) {
		try {
			const c = JSON.parse(localStorage.getItem(NOKKEL) ?? 'null');
			if (c?.tid && c?.app === APP_VERSJON && Date.now() - c.tid < CACHE_TID && c?.resultat) {
				return c.resultat;
			}
		} catch { /* cachen er kaputt — sjekk på nytt */ }
	}
	const ut = { ok: false, feil: null, sisteVersjon: null, nyVersjon: null, url: null };
	try {
		const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
			headers: { Accept: 'application/vnd.github+json' }
		});
		if (!r.ok) {
			ut.feil = r.status === 403 ? 'Begrenset av GitHub — prøv igjen senere' : `Klarte ikke hente versjonsinfo (${r.status})`;
		} else {
			const d = await r.json();
			const ny = parseSemver(d.tag_name);
			ut.ok = true;
			ut.sisteVersjon = ny ? ny.join('.') : String(d.tag_name ?? '');
			ut.url = d.html_url;
			const egen = parseSemver(APP_VERSJON);
			if (ny && egen && erNyere(ny, egen)) ut.nyVersjon = ny.join('.');
		}
	} catch {
		ut.feil = 'Ingen nettforbindelse';
	}
	try {
		localStorage.setItem(NOKKEL, JSON.stringify({ tid: Date.now(), app: APP_VERSJON, resultat: ut }));
	} catch { /* localStorage utilgjengelig */ }
	return ut;
}
