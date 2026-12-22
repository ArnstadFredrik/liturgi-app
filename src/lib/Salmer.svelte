<script>
	// Salmeoversikt: alle salmeleddene i gudstjenesten i én liste — fyll inn
	// nummer og/eller tittel og hent alle tekstene i ÉN registrering.
	import { app, markDirty } from '$lib/store.svelte.js';
	import { salmeAlts, salmeTittelLik, formaterSalme } from '$lib/lit.js';
	import { bibUserList, saveCurrentToDisk } from '$lib/fileio.svelte.js';
	import { mdi } from '$lib/mdi.js';
	import { toast } from 'svelte-sonner';

	const o = $derived(app.current);

	// rader: {si, ii, it} for hvert salmeledd i gudstjenesten
	const salmer = $derived.by(() => {
		const ut = [];
		if (!o?.sections) return ut;
		o.sections.forEach((sec, si) => {
			(sec.items ?? []).forEach((it, ii) => {
				if (it.type === 'salme') ut.push({ si, ii, it });
			});
		});
		return ut;
	});

	const manglerTekst = (it) => !(it.text ?? '').trim();

	// runde 6 punkt 8: Hent/Hent alle krever innlogget salmedatabase (Mac-appen)
	let salmeKlar = $state(false);
	$effect(() => {
		window.liturgi?.salmeStatus?.().then((st) => { salmeKlar = !!st?.konfigurert; }).catch(() => {});
	});
	let henter = $state(false);
	let henterRad = $state(''); // item-id for per-rad indikator (enkeltvis henting)
	let ventende = $state([]);  // item-id-er under henting i «Hent alle»
	let ferdigMelding = $state('');

	const venterRad = (id) => henterRad === id || ventende.includes(id);

/** Bibliotek-rad i «salmer og sanger» som stemmer godt med salmens tittel
 *  (brukerkrav 12.2026: eget innhold brukes først ved tittelempar; salmenummer
 *  går som før rett til salmedatabasen). Returnerer { tekst } eller null. */
	let bibSalmer = null; // cachelister per visning
	async function bibSalmerad(tittel) {
		if (!bibSalmer) {
			try { bibSalmer = (await bibUserList() ?? []).filter((r) => /salmer\s+og\s+sanger/i.test(r.mappe ?? '')); }
			catch { bibSalmer = []; }
		}
		if (!tittel) return null;
		const treff = bibSalmer.find((r) => salmeTittelLik(tittel, r.alt_label || '') || salmeTittelLik(tittel, r.ledd || ''));
		return treff ? { tekst: treff.tekst ?? '' } : null;
	}

/** Fyll salmeleddet fra bibliotek-tekst (samme struktur som salmedb-stien). */
	function fyllFraBibliotek(it, rad) {
		const d = salmeAlts(rad.tekst ?? '');
		it.text = d.text;
		if (d.alts.length > 1) {
			it.alts = d.alts;
			const bok = d.alts.findIndex((a) => /^bokmål$/i.test(a.label));
			it.selAlt = bok !== -1 ? bok : 0;
		}
		it.salmeKilde = 'bibliotek';
	}

	async function hentEn(it) {
		if (henter) return;
		if (!String(it.salmeNr ?? '').trim() && !String(it.salmeTittel ?? '').trim()) {
			toast.error('Fyll inn salmenummer eller tittel først');
			return;
		}
		if (!window.liturgi?.salmeHent) { toast.error('Salmedatabasen er kun tilgjengelig i Mac-appen'); return; }
		henter = true;
		henterRad = it.id;
		try {
			// biblioteket først — men kun ved tittelempar; salmenummer går rett
			// til salmedatabasen (entydig)
			if (String(it.salmeNr ?? '').trim() === '' && String(it.salmeTittel ?? '').trim() !== '') {
				const rad = await bibSalmerad(it.salmeTittel);
				if (rad) {
					fyllFraBibliotek(it, rad);
					markDirty();
					toast.success('Hentet «' + (it.salmeTittel || it.heading) + '» fra biblioteket');
					return;
				}
			}
			const r = await window.liturgi.salmeHent({
				nr: String(it.salmeNr ?? '').trim(),
				tittel: String(it.salmeTittel ?? '').trim(),
				dato: o.date ?? '',
				navn: o.liturgiType === 'gravferd' ? 'Gravferd' : o.liturgiType === 'vigsel' ? 'Vigsel' : 'Gudstjeneste'
			});
			if (!r?.ok) {
				toast.error(r?.error === 'Ikke konfigurert' ? 'Registrer bruker for gudstjeneste.no i Innstillinger' : (r?.error ?? 'Klarte ikke hente salmen'));
				return;
			}
			it.salmeTittel = it.salmeTittel || (r.tittel ?? '');
			if (!String(it.salmeNr ?? '').trim() && r.nr) it.salmeNr = r.nr;
			it.salmeKilde = 'salmedb';
			const d = salmeAlts(formaterSalme(r.tekst));
			it.text = d.text;
			if (d.alts.length > 1) {
				it.alts = d.alts;
				// forvalg: Bokmål når den finnes (flerspråklige NOS13-salmer)
				const bok = d.alts.findIndex((a) => /^bokmål$/i.test(a.label));
				it.selAlt = bok !== -1 ? bok : 0;
			}
			markDirty();
			// still lagre til fil umiddelbart (autolagringen kommer ellers først
			// etter 2 s) — salmetekstene skal aldri være 'ikke hentet' ved neste åpning
			if (o?.filePath) saveCurrentToDisk(true);
			toast.success('Hentet «' + r.tittel + '»');
		} finally {
			henter = false;
			henterRad = '';
		}
	}

	/** Hent alle rader som mangler tekst i ÉN registrering (flere verk samtidig). */
	async function hentAlle() {
		if (henter) return;
		const rene = salmer.filter(({ it }) => manglerTekst(it) && (String(it.salmeNr ?? '').trim() || String(it.salmeTittel ?? '').trim()));
		if (!rene.length) { toast.info('Ingen salmer mangler tekst'); return; }
		// biblioteket først for rader uten salmenummer (tittelempar); resten går
		// i én batch til salmedatabasen (nr = entydig → salmedb som før)
		const fraBib = [];
		const tilDb = [];
		for (const rad of rene) {
			if (String(rad.it.salmeNr ?? '').trim() === '' && String(rad.it.salmeTittel ?? '').trim() !== '') {
				const b = await bibSalmerad(rad.it.salmeTittel);
				if (b) { fraBib.push([rad, b]); continue; }
			}
			tilDb.push(rad);
		}
		for (const [rad, b] of fraBib) fyllFraBibliotek(rad.it, b);
		if (fraBib.length) {
			markDirty();
			toast.success(fraBib.length + ' hentet fra biblioteket');
		}
		if (!tilDb.length) return;
		if (!window.liturgi?.salmeHentFlere) {
			if (fraBib.length) return;
			toast.error('Salmedatabasen er kun tilgjengelig i Mac-appen');
			return;
		}
		henter = true;
		ventende = tilDb.map(({ it }) => it.id);
		ferdigMelding = '';
		try {
			const r = await window.liturgi.salmeHentFlere({
				dato: o.date ?? '',
				navn: o.liturgiType === 'gravferd' ? 'Gravferd' : o.liturgiType === 'vigsel' ? 'Vigsel' : 'Gudstjeneste',
				salmer: tilDb.map(({ it }) => ({
					key: it.id,
					nr: String(it.salmeNr ?? '').trim(),
					tittel: String(it.salmeTittel ?? '').trim()
				}))
			});
			if (!r?.ok) {
				toast.error(r?.error === 'Ikke konfigurert' ? 'Registrer bruker for gudstjeneste.no i Innstillinger' : (r?.error ?? 'Klarte ikke hente salmene'));
				return;
			}
			let antall = 0;
			const feil = [];
			for (const res of (r.resultater ?? [])) {
				const rad = salmer.find(({ it }) => it.id === res.key);
				if (!rad) continue;
				if (res.ok) {
					rad.it.salmeTittel = rad.it.salmeTittel || (res.tittel ?? '');
					// tittelsøk: fyll inn salmenummeret fra treffet
					if (!String(rad.it.salmeNr ?? '').trim() && res.nr) rad.it.salmeNr = res.nr;
					const d = salmeAlts(formaterSalme(res.tekst));
					rad.it.text = d.text;
					if (d.alts.length > 1) {
						rad.it.alts = d.alts;
						const bok = d.alts.findIndex((a) => /^bokmål$/i.test(a.label));
						rad.it.selAlt = bok !== -1 ? bok : 0;
					}
					antall++;
				} else {
					feil.push((rad.it.heading || '') + ': ' + (res.error ?? 'ukjent feil'));
				}
			}
			if (antall) {
				markDirty();
				// still lagre til fil umiddelbart (se hent-én over)
				if (o?.filePath) saveCurrentToDisk(true);
			}
			ferdigMelding = feil.length ? `Hentet ${antall} — feil: ${feil.join('; ')}` : `Hentet ${antall} ${antall === 1 ? 'salme' : 'salmer'}`;
			if (feil.length) toast.warning(ferdigMelding);
			else toast.success(ferdigMelding);
		} finally {
			henter = false;
			ventende = [];
		}
	}
</script>

<div id="salmer-modul">
	<header class="sal-overhode">
		<div class="sal-tittel">
			<h2>Salmeoversikt</h2>
			<span class="sal-under">{o?.name ?? ''}{o?.date ? ' · ' + o.date : ''}</span>
		</div>
		<div class="sal-handlinger">
			{#if ferdigMelding}<span class="sal-ferdig">{ferdigMelding}</span>{/if}
			{#if salmeKlar}<button class="wide sal-hent-alle" onclick={hentAlle} disabled={henter}
				title="Søker og registrerer alle salmer som mangler tekst i én registrering hos gudstjeneste.no">
				{#if henter}{@html mdi('loading', 15)} Henter …{:else}{@html mdi('cloud-download', 15)} Hent alle ({salmer.filter(({ it }) => manglerTekst(it) && (String(it.salmeNr ?? '').trim() || String(it.salmeTittel ?? '').trim())).length}){/if}
			</button>{/if}
		</div>
	</header>

	{#if salmer.length === 0}
		<p class="sal-tom">Gudstjenesten har ingen salmeledd. Legg til et ledd og skift typen til «Salme», eller opprett salmeleddene her.</p>
	{:else}
		<div class="sal-liste">
			{#each salmer as { si, ii, it } (it.id)}
				<div class="sal-rad" class:hentes={venterRad(it.id)} class:av={it.enabled === false}>
					<div class="sal-rad-hode">
						<span class="item-eyebrow">{it.heading || 'Salme'}</span>
						{#if it.salmeKilde && !manglerTekst(it)}
							{@const kildeIkon = it.salmeKilde === 'bibliotek' ? 'folder-outline' : 'database-outline'}
							{@const kildeTekst = it.salmeKilde === 'bibliotek' ? 'biblioteket' : 'salmedatabasen'}
							<span class="sal-kilde-badge" title={it.salmeKilde === 'bibliotek' ? 'Teksten er hentet fra biblioteket («Salmer og sanger»)' : 'Teksten er hentet fra gudstjeneste.no salmedatabase'}>{@html mdi(kildeIkon, 12)} {kildeTekst}</span>
						{/if}
						{#if it.enabled === false}<span class="sal-status av">ikke med i gudstjenesten</span>
						{:else if !manglerTekst(it)}<span class="sal-status ok">tekst hentet</span>
						{:else}<span class="sal-status tom">mangler tekst</span>{/if}
					</div>
					<div class="sal-rad-felt">
						<input class="nr" placeholder="Nr" spellcheck="false" bind:value={it.salmeNr} onchange={markDirty} />
						<input class="tittel" placeholder="Salmens tittel" spellcheck="false" bind:value={it.salmeTittel} onchange={markDirty} />
						{#if salmeKlar}<button class="sal-hent-rad" class:venter={venterRad(it.id)} onclick={() => hentEn(it)} disabled={henter}
							title="Søk opp og hent denne salmen (eget verksbruk registreres)">
							{#if venterRad(it.id)}{@html mdi('loading', 14)} Henter …{:else}{@html mdi('cloud-download', 14)} Hent{/if}
						</button>{/if}
					</div>
				</div>
			{/each}
		</div>
		<p class="sal-notis">«Hent alle» søker og registrerer salmer som mangler tekst i én samlet registrering (dato og gudstjenestetype fra gudstjenesten). Rader med tekst fra før hentes bare enkeltvis.</p>
	{/if}
</div>
