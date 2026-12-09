import { app } from './store.svelte.js';
import { malAlternativer, secAlternativer } from './store.svelte.js';

/**
 * Vis modal. typer:
 *  - {type:'prompt', title, label, def, ok}
 *  - {type:'confirm', title, message, ok}
 *  - {type:'newService', ok}
 */
export function showModal(modal) {
	// id: +page.svelte keyer <Modal /> på type+id — garanterer remount (fersk $state)
	// ved HVER åpning; åpnings-tilbakestillingen i Modal kan ellers bli stående
	app.modal = { ...modal, id: (app.modalTeller = (app.modalTeller ?? 0) + 1) };
}

export function prompt(title, label, ok, def = '') {
	showModal({ type: 'prompt', title, label, def, ok });
}

export function confirmBox(title, message, ok, okLabel) {
	showModal({ type: 'confirm', title, message, ok, okLabel });
}

/** Ny lokal mal: tomt utgangspunkt eller kopi av en eksisterende mal.
 *  ok(navn, baseId|null) — baseId er malen som utgangspunkt, null = tom. */
export function nyLokalMalModal(ok) {
	showModal({ type: 'nyMal', title: 'Ny lokal mal', ok });
}

/** Bekreftelse ved lukking med ulagrede endringer: Avbryt / Lagre / Lukk uten å lagre. */
/** Bokstav for en skriftlesning: eksplisitt bokstav-felt, ellers posisjon
 *  i seksjonen (A = første ledd). Stemmer med docx-originalenes A.-B.-C.-
 *  nummerering (upperLetter). */
export function skriftBokstav(it, idx) {
	// KUN eksplisitt bokstav (fra docx-originalen) — posisjon-fallback gir feil
	// bokstaver når lista har et ubokstavført innledningsledd først.
	return it.bokstav ?? '';
}

/** Velg skriftlesninger: lista har mange tekster (A–Y), en gudstjeneste skal
 *  bare ha 2–4 av dem. Merk de ønskede — bare merkede ledd følger med
 *  (enabled). Bokstavfeltet lar brudeparets svar (f.eks. «B, E, H») sette
 *  merkingen direkte. */
/** MalType er flyttet til maltyper.js (ren modul — testbar i node). */
export { malType } from './maltyper.js';


export function maalformModal(o) {
	const kjent = [...new Set([
		...app.maalformer,
		...app.templates.map((t) => (t.malForm ?? 'bokmål').toLowerCase()),
		(o?.malForm ?? 'bokmål').toLowerCase()
	])];
	showModal({
		type: 'maalform',
		title: 'Målform',
		former: kjent,
		valgt: (o?.malForm ?? 'bokmål').toLowerCase(),
		ok: (valgt) => {
			if (!o || !valgt) return;
			o.malForm = valgt;
			if (!app.maalformer.includes(valgt)) {
				app.maalformer = [...app.maalformer, valgt];
				try { localStorage.setItem('maalformer', JSON.stringify(app.maalformer)); } catch {}
				window.liturgi?.dbSet?.('maalformer', JSON.stringify(app.maalformer));
			}
			import('$lib/store.svelte.js').then((st) => st.markDirty());
		}
	});
}

/** Deler-tabell: ALLE hoveddeler i malen i én tabell — én kolonne for
 *  alternativer (flervalg, checkbox-logikk) og én for variasjon/del-gruppe
 *  (enten/eller). Katalogene (mal.alternativer / mal.delGrupper) redigeres
 *  i administrer-visningen; de brukes til å generere valgene i
 *  «Opprett gudstjeneste». Redigeringen er live — «Ferdig» lukker. */
export function delerTabellModal(mal) {
	showModal({
		type: 'delerTabell',
		title: 'Deler — ' + (mal.name ?? ''),
		mal,
		alternativer: malAlternativer(mal),
		variasjoner: [...(mal.delGrupper ?? [])]
	});
}


export function velgTeksterModal(seksjon) {
	showModal({
		type: 'velgTekster',
		title: 'Velg skriftlesninger — ' + (seksjon.title ?? ''),
		seksjon,
		valgte: new Set((seksjon.items ?? []).map((it, i) => (it.enabled !== false ? i : -1)).filter((i) => i >= 0))
	});
}

export function lukkModal(onLagre, onForkast) {
	showModal({
		type: 'lukk',
		title: 'Ulagrede endringer',
		message: 'Du har endringer som ikke er lagret. Vil du lagre før du lukker?',
		ok: onLagre,
		onForkast
	});
}

export function newServiceModal(ok, forhåndsvalgtType = 'gudstjeneste') {
	showModal({ type: 'newService', title: 'Ny gudstjeneste', ok, forhåndsvalgtType });
}

/** «Opprett fra gudstjeneste»: dato + navn for kopien (leddene følger med). */
export function kopiServiceModal(svc, ok) {
	showModal({ type: 'kopiService', title: 'Opprett fra gudstjeneste', svc, ok });
}

export function chooseSectionsModal(titles, ok) {
	showModal({ type: 'choose', titles, ok });
}

export function chooseOneModal(options, sel, ok, onAvbryt, title = 'Velg alternativ', okLabel = 'OK', seksjoner = null) {
	// seksjoner: [{ tittel, idx }] — gruppert visning (Prefasjon-modalen)
	showModal({ type: 'chooseOne', options, sel, ok, onAvbryt, title, okLabel, seksjoner });
}

/** Fjern-flere-modal: checkboksliste, ok() kalles med de valgte INDEKSENE. */
export function fjernFlereModal(options, tittel, ok) {
	showModal({ type: 'fjernFlere', options, title: tittel, ok });
}

/** Administrer alternativer: navneendring, nytt tomt, slett merkede, hent fra
 *  biblioteket (enkeltledd eller hele leddet) — jobber LIVE på it[liste]. */
export function adminAltsModal(it, liste, selNokkel, tittel) {
	showModal({ type: 'adminAlts', it, liste, selNokkel, title: tittel });
}

// sorterPrefasjoner + prefasjon-seksjoner bor i preferasjon.js (ren modul, node-testbar).

/** Søk i hovedgudstjenestens bibliotek. mode: 'innhold' (ett alternativ) | 'ledd' (hele leddet).
 *  ok(m Gruppe, alt) — alt er valgt alternativ i 'innhold'-moden. */
/** Hent hoveddeler og ledd: modal med fanenavigasjon (Bibliotek / Fra mal).
 *  Bibliotek-fanen søker i ledd-biblioteket (SQLite); Fra mal-fanen viser
 *  den valgte malens struktur som tre (Oversikt-stil) med hent inn/lenk
 *  per hoveddel og hent inn per ledd. ok(payload) får valget. */
export function hentDelerModal(ok, onAvbryt) {
	showModal({ type: 'hentDeler', title: 'Hent hoveddeler og ledd', ok, onAvbryt });
}

export function bibSokModal(def, mode, ok, onAvbryt) {
	showModal({ type: 'bib', title: 'Hent fra biblioteket', def: def ?? '', mode, ok, onAvbryt });
}

export function closeModal() {
	app.modal = null;
}

/** Bekreftelses-modal med to valg (f.eks. «Behold» / «Oppdater»). ok() = bekreft. */
export function valgModal(title, message, okLabel, cancelLabel, ok, onAvbryt) {
	showModal({ type: 'valg', title, message, okLabel, cancelLabel, ok, onAvbryt });
}

/** Behandle vedlegg på leddet: navn, målt, notat, vis-fil og fjern.
 *  Vedleggsobjektene redigeres in-place (samme referanser som i dokumentet). */
export function vedleggModal(vedlegg, it = null) {
	showModal({ type: 'vedlegg', title: 'Behandle vedlegg', vedlegg, it, okLabel: 'Lukk' });
}

/** Manuelt valg av kirkeårsdag. ok(k) med fullt kirkeårsobjekt; onAvbryt kalles ved Avbryt. */
export function kirkeaarListeModal(dato, ok, onAvbryt) {
	showModal({ type: 'kirkeaarListe', title: 'Velg kirkeårsdag', dato, ok, onAvbryt });
}
