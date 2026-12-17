<script>
	/** Eksportoversikt: alle ledd i en tabell, kolonner per profil, tilstand
	 *  per celle (alt / kun overskrift / borte). Klikk sykler tilstanden,
	 *  høyreklikk setter «følger standard». Samme kilde som Eksport-modulen
	 *  (eksport-valg.js), så endringene slår gjennom i forhåndsvisningen. */
	import { app, markDirty } from '$lib/store.svelte.js';
	import ModulTopp from '$lib/ModulTopp.svelte';
	import { kodeFor, lesKode, skrivKode, nesteKode } from '$lib/eksport-valg.js';
	import { mdi } from '$lib/mdi.js';

	let { faner = [], aktiv = '' } = $props();
	const o = $derived(app.current);
	const INNBYGGET = ['Prest', 'Medarbeider', 'Menighet', 'Skjerm'];
	let egneProfiler = $state([]);
	let avvik = $state(false);
	const profiler = $derived([...INNBYGGET, ...egneProfiler]);
	const profilerVis = $derived(profiler.filter((p) => !(o?.eksProfilerAv ?? {})[p]));

	$effect(() => {
		// NB: dbGet er ASYNKRON (Promise) — en sync tildeling ga Promise i $state
		// og krasjet [...egneProfiler]-spreaden (app-fryste). Mønsteret = Eksport: .then().
		try {
			const pr = window?.liturgi?.dbGet?.('eksportProfiler');
			pr?.then?.((r) => { egneProfiler = Array.isArray(r) ? r : []; });
		} catch { /* nettvisning */ }
	});

	/** Valgsettet for profilen — Skjerm deler utvalg med Menighet (samme
	 *  merge som Eksport-modulens lesValg), ellers egne verdier. */
	function valgSett(p) {
		if (p !== 'Skjerm') return o?.eksportValg?.[p];
		const egen = o?.eksportValg?.Skjerm;
		const delt = o?.eksportValg?.Menighet;
		if (!egen) return delt;
		if (!delt) return egen;
		const ut = { ...egen };
		for (const k of Object.keys(delt)) {
			// samme merge-monster som Eksport-modulens lesValg (slot-nøkler "sec:item")
			if (/^\d+:\d+$/.test(k) && ut[k] === undefined) ut[k] = delt[k];
		}
		return ut;
	}
	const ekspl = (p, it) => lesKode(valgSett(p), it) !== undefined;

	function sykle(p, it) {
		const lagret = { ...(valgSett(p) ?? {}) };
		const k = kodeFor(lagret, p, it);
		skrivKode(lagret, it, nesteKode(k));
		o.eksportValg = { ...(o?.eksportValg ?? {}), [p]: lagret };
		markDirty();
	}
	function foelgStandard(p, it) {
		const lagret = { ...(valgSett(p) ?? {}) };
		skrivKode(lagret, it, 'standard');
		o.eksportValg = { ...(o?.eksportValg ?? {}), [p]: lagret };
		markDirty();
	}

	/** runde 6-oppfølging: dele-valgene fra leddoversikten kan nå også
	 *  styres her — innledning (:i), avslutning (:a), bibelref (:br) og
	 *  vedlegg (:ved), per profil. Samme nøkler som Eksport-modulen leser. */
	const erBibelTekst = (it) => [it.text, ...(it.alts || []).map((a) => a.text)].some((t) => t && /^BIBELREF \|/m.test(t));
	function lesDel(p, it, nk, def) {
		const v = valgSett(p)?.[(it.id ?? '') + ':' + nk];
		return v !== undefined ? v : def;
	}
	function settDel(p, it, nk, v) {
		const lagret = { ...(valgSett(p) ?? {}) };
		lagret[(it.id ?? '') + ':' + nk] = v;
		o.eksportValg = { ...(o?.eksportValg ?? {}), [p]: lagret };
		markDirty();
	}
	function deler(p, it) {
		const ut = [];
		if (it.introAlts?.length) ut.push({ nk: 'i', merke: 'I', navn: 'Innledning', med: lesDel(p, it, 'i', true) });
		if (it.avslutningAlts?.length) ut.push({ nk: 'a', merke: 'A', navn: 'Avslutning', med: lesDel(p, it, 'a', true) });
		if (erBibelTekst(it)) ut.push({ nk: 'br', merke: 'BR', navn: 'Bibelreferanse i stedet for hele teksten', med: lesDel(p, it, 'br', p === 'Menighet') });
		if ((it.vedlegg ?? []).length) ut.push({ nk: 'ved', merke: 'V', navn: 'Vedlegg', med: lesDel(p, it, 'ved', true) });
		return ut;
	}

	function navn(it) {
		let n = it.heading || it.type;
		if (it.type === 'salme' && (it.salmeNr || it.salmeTittel)) n += (n ? ': ' : '') + [it.salmeNr, it.salmeTittel].filter(Boolean).join(' ');
		return n;
	}

	function tilstandIkon(p, it) {
		const k = it.enabled === false ? 'borte' : kodeFor(valgSett(p), p, it);
		if (k === 'alt') return mdi('check');
		if (k === 'hode') return mdi('format-title');
		return mdi('minus');
	}
	function celletittel(p, it) {
		if (it.enabled === false) return p + ': fjernet fra gudstjenesten';
		const k = kodeFor(valgSett(p), p, it);
		const teksten = k === 'alt' ? 'alt med' : k === 'hode' ? 'kun overskrift' : 'helt borte';
		return p + ': ' + teksten + (ekspl(p, it) ? ' (egne valg)' : ' (standard)') + ' — klikk: endre · høyreklikk: følger standarden';
	}
	function teller(p) {
		let alt = 0, hode = 0, borte = 0;
		for (const sec of o?.sections ?? []) for (const it of sec.items ?? []) {
			const k = it.enabled === false ? 'borte' : kodeFor(valgSett(p), p, it);
			if (k === 'alt') alt++;
			else if (k === 'hode') hode++;
			else borte++;
		}
		return alt + ' / ' + hode + ' / ' + borte;
	}
	function harAvvik(it) {
		let k = null;
		for (const p of profilerVis) {
			const n = it.enabled === false ? 'borte' : kodeFor(valgSett(p), p, it);
			if (k === null) k = n;
			else if (k !== n) return true;
		}
		return false;
	}
</script>

<div id="eksoversikt">
	<!-- runde 6-oppfolging: pill-fanene (modulens undersider) ligger her i
		hodet — +page rendrer ikke egen ModulTopp for eksoversikt (dobbel
		fast header skjulte pillene) -->
	<ModulTopp tittel="Eksportoversikt" faner={faner} aktiv={aktiv} under>
		<span class="eo-hint">Klikk = endre utvalg · høyreklikk = følger standard · I / A / BR / V = innledning / avslutning / bibelref / vedlegg — klikk på merket for å slå det av/på</span>
		<label class="eo-avv"><input type="checkbox" bind:checked={avvik} /> Fremhev avvik</label>
	</ModulTopp>
	<div class="eo-body">
		{#if !o}
			<p class="eo-tom">Åpne en gudstjeneste for å se utvalget.</p>
		{:else}
			<div class="eo-tabell" style="--eo-k: {Math.max(profilerVis.length, 1)}">
				<div class="eo-hoved eo-hode">
					<span class="eo-navn">Ledd</span>
					{#each profilerVis as p (p)}
						<span class="eo-profil">{p}<span class="eo-tell">{teller(p)}</span></span>
					{/each}
				</div>
				{#each o.sections as sec, si (si)}
					<div class="eo-seksjon">{sec.title}</div>
					{#each sec.items as it, ii (si + ':' + ii)}
						<div class="eo-hoved eo-rad" class:fjernet={it.enabled === false}
							class:avv={avvik && harAvvik(it)}>
							<span class="eo-navn">{navn(it)}{it.enabled === false ? ' (fjernet)' : ''}</span>
							{#each profilerVis as p (p)}
								<button type="button" class="eo-celle k-{it.enabled === false ? 'borte' : kodeFor(valgSett(p), p, it)}"
									class:std={!ekspl(p, it) && it.enabled !== false}
									title={celletittel(p, it)}
									onclick={() => sykle(p, it)}
									oncontextmenu={(e) => { e.preventDefault(); foelgStandard(p, it); }}>
									{@html tilstandIkon(p, it)}
									{#if it.enabled !== false}
										<span class="eo-deler">
											{#each deler(p, it) as d (d.nk)}
												<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
											<span class="eo-del" class:av={!d.med} role="button" tabindex="-1"
													title={p + ': ' + d.navn + (d.med ? ' — med (klikk for å ta bort)' : ' — borte (klikk for å ta med)')}
													onclick={(e) => { e.stopPropagation(); settDel(p, it, d.nk, !d.med); }}>{d.merke}</span>
											{/each}
										</span>
									{/if}
								</button>
							{/each}
						</div>
					{/each}
				{/each}
			</div>
		{/if}
	</div>
</div>
