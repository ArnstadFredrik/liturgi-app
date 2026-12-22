/** Eksportvalg: felles kilde for utvalg per ledd per profil.
 *  Leses/skrives av BÅDE Eksport-modulen og Eksportoversikten slik at
 *  de aldri kan drive fra hverandre («visning = eksport, felles motor»).
 *
 *  Tri-state per ledd x profil, lagret i o.eksportValg[profil][ledd-id]:
 *   - true      -> "alt"   (overskrift + innhold)
 *   - "hode"    -> "hode"  (kun overskriften er med — tilsvarte tidligere
 *                           enabled + :t=false)
 *   - false     -> "borte" (verken overskrift eller innhold)
 *   - fraværende -> profilen standard (standardFor)
 *  Undernøklene :t/:i/:a/:br gjelder fortsatt i "alt"-tilstanden og arves
 *  ikke (som tidligere). Gamle boolske verdier beholder betydningen sin. */

export const PREKEN_RE = /preken|preker|tale|andakt|formidling|homili/i;
export const LESNING_RE = /lesning|evangelium/i;

export function erPreken(it) { return PREKEN_RE.test(it?.heading ?? ""); }
export function erLesning(it) { return LESNING_RE.test(it?.heading ?? ""); }

/** Normaliser en lagret verdi til kode: "alt" | "hode" | "borte". */
export function tilKode(v) {
	if (v === "hode") return "hode";
	return v ? "alt" : "borte";
}

/** Leddets verdi direkte i et lagret valgset — undefined = ikke eksplisitt. */
export function lesKode(lagret, it) {
	const v = lagret?.[it?.id ?? ""];
	return v === undefined ? undefined : tilKode(v);
}

/** Standardmarkering per profil (lager: true / "hode" / false).
 *  Medarbeider: preken er "kun overskrift" (programleddet skal synes, talen
 *  ikke). Menighet/Skjerm: salmer/lesninger med, ellers A/M-rollen i teksten.
 *  NB: de boolske utgangene må svare til den tidligere standard(it) i
 *  Eksport.svelte — eksport og forhåndsvisning leser begge herfra. */
export function standardFor(profil, it) {
	if (profil === "Medarbeider") {
		// 22.12 (brukerrapport): salmer er ALLTID i fulltekst i medarbeider-
		// eksporten — også når tittelen inneholder 'tale'/'andakt' (f.eks.
		// 'Sang etter talen'). Kun selve talen/andakten/prekenen er kun-tittel.
		if (it?.type === "salme") return true;
		return erPreken(it) ? "hode" : true;
	}
	if (profil === "Menighet" || profil === "Skjerm") {
		if (it?.type === "salme") return true;
		if (erLesning(it)) return true;
		const tekst = (it?.alts?.length ? it.alts[it?.selAlt ?? 0]?.text ?? "" : it?.text) || "";
		return /(^|\n)\s*(?:[A-Z]+\/)?A\s*\|/.test(tekst) || /\{\{r\}\}A/.test(tekst);
	}
	return true;
}

/** Vurdert kode for leddet i profilen: eksplisitt lagret verdi vinner,
 *  ellers profilen standard. Returnerer "alt" | "hode" | "borte". */
export function kodeFor(lagret, profil, it) {
	const v = lagret?.[it?.id ?? ""];
	return v !== undefined ? tilKode(v) : tilKode(standardFor(profil, it));
}

/** Skriv kode tilbake i et valgset. neste "standard" (eller null/undefined)
 *  fjerner den eksplisitte verdien slik at leddet følger profilen standard. */
export function skrivKode(valgsatt, it, neste) {
	const id = it?.id ?? "";
	if (!valgsatt) return;
	if (neste === "standard" || neste == null) delete valgsatt[id];
	else if (neste === "borte") valgsatt[id] = false;
	else if (neste === "hode") valgsatt[id] = "hode";
	else valgsatt[id] = true;
}

/** Boks- og meny-visning: «alt» med innholdet tatt bort (':t'=false eller
 *  bibelref-modus) kommer bare med overskriften og skal derfor VISES som
 *  «hode» — boksen gjenspeiler det som faktisk sammenstilles i eksporten,
 *  ikke bare det lagrede hovedvalget. */
export function speilInnhold(kode, innholdMed) {
	if (kode === "alt" && !innholdMed) return "hode";
	return kode;
}

/** Klikk-syklusen: alt -> hode -> borte -> alt. */
export function nesteKode(kode) { return kode === "alt" ? "hode" : kode === "hode" ? "borte" : "alt"; }
