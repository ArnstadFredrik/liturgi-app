// Vedleggs-mappelogikk — ren fs-modul (node-testbar, ingen electron-avhengighet).
//
// Mappen heter fast «vedlegg» og ligger VED SIDEN AV .liturgi-fila
// (brukerkrav: «Vedlegg» som terminologi). Legacy `<navn>.filer/` leses
// fortsatt (vedleggFullSti-fallbacken i main.cjs).
//
// Vedlegg på et ULAGRET dokument (ingen filePath ennå) kopieres til en
// tmp-mappe; ved lagring flyttes de til «vedlegg»-mappen ved siden av den
// lagrede fila (flyttTmpFiler). Filer som allerede ligger i en gammel
// vedleggsmappe (lagre-som til ny mappe) KOPIERES, så begge dokumentene
// fortsetter å virke.

const path = require('node:path');
const fs = require('node:fs');

/** Mappenavn for vedleggene ved siden av .liturgi-fila. */
const VEDLEGG_MAPPE_NAVN = 'vedlegg';

/** Temp-mappe for vedlegg til ennå-ulgagrede dokumenter. */
function tmpMappe(tmpBasis) {
	return path.join(tmpBasis || require('node:os').tmpdir(), 'liturgi-vedlegg');
}

/** Vedleggsmappe for en .liturgi-sti — eller tmp-mappen når dokumentet
 *  ikke er lagret ennå (litPath tom). */
function vedleggMappe(litPath, tmpBasis) {
	if (!litPath) return tmpMappe(tmpBasis);
	return path.join(path.dirname(litPath), VEDLEGG_MAPPE_NAVN);
}

/** Første ledige filnavn i mappen ('navn (2).ext'-mønster). */
function ledigNavn(mappe, navn) {
	let full = path.join(mappe, navn);
	if (!fs.existsSync(full)) return navn;
	const ext = path.extname(navn);
	const stamme = navn.slice(0, navn.length - ext.length);
	let nr = 2;
	while (fs.existsSync(path.join(mappe, stamme + ' (' + nr + ')' + ext))) nr++;
	return stamme + ' (' + nr + ')' + ext;
}

/** Flytt/kopier listede vedleggsfiler til mål-mappen.
 *  kilder: liste av { mappe, kopi } som sjekkes i rekkefølge (tmp først, så
 *  gammel vedleggsmappe) — kopi: true = filen KOPIERES (gammelt dokument
 *  beholder sine), ellers FLYTTES den (tmp-rydding).
 *  Returnerer { flyttet: {gammeltNavn: nyttNavn}, oppdatert: [navn] } —
 *  filer som ikke fantes i noen kilde er ikke med (ingen endring). */
function flyttVedleggFiler(malMappe, kilder, filer) {
	const flyttet = {};
	const oppdatert = [];
	fs.mkdirSync(malMappe, { recursive: true });
	for (const fil of (filer ?? [])) {
		if (typeof fil !== 'string' || !fil) continue;
		const sikker = path.basename(fil); // aldri stier inn fra rendereren
		let kildeFull = null, kopi = false;
		for (const k of (kilder ?? [])) {
			const f = path.join(k.mappe, sikker);
			if (fs.existsSync(f)) { kildeFull = f; kopi = !!k.kopi; break; }
		}
		if (!kildeFull) continue; // allerede i målet / aldri i tmp — ingen endring
		const nytt = ledigNavn(malMappe, sikker);
		const mal = path.join(malMappe, nytt);
		if (kopi) fs.copyFileSync(kildeFull, mal);
		else fs.renameSync(kildeFull, mal);
		flyttet[sikker] = nytt;
		oppdatert.push(sikker);
	}
	return { flyttet, oppdatert };
}

/** Samle alle vedleggsfilnavn i et dokumentobjekt (per ledd). */
function samleVedleggFiler(svc) {
	const filer = [];
	for (const sec of (svc?.sections ?? [])) {
		for (const it of (sec.items ?? [])) {
			for (const v of (it.vedlegg ?? [])) {
				if (typeof v.fil === 'string' && v.fil) filer.push(v.fil);
			}
		}
	}
	return filer;
}

/** «Flytt gudstjeneste»: flytt .liturgi-fila og «vedlegg»-mappen SAMMEN til
 *  nyMappe — pakken er enheten, ikke fila alene (brukerkrav des 2026).
 *  Eksisterer vedlegg-mappen fra før i nyMappe (kopier/slå sammen): filene
 *  som mangler flyttes over, filer som finnes fra før beholdes som de er.
 *  Gammel vedlegg-mappe fjernes IKKE her — kalleren rydder (papirkurv).
 *  Returnerer { ok, nySti, vedFlyttet } eller { ok: false, feil }. */
function flyttPakke(gammelSti, nyMappe) {
	const fs = require('node:fs');
	const path = require('node:path');
	try {
		if (!gammelSti || !fs.existsSync(gammelSti)) return { ok: false, feil: 'Fila finnes ikke' };
		if (!fs.statSync(nyMappe).isDirectory()) return { ok: false, feil: 'Målet er ikke en mappe' };
		const nySti = path.join(nyMappe, path.basename(gammelSti));
		if (fs.existsSync(nySti)) return { ok: false, feil: 'Det finnes allerede en fil med det navnet i målet' };
		fs.renameSync(gammelSti, nySti);
		const gammelVed = path.join(path.dirname(gammelSti), VEDLEGG_MAPPE_NAVN);
		let vedFlyttet = [];
		if (fs.existsSync(gammelVed)) {
			const nyVed = path.join(nyMappe, VEDLEGG_MAPPE_NAVN);
			fs.mkdirSync(nyVed, { recursive: true });
			for (const navn of fs.readdirSync(gammelVed)) {
				const fra = path.join(gammelVed, navn);
				const til = path.join(nyVed, navn);
				if (!fs.statSync(fra).isFile()) continue;
				if (fs.existsSync(til)) continue; // finnes fra før — behold målets versjon
				fs.renameSync(fra, til);
				vedFlyttet.push(navn);
			}
		}
		return { ok: true, nySti, vedFlyttet };
	} catch (err) {
		return { ok: false, feil: String(err?.message ?? err) };
	}
}

module.exports = { VEDLEGG_MAPPE_NAVN, tmpMappe, vedleggMappe, ledigNavn, flyttVedleggFiler, samleVedleggFiler, flyttPakke };
