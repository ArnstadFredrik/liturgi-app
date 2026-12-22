<script>
	import { datoTekst } from '$lib/lit.js';
	import { app, markDirty, applyKirkeaar } from '$lib/store.svelte.js';
	import { overforing } from '$lib/vedlegg-overforing.svelte.js';
	import { kopiStatus } from '$lib/kopi-status.js';
	const kopi = $derived(kopiStatus(app.current));

	/** Foreldreløs-sjekk: peker noen vedleggsreferanser på filer som ikke finnes?
	 *  SKRIV ALDRI state som leses av samme effekt (frys-fella) — skriv bare
	 *  'mangler' som ingen del av effekten leser. */
	let mangler = $state([]);
	$effect(() => {
		const o = app.current;
		const filer = [];
		for (const sec of (o?.sections ?? [])) for (const it of (sec.items ?? [])) for (const v of (it.vedlegg ?? [])) if (v.fil) filer.push(v.fil);
		if (!filer.length || !window.liturgi?.vedleggManglende) { mangler = []; return; }
		Promise.resolve().then(async () => {
			try {
				const r = await window.liturgi.vedleggManglende(o?.filePath ?? '', filer);
				mangler = (r?.ok && Array.isArray(r.mangler)) ? r.mangler : [];
			} catch { mangler = []; }
		});
	});
	import { oppdaterPrefasjoner } from '$lib/prefasjon.js';
	import { saveCurrent, saveCurrentToFile, lukkRedigering, erOriginalMal } from '$lib/fileio.svelte.js';
	import { lagreTilProsjekt, redigerSeedForhåndsvisning } from '$lib/malverktoy.svelte.js';
	import { BUILTIN_TEMPLATES } from '$lib/data.js';
	import { valgModal, kirkeaarListeModal, maalformModal } from '$lib/modal.svelte.js';
	import { lookupKirkeaar, hentTekster, lesTeksterCache } from '$lib/kirkeaar.js';
	import { mdi } from '$lib/mdi.js';
	import { målformLabel, malFormFor } from '$lib/maltyper.js';
	import { toast } from 'svelte-sonner';
	import { estimerTid } from '$lib/tidsestimat.js';
	import RollTall from '$lib/RollTall.svelte';

	const o = $derived(app.current);
	// Estimert varighet: innholdsbasert (strofer, ordtelling, tomme ledd) — kalibrert
	// mot reelle gudstjenester; tomme salmer/tale/lesninger gir advarsler.
	const tidEst = $derived(app.kind === 'service' && o ? estimerTid(o) : null);

	/** Del-gruppe-statistikk: gruppene som finnes i dokumentet + antall
	 *  avsnitt i hver. «Standard» = avsnitt uten delGruppe. Vis bare når
	 *  dokumentet bruker del-grupper (gravferd og brukermaler med markering). */
	const delGruppeStats = $derived.by(() => {
		const secs = o?.sections ?? [];
		if (!secs.length) return [];
		const grupper = app.kind === 'template'
			? (o?.delGrupper ?? [])
			: (app.templates.find((t) => t.id === o?.templateId)?.delGrupper ?? []);
		const brukt = secs.some((s) => s.delGruppe);
		if (!brukt && !grupper.length) return [];
		const ut = grupper.map((g) => ({ navn: g[0].toUpperCase() + g.slice(1), antall: secs.filter((s) => s.delGruppe === g).length }));
		const standard = secs.filter((s) => !s.delGruppe).length;
		if (standard || !grupper.length) ut.push({ navn: 'Standard', antall: standard });
		return ut;
	});

	function onSave() {
		if (app.current?.__devMal) { lagreTilProsjekt(); return; } // ⌘S på dev-mal → «Lagre til prosjektet»
		saveCurrent();
	}

	function onLagreTilProsjekt() { lagreTilProsjekt(); }

	/** NATIV høyremeny for TOC-panelet/DokInsp (macOS Menu.popup).
	 *  Punktene kjøres via kjorMenyId — samme rute som menylinjen. */
	function natMeny(e) {
		e.preventDefault();
		if (!window.liturgi?.visNatMeny) return;
		const punkter = [];
		if (app.kind === 'service') {
			punkter.push({ id: 'lagre', label: 'Lagre', enabled: true });
			punkter.push({ id: 'lagre-som', label: 'Lagre som …' });
			punkter.push({ id: 'lagre-som-mal', label: 'Lagre som mal' });
			punkter.push('sep');
			punkter.push({ id: 'salmeoversikt', label: 'Salmeoversikt …' });
		punkter.push({ id: 'eksport', label: 'Eksport …' });
			if (o?.filePath) punkter.push({ id: 'apne-mappe', label: 'Åpne mappe' });
		} else if (o?.__devMal) {
			punkter.push({ id: 'lagre', label: 'Lagre til prosjektet' });
			punkter.push({ id: 'lagre-som-kopi', label: 'Lagre som kopi' });
		} else {
			punkter.push({ id: erOriginalMal(o) ? 'lagre-som-kopi' : 'lagre', label: erOriginalMal(o) ? 'Lagre som kopi' : 'Lagre' });
			punkter.push({ id: 'lagre-som', label: 'Lagre som …' });
		}
		punkter.push('sep');
		punkter.push({ id: 'lukk-dok', label: 'Lukk dokument' });
		window.liturgi.visNatMeny(punkter);
	}

	function tilEksport() { app.visning = 'eksport'; }
	function tilSalmer() { app.visning = 'salmer'; }

	/** Sjekk ved datoendring: gi beskjed hvis kirkeårsdagen endres. */
	function onDatoEndret() {
		markDirty();
		const k = lookupKirkeaar(o.date);
		// Prefasjonen følger dato/kirkeårsdag automatisk (brukerkrav des 2026;
		// gjelder kun prefasjon — bønn/bibeltekster spør brukeren om under)
		if (k) {
			const pref = oppdaterPrefasjoner(o, k);
			if (pref.valgte.length) { markDirty(); toast.info('Prefasjon valgt for «' + pref.valgte[0] + '»'); }
		}
		if (!k || k.name === o.kirkeaar?.name) return;
		valgModal(
			'Kirkeårsdagen er endret',
			`Datoen peker nå på «${k.name}», men gudstjenesten har innhold fra «${o.kirkeaar?.name ?? 'ingen dag'}». Vil du oppdatere dagens bønn og bibeltekstene?`,
			'Oppdater', 'Behold innholdet',
			() => oppdaterInnhold(k)
		);
	}

	async function oppdaterInnhold(k) {
		try {
			const tekster = await hentTekster(k.day, await lesTeksterCache(), k.series);
			applyKirkeaar(o, k, tekster);
			o.kirkeaar = { name: k.name, color: k.color, periodInfo: k.periodInfo, series: k.series };
			markDirty();
			toast.success('Gudstjenesten er oppdatert til «' + k.name + '»');
			const prefValg = oppdaterPrefasjoner(o, k);
			if (prefValg.valgte.length) toast.info('Prefasjon valgt for «' + prefValg.valgte[0] + '»');
		} catch (e) {
			toast.error('Klarte ikke oppdatere: ' + (e?.message ?? e));
		}
	}

	/** Manuelt kirkeårsdag-valg. */
	function velgKirkeaarManuelt() {
		kirkeaarListeModal(o.date, (k) => {
			if (!k) return;
			if (k.name === o.kirkeaar?.name) return;
			o.kirkeaar = { name: k.name, color: k.color, periodInfo: k.periodInfo, series: k.series };
			// prefasjonen følger manuell kirkeårsdag (brukerkrav des 2026)
			const pref = oppdaterPrefasjoner(o, k);
			if (pref.valgte.length) toast.info('Prefasjon valgt for «' + pref.valgte[0] + '»');
			markDirty();
			valgModal(
				'Kirkeårsdag endret manuelt',
				`Gudstjenesten peker nå på «${k.name}». Vil du oppdatere dagens bønn og bibeltekstene?`,
				'Oppdater', 'Behold innholdet',
				() => oppdaterInnhold(k)
			);
		});
	}
</script>

<div class="insp-gruppe" role="presentation" oncontextmenu={natMeny}>
	<div class="sidehead">{app.kind === 'template' ? 'Mal' : 'Gudstjeneste'}</div>
	{#if overforing.aktive.length}
		<div class="insp-ved-overforing" title="Vedleggsfiler kopieres i bakgrunnen — filene er ikke fullstendige før indikatoren forsvinner">
			{@html mdi('loading', 15)} Kopierer vedlegg ({overforing.aktive.length}) …
		</div>
	{/if}
	{#if kopi}
		<div class="insp-kopi" title="Dynamisk innhold er ikke oppdatert automatisk">
			<span class="insp-kopi-tittel">{@html mdi('content-copy', 15)} Kopiert fra {kopi.dato ?? 'ukjent dato'}{kopi.kirkeaar ? ' · ' + kopi.kirkeaar : ''}</span>
			<p>Dynamisk innhold er ikke oppdatert automatisk. Utdaterte ledd:</p>
			<ul>
				{#each kopi.bibelLedd as navn (navn)}<li>Bibeltekst: {navn}</li>{/each}
				{#each kopi.bonnLedd as navn (navn)}<li>Dagens bønn: {navn}</li>{/each}
			</ul>
			<p class="insp-kopi-hint">Hent på nytt i kommandosenteret (⌘K): «Hent bibeltekster på nytt» / «Hent dagens bønn på nytt».</p>
		</div>
	{/if}
	{#if app.kind === 'service'}
		<div class="insp-rad">
			<input type="date" bind:value={o.date} onchange={onDatoEndret} />
			{#if datoTekst(o.date)}<span class="dato-tekst">{datoTekst(o.date)}</span>{/if}
		</div>
	{/if}
	{#if mangler.length}
		<div class="insp-ved-mangler" title="Vedleggsfilene finnes ikke ved siden av .liturgi-fila — ble fila flyttet uten «vedlegg»-mappen? Bruk «Flytt gudstjenesten» i kommandosenteret når du flytter.">
			{@html mdi('alert-outline', 15)} {mangler.length} vedlegg finnes ikke på disk
		</div>
	{/if}
	<div class="insp-info">
		{#if app.kind === 'service'}
			<span class="insp-linje">Basert på mal: {o.templateName ?? '—'}</span>
			<button class="link-btn insp-linje" onclick={velgKirkeaarManuelt} title="Velg kirkeårsdag manuelt">{@html mdi('calendar-edit')} {o.kirkeaar ? 'endre kirkeårsdag' : 'velg kirkeårsdag'}</button>
			{#if o.kirkeaar}<span class="insp-linje">{o.kirkeaar.name}{#if o.kirkeaar.color}&nbsp;({o.kirkeaar.color}){/if}</span>{/if}
			{#if app.dirty}<span class="dirty insp-linje">• ulagrede endringer</span>{/if}
		{:else if o?.__devMal}
			<span class="insp-linje">Original i prosjektet — endringene skrives til <code>src/lib/data.js</code> og seed-filen ved «Lagre til prosjektet».</span>
			<div class="insp-rad insp-avpaa-rad">
				<span class="avpaa-tekst">Målform</span>
				<button class="link-btn insp-linje" title="Velg eller legg til målform" onclick={() => maalformModal(o)}>
					{@html mdi('pencil')} {målformLabel(malFormFor(o))} — endre …
				</button>
			</div>
			{#if app.dirty}<span class="dirty insp-linje">• ulagrede endringer</span>{/if}
		{:else}
			<span class="insp-linje">Lokal mal (grunnordning)</span>
			<div class="insp-rad insp-avpaa-rad">
				<span class="avpaa-tekst">Målform</span>
				<button class="link-btn insp-linje" title="Velg eller legg til målform" onclick={() => maalformModal(o)}>
					{@html mdi('pencil')} {målformLabel(malFormFor(o))} — endre …
				</button>
			</div>
			<div class="insp-rad insp-avpaa-rad">
				<button type="button" class="avpaa" role="checkbox" aria-checked={o?.kanGudstjeneste !== false} title="Kan malen brukes til å opprette gudstjenester?" onclick={() => { if (o) { o.kanGudstjeneste = o.kanGudstjeneste === false; markDirty(); } }}>
					<span class="avpaa-tekst">Kan brukes til gudstjenester</span>
					<span class="avpaa-bryter" aria-hidden="true"><span class="avpaa-klump"></span></span>
				</button>
			</div>
			{#if app.dirty}<span class="dirty insp-linje">• ulagrede endringer</span>{/if}
		{/if}
	</div>
	{#if app.kind === 'service' && tidEst}
		<div class="insp-tid">
			<span class="insp-tid-tall">{@html mdi('clock-outline', 15)} ≈ <RollTall verdi={tidEst.min} /> min</span>
			<span class="insp-tid-etikett">estimert varighet</span>
			{#each tidEst.advarsler as a (a)}
				<span class="insp-tid-advar">{@html mdi('alert-outline', 12)} {a}</span>
			{/each}
		</div>
	{/if}
</div>

{#if app.kind === 'template' && delGruppeStats.length}
	<hr class="side-skiller insp-skiller" />
	<div class="insp-gruppe">
		<div class="sidehead">Del-grupper</div>
		{#each delGruppeStats as st (st.navn)}
			<div class="insp-rad insp-linje del-stat"><span>{st.navn}</span><span class="del-antall">{st.antall} avsnitt</span></div>
		{/each}
	</div>
{/if}

<hr class="side-skiller insp-skiller" />

<div class="insp-gruppe insp-bunn">
	<div class="insp-knapper">
		{#if app.kind === 'template'}
			{#if o?.__devMal}
				<button class="wide primary" onclick={onLagreTilProsjekt} title="Skriv originalen tilbake til src/lib/data.js og seed-filen">{@html mdi('content-save', 17)} Lagre til prosjektet</button>
			{:else if o?.__låst}
				<button class="wide primary" onclick={() => redigerSeedForhåndsvisning(o)} title="Åpner direkte i redigering; lagres til prosjektet med «Lagre til prosjektet»">{@html mdi('pencil', 17)} Rediger seed</button>
			{/if}
		{:else}
			<button class="wide" onclick={onSave} title="Lagre">{@html mdi('content-save', 17)} Lagre</button>
			<button class="wide" onclick={() => saveCurrentToFile()} title="Lagre som ny fil på disk">{@html mdi('lagre-som', 17)} Lagre som …</button>
		{/if}
		{#if app.kind === 'service'}
			<button class="wide" onclick={tilSalmer} title="Salmeoversikt — fyll inn og hent alle salmetekstene samlet">{@html mdi('library', 16)} Salmer …</button>
			<button class="wide" onclick={tilEksport} title="Eksport med profiler (Word, PowerPoint, PDF)">{@html mdi('download', 16)} Eksport …</button>
		{/if}
		<button class="wide" onclick={lukkRedigering} title="Lukk">{@html mdi('close')} Lukk</button>
	</div>
</div>
