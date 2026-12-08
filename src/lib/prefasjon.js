// preferasjon.js — Prefasjon-alternativer (NBM 2020): kirkeårsbestemte
// prefasjoner (Advent, Jul, Åpenbaringstiden, Faste, Påske, Kristi himmel-
// fart, Pinse, Treenighetstiden 1–4, Allehelgen) + generelle Nattverdbønner
// a–g. REN funksjonsmodul (ingen imports) — node-testbar.
//
// Brukerkrav (des 2026):
//  • kirkeårsbestemte prefasjoner sorteres ved OPPRETTELSE og ved skifte
//    av dato og/eller kirkeårsdag
//  • aktuell kirkeårs-prefasjon velges automatisk
//  • velger-modalen grupperes: Aktuelt kirkeår → Nattverdsbønner → Andre
//    kirkeårs prefasjoner, med overskrift + skille mellom delene

export const PERIODE_TITTEL = [
	[/^advent/i, 'Advent'],
	[/^jul og maria/i, 'Jul og Maria budskapsdag'],
	[/^åpenbaringstiden/i, 'Åpenbaringstiden'],
	[/^faste/i, 'Faste'],
	[/^påske/i, 'Påske'],
	[/^kristi himmel/i, 'Kristi himmelfartsdag og søndag før pinse'],
	[/^pinse$/i, 'Pinse'],
	[/^treenighetstiden/i, 'Treenighetstiden'],
	[/^allehelgen/i, 'Allehelgensdag, martyrdager'],
];

export const PERIODE_MAP = {
	advent: 'Advent', christmas: 'Jul og Maria budskapsdag', epiphany: 'Åpenbaringstiden',
	lent: 'Faste', easter: 'Påske', pentacost: 'Pinse', trinity: 'Treenighetstiden',
};

/** Subperiode-nummer for treenighetstiden: 'Treenighetstiden 2 …' → '2'. */
function treenNr(s) {
	const m = /^treenighetstiden\s*(\d)?/i.exec((s ?? '').trim());
	return m ? (m[1] ?? '') : null;
}

/** Kirkeårs-tittelen til et prefasjon-alternativ (null = generell
 *  nattverdbønn). Treenighetstiden tar vare på subperioden (1–4). */
export function prefTittel(label) {
	const s = (label ?? '').trim();
	for (const [re, tittel] of PERIODE_TITTEL) {
		if (!re.test(s)) continue;
		if (tittel === 'Treenighetstiden') {
			const nr = treenNr(s);
			return nr ? 'Treenighetstiden ' + nr : 'Treenighetstiden';
		}
		return tittel;
	}
	return null;
}

/** Aktuelt kirkeårs-tittel fra kirkeaar-objektet (period + periodInfo). */
export function aktuellTittel(kirkeaar) {
	if (!kirkeaar) return null;
	const info = kirkeaar.periodInfo ?? '';
	// periodInfo-teksten ('Treenighetstiden 2 går fra …') peker på subperioden
	for (const [re, tittel] of PERIODE_TITTEL) {
		if (!re.test(info)) continue;
		if (tittel === 'Treenighetstiden') {
			const nr = treenNr(info);
			return nr ? 'Treenighetstiden ' + nr : 'Treenighetstiden';
		}
		return tittel;
	}
	// ellers period-nøkkelen ('trinity' → 'Treenighetstiden')
	return PERIODE_MAP[kirkeaar.period] ?? null;
}

/** Gruppe for et alternativ: 'aktuell' | 'generell' | 'annen'. */
export function prefGruppe(label, aktuell) {
	const tittel = prefTittel(label);
	if (!tittel) return 'generell'; // Nattverdbønn a–g
	if (!aktuell) return 'annen';
	if (tittel === aktuell) return 'aktuell';
	// generisk 'Treenighetstiden' matcher alle subperioder
	if (/^Treenighetstiden/.test(aktuell) && tittel === 'Treenighetstiden') return 'aktuell';
	return 'annen';
}

/** Er dette et prefasjons-ledd (har kirkeårs- eller nattverdbønn-alternativer)? */
export function erPrefasjonLedd(it) {
	return (it?.alts ?? []).some((a) => prefTittel(a.label) || /^nattverdb/i.test(a.label ?? ''));
}

/** Sortert kopi: aktuell kirkeårs-prefasjon først, deretter Nattverdbønner,
 *  deretter de andre kirkeårs-prefasjonene (stabil, original rekkefølge i gruppene). */
export function sorterPrefasjoner(options, kirkeaar) {
	if (!options?.length) return options;
	const aktuell = aktuellTittel(kirkeaar);
	const rekke = { aktuell: 0, generell: 1, annen: 2 };
	return options
		.map((o, i) => ({ o, i, g: rekke[prefGruppe(o.label, aktuell)] }))
		.sort((a, b) => a.g - b.g || a.i - b.i)
		.map((x) => x.o);
}

/** Seksjoner for velger-modalen (kun ikke-tomme): [{ tittel, idx }] der idx
 *  peker inn i den SORTERTE listen. */
export function prefasjonSeksjoner(sortert, kirkeaar) {
	const aktuell = aktuellTittel(kirkeaar);
	const seksjoner = [];
	const legg = (tittel, gruppe) => {
		const idx = [];
		sortert.forEach((o, i) => { if (prefGruppe(o.label, aktuell) === gruppe) idx.push(i); });
		if (idx.length) seksjoner.push({ tittel, idx });
	};
	legg(aktuell ? 'Aktuelt kirkeår (' + aktuell + ')' : 'Aktuelt kirkeår', 'aktuell');
	legg('Nattverdsbønner', 'generell');
	legg('Andre kirkeårs prefasjoner', 'annen');
	return seksjoner;
}

/** Oppdater ETT prefasjons-ledd: sorter it.alts (dokument-rekkefølgen) og
 *  velg aktuell kirkeårs-prefasjon. Returnerer { endret, valgt } (valgt =
 *  ny label, null = ingen endring). */
export function oppdaterPrefasjonLedd(it, kirkeaar) {
	if (!erPrefasjonLedd(it)) return { endret: false, valgt: null };
	const aktuell = aktuellTittel(kirkeaar);
	const sortert = sorterPrefasjoner(it.alts, kirkeaar);
	const endretRekkefolge = sortert.some((o, i) => it.alts[i] !== o);
	if (endretRekkefolge) it.alts = sortert;
	const valgtIdx = sortert.findIndex((o) => prefGruppe(o.label, aktuell) === 'aktuell');
	if (valgtIdx !== -1 && it.selAlt !== valgtIdx) {
		it.selAlt = valgtIdx;
		return { endret: true, valgt: sortert[valgtIdx].label };
	}
	return { endret: endretRekkefolge, valgt: null };
}

/** Oppdater alle prefasjons-ledd i en gudstjeneste. */
export function oppdaterPrefasjoner(svc, kirkeaar) {
	let antall = 0;
	const valgte = [];
	for (const sec of svc?.sections ?? []) {
		for (const it of sec.items ?? []) {
			const r = oppdaterPrefasjonLedd(it, kirkeaar ?? svc?.kirkeaar);
			if (r.valgt) { antall++; valgte.push(r.valgt); }
		}
	}
	return { antall, valgte };
}
