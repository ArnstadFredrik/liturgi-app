/**
 * deler-logikk.js — ren logikk for alternativ/variasjon på hoveddeler og
 * enkeltledd (uten Svelte-runer, slik at node-testene kan importere den).
 *
 * Logikken:
 *  - Alternativ (flervalg): en hoveddel/enkeltledd tas kun med når ALLE
 *    merkede alternativer er på ved oppretting.
 *  - Variasjon (del-gruppe, enten/eller): bare deler med valgt gruppe (eller
 *    uten gruppe-merke) tas med.
 *  - En hoveddel som SELV er merket (alternativ eller variasjon) styrer hele
 *    hoveddelen — enkeltledd-merker gjelder ikke (de kan ikke plukkes med
 *    hvis hoveddelen ikke er med).
 *  - Hoveddeler UTEN merke kan ha alternativ/variasjon på enkeltledd.
 *  - Valgfrie ledd (optional) tas ikke med automatisk; brukeren velger dem
 *    i «Opprett»-dialogen (valgLedd = Set med ledd-id).
 */

/** alternativ-merkene på et del-objekt (hoveddel eller enkeltledd) — array;
 *  gammel enkelt-streng (alternativ) støttes fortsatt (bakoverkompatibel). */
export function secAlternativer(sec) {
	if (Array.isArray(sec?.alternativer)) return sec.alternativer.filter(Boolean);
	if (sec?.alternativ) return [sec.alternativ];
	return [];
}

/** Hoveddelen (eller leddet) er styrt av alternativ/variasjon. */
export function erStyrt(sec) {
	return secAlternativer(sec).length > 0 || !!sec?.delGruppe;
}

/** Alternativ-sjekk for enkeltledd (ingen tittel-regler her — de gjelder
 *  bare hoveddeler, jf. includeSection). */
export function includeItem(it, include) {
	for (const t of secAlternativer(it)) {
		if (include && include[t] === false) return false;
	}
	return true;
}

/** Alternativ-katalogen for en mal: eksplisitt liste + merker i bruk på
 *  hoveddeler OG enkeltledd + tittel-utledede standarder («Dåp»-seksjon →
 *  dåp, nattverd i tittel → nattverd). «Opprett gudstjeneste» bygger
 *  bryterne sine fra denne. */
export function malAlternativer(mal) {
	const sett = new Set(mal?.alternativer ?? []);
	for (const sec of mal?.sections ?? []) {
		for (const t of secAlternativer(sec)) sett.add(t);
		for (const it of sec.items ?? []) {
			for (const t of secAlternativer(it)) sett.add(t);
		}
		const title = sec?.title ?? '';
		if (title === 'Dåp') sett.add('dåp');
		if (/nattverd/i.test(title)) sett.add('nattverd');
	}
	return [...sett];
}

/** Alternativ-sjekk for hoveddeler: merker + de hardkodede tittel-reglene
 *  (Dåp/nattverd kan slås av ved oppretting). Godtar både seksjonsobjekt og
 *  gammel tittel-streng (bakoverkompatibelt). */
export function includeSection(sec, include) {
	const obj = typeof sec === 'string' ? { title: sec } : sec;
	for (const t of secAlternativer(obj)) {
		if (include && include[t] === false) return false;
	}
	if (obj.title === 'Dåp' && include && include.dåp === false) return false;
	if (/nattverd/i.test(obj.title ?? '') && include && include.nattverd === false) return false;
	return true;
}

/** Filtrer enkeltleddene i en hoveddel uten eget merke: alternativ-merker
 *  og variasjon (del-gruppe) gjelder per ledd. Hoveddeler med eget merke
 *  filtreres aldri her (hele hoveddelen følger alternativet/variasjonen). */
export function filterTemplateItems(items, include, valgtGruppe) {
	return (items ?? []).filter(
		(it) => includeItem(it, include) && (!it.delGruppe || it.delGruppe === valgtGruppe)
	);
}

/** Valgfrie ledd som IKKE er valgt med (valgLedd = Set med MAL-ledd-id-er)
 *  kommer med som «valgt bort» (enabled=false) i stedet for å forsvinne fra
 *  gudstjenesten — leddet kan hentes frem igjen fra «Valgfrie ledd»-menyen.
 *  Tar imot INSTANSIERTE kopier (tplId) og muterer dem i stedet. */
export function markValgtBorte(items, valgLedd) {
	for (const it of items ?? []) {
		if (it.optional && !(valgLedd?.has?.(it.tplId) ?? false)) it.enabled = false;
	}
	return items;
}

/** Standardvalg ved oppretting: hvilke valgfrie ledd er førvalgt?
 *  Malens egne «Standard»-brytere (valgStandard) styrer når de er i bruk.
 *  Originalmaler UTEN egne standardvalg: alle valgfrie ledd er med som
 *  standard (arvet regel). Brukermaler uten flagg: ingen (bryterne styrer). */
export function valgLeddStandard(mal, erOriginal) {
	const ut = [];
	let harFlagg = false;
	for (const sec of mal?.sections ?? []) {
		for (const it of sec.items ?? []) {
			if (!it.optional) continue;
			if (it.valgStandard !== undefined) harFlagg = true;
			if (it.valgStandard === true) ut.push(it.id);
		}
	}
	if (erOriginal && !harFlagg) {
		return (mal?.sections ?? []).flatMap((sec) => (sec.items ?? []).filter((it) => it.optional).map((it) => it.id));
	}
	return ut;
}

/** Kirurgisk gruppebytte (22.12, brukerrapport): bytt bare leddene som
 *  ER gruppe-merkede — nøytrale ledd (bibeltekster, egne inngresser,
 *  redigerte tekster) berøres ikke.
 *   - ledd hvis mal-utgave har delGruppe != gruppe -> fjernes (gammel variant)
 *   - mal-ledd med delGruppe == gruppe som mangler i dokumentet -> legges
 *     ferskt inn på malens plassering (instantiate-callback)
 *   - alt annet beholdes som det er (samme objekter)
 *  Returnerer den nye items-arrayen. */
export function byttDelGruppe(dokItems, malItems, gruppe, instantiate) {
	const mal = malItems ?? [];
	const malById = new Map(mal.map((x) => [x.id, x]));
	const behold = [];
	for (const it of (dokItems ?? [])) {
		const ml = it?.tplId ? malById.get(it.tplId) : null;
		// gammel variant: DEAKTIVERES i stedet for å slettes (26.12) — den
		// blir liggende i liturgi-filen som deaktivert variant, klår til å
		// hentes frem ved neste variantbytte
		if (ml && ml.delGruppe && ml.delGruppe !== gruppe) { it.enabled = false; behold.push(it); continue; }
		if (ml && ml.delGruppe && ml.delGruppe === gruppe) it.enabled = true;
		behold.push(it);
	}
	for (let ti = 0; ti < mal.length; ti++) {
		const ml = mal[ti];
		if (!ml?.delGruppe || ml.delGruppe !== gruppe) continue;
		if (behold.some((it) => it.tplId === ml.id)) continue;
		// innsett etter siste beholdte ledd som kommer før dette i malen
		let at = behold.length;
		for (let bi = behold.length - 1; bi >= 0; bi--) {
			const mlB = behold[bi]?.tplId ? mal.findIndex((x) => x.id === behold[bi].tplId) : -1;
			if (mlB !== -1 && mlB < ti) { at = bi + 1; break; }
		}
		const instans = instantiate(ml);
		instans.enabled = true;
		behold.splice(Math.min(at, behold.length), 0, instans);
	}
	return behold;
}
