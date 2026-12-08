/** Overføringsindikator for vedleggsfiler som kopieres i bakgrunnen.
 *
 *  main.cjs kopierer filmfiler asynkront og sender 'vedlegg:kopi-status'
 *  (ferdig/feil) — denne modulen holder listen over p\u00e5g\u00e5ende overf\u00f8ringer
 *  (vises i dokumentpanelet) og oppdaterer/fjerner vedleggs-entryen n\u00e5r
 *  statusen kommer. */

import { app, markDirty } from './store.svelte.js';
import { toast } from 'svelte-sonner';

export const overforing = $state({ aktive: [] }); // [{ fil, navn }]

function fjernAktiv(fil) {
	const i = overforing.aktive.findIndex((x) => x.fil === fil);
	if (i !== -1) overforing.aktive.splice(i, 1);
}

function finnEntry(fil) {
	for (const sec of (app.current?.sections ?? [])) {
		for (const it of (sec.items ?? [])) {
			const v = (it.vedlegg ?? []).find((x) => x.fil === fil);
			if (v) return v;
		}
	}
	return null;
}

function fjernEntry(fil) {
	for (const sec of (app.current?.sections ?? [])) {
		for (const it of (sec.items ?? [])) {
			const i = (it.vedlegg ?? []).findIndex((x) => x.fil === fil);
			if (i !== -1) { it.vedlegg.splice(i, 1); return true; }
		}
	}
	return false;
}

// status-eventene fra main (registreres \u00e9n gang)
if (typeof window !== 'undefined') {
	window.liturgi?.onVedleggKopiStatus?.((d) => {
		if (!d?.fil) return;
		fjernAktiv(d.fil);
		const v = finnEntry(d.fil);
		if (d.status === 'ferdig') {
			if (v) { v.laster = false; if (d.bytes) v.bytes = d.bytes; }
		} else {
			// kopieringa feila — fjern vedlegget (filen finnes ikke) og si ifra
			fjernEntry(d.fil);
			toast.error('Vedlegget kunne ikke kopieres: ' + (d.error ?? d.fil));
			markDirty();
		}
	});
}

/** Registrer p\u00e5g\u00e5ende kopier (kalles fra leggTilVedlegg i Item.svelte). */
export function startOverforinger(entries) {
	for (const e of (entries ?? [])) {
		if (!e?.fil) continue;
		if (!overforing.aktive.some((x) => x.fil === e.fil)) overforing.aktive.push({ fil: e.fil, navn: e.navn ?? e.fil });
	}
}
