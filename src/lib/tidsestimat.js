// tidsestimat.js — estimert varighet for en gudstjeneste basert på innholdet.
// REN funksjonsmodul (ingen imports) — node-testbar og kalibrert mot reelle
// gudstjenester (Bakke/Gyland 1. søndag i advent 2026, ~45 min).
//
// Modell pr ledd (kun ledd som ER MED — enabled !== false):
//   salme      : antall strofer × 45 s + 20 s (orgelinnspill/innsett)
//                — tom salme (verken tekst, nr eller tittel) = 0 s + advarsel
//                — salmenummer men ingen tekst: antas 3 strofer
//   lesning    : ordtelling / 130 ord/min + 10 s
//   tekst      : ordtelling / 115 ord/min + 15 s
//                — tale/preken uten manus: 10 min + advarsel
//                — kunngjøringer uten manus: 90 s (sies ad hoc)
//                — tomt ledd med instruksjoner (handling): 30 s
//                — tomt ledd (stillhet/ritual): 20 s
//
// Advarsler samles for tomme salmeledd, tom tale/preken og tomme lesninger —
// deler som påvirker estimatet men som brukeren må vurdere selv.

const ORD_MIN_LESNING = 130; // lesning leses rolig
const ORD_MIN_TEKST = 115;   // liturgisk tale tempo

/** Fjern CM/markør-syntaks slik at ordtellingen treffer det som SIES. */
function renTekst(s) {
	return String(s ?? '')
		.replace(/^@COPYRIGHT.*$/gim, '')     // salmeinfo — ikke lest opp
		.replace(/^@NOTAT.*$/gim, '')        // instruksjoner — ikke lest opp
		.replace(/\{\{\s*\/?\s*(r|refreng)\s*\}\}/g, '')
		.replace(/BIBELREF \|[^\n]*/gi, '')
		.replace(/\^\{([^}]*)\}/g, '$1')
		.replace(/\*/g, '')
		// rolleprefikser ('L |', 'ML/L |', …) leses ikke opp
		.replace(/(^|\n)\s*(?:Prek|L\/ML|ML\/L|L\/M|KA\/L|ML|KA|L|K|M|A|P)\s*\|/g, '$1');
}

export function ordTall(s) {
	const t = renTekst(s).trim();
	if (!t) return 0;
	return t.split(/\s+/).filter(Boolean).length;
}

/** Antall strofer i en salmetekst: blokker atskilt av tomme linjer,
 *  salmeinfo/@-linjer fjernet. {{refreng}}-blokker teller som strofer
 *  (de synges hver gang de står). */
export function antallStrofer(text) {
	const ren = renTekst(text);
	const blokker = ren.split(/\n\s*\n+/)
		.map((b) => b.trim())
		.filter((b) => b && !b.startsWith('@'));
	return blokker.length;
}

/** Teksten som faktisk leses fra leddet (valgt alternativ + valgt inn-/avslutning). */
function lestTekst(it) {
	let ut = it.alts?.length
		? (it.alts[Math.min(it.selAlt ?? 0, it.alts.length - 1)]?.text ?? it.text ?? '')
		: (it.text ?? '');
	if (it.introAlts?.length) ut += '\n' + (it.introAlts[Math.min(it.selIntro ?? 0, it.introAlts.length - 1)]?.text ?? '');
	if (it.avslutningAlts?.length) ut += '\n' + (it.avslutningAlts[Math.min(it.selAvsl ?? 0, it.avslutningAlts.length - 1)]?.text ?? '');
	return ut;
}

const erTom = (s) => !String(s ?? '').trim();

/** Estimat for én gudstjeneste: { sekunder, min, advarsler, perLedd }.
 *  perLedd: [{ heading, sekunder }] for gjennomgang. */
export function estimerTid(svc) {
	let total = 0;
	const advarsler = [];
	const perLedd = [];
	for (const sec of svc?.sections ?? []) {
		for (const it of sec.items ?? []) {
			if (it.enabled === false) continue; // fjernet fra gudstjenesten — ikke med i estimatet
			const navn = it.heading || it.type;
			let sek = 0;
			if (it.type === 'salme') {
				const tom = erTom(it.text) && erTom(it.salmeNr) && erTom(it.salmeTittel)
					&& !(it.alts ?? []).some((a) => !erTom(a.text));
				if (tom) {
					advarsler.push('Tomt salmeledd: «' + navn + '» (teller som 0 min)');
				} else {
					const strofer = antallStrofer(lestTekst(it)) || 3; // nr/tittel men ingen tekst → anta 3 strofer
					sek = strofer * 45 + 20;
				}
			} else if (it.type === 'lesning') {
				const ord = ordTall(lestTekst(it));
				if (!ord) advarsler.push('Tom lesning: «' + navn + '»');
				sek = Math.round((ord / ORD_MIN_LESNING) * 60) + 10;
			} else {
				const navnL = (it.heading ?? '').toLowerCase();
				// tale/preken/andakt: HOVEDDELEN styrer om leddet er tomt (brukerkrav
				// 12.2026) — kun innledning/avslutning i leddet er fremdeles tomt
				// (f.eks. Lovprisning som avslutning), og teller da 10 min + advarsel.
				const hoveddel = it.alts?.length
					? (it.alts[Math.min(it.selAlt ?? 0, it.alts.length - 1)]?.text ?? it.text ?? '')
					: (it.text ?? '');
				const erTaleLedd = /tale|preken|andakt/.test(navnL);
				const ord = ordTall(lestTekst(it));
				if (erTaleLedd && !ordTall(hoveddel)) {
					sek = 600;
					advarsler.push('Tale/preken/andakt er tom: «' + navn + '» — estimert 10 min');
				} else if (!ord) {
					if (/kunngj/.test(navnL)) {
						sek = 90;
						advarsler.push('Kunngjøringer uten manus: «' + navn + '» — estimert 1,5 min');
					} else if (!erTom(it.instr)) {
						sek = 30;
					} else {
						sek = 20;
					}
				} else {
					sek = Math.round((ord / ORD_MIN_TEKST) * 60) + 15;
				}
			}
			total += sek;
			perLedd.push({ heading: navn, sekunder: sek });
		}
	}
	return {
		sekunder: total,
		min: Math.max(1, Math.round(total / 60)),
		advarsler,
		perLedd,
	};
}
