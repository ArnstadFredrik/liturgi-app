<script>
	/** Modulfaner — fane-stripe for undermoduler.
	 *  Runde 6 + oppfølging (22.12): pill-navigasjon i ALLE varianter
	 *  (mobil, web og Electron) — samme komponent gjenbrukes overalt
	 *  (brukerkrav: «lag en komponent av pill-navigasjonen og gjenbruk
	 *  den»). Den tidligere ui-sdk Tabs-greinen (fb-visning-velger-
	 *  segmentene) er borte. Panelene ('modul-faner') rendres av
	 *  forelderen. */
	let { faner = [], aktiv = '' } = $props(); // [{ id, navn, velg }]

	// rapporter headerens høyde som CSS-variabel så #main og modulinnholdet
	// alltid starter UNDER den (også på to linjer)
	let toppEl = $state(null);
	$effect(() => {
		if (!toppEl) return;
		const sett = () => document.documentElement.style.setProperty('--nav-h', toppEl.offsetHeight + 'px');
		sett();
		const ro = new ResizeObserver(sett);
		ro.observe(toppEl);
		return () => ro.disconnect();
	});

	let stripEl = $state(null);
	let ommaal = $state(0);
	let pil = $state({ x: 0, b: 0 });
	// rekalkuler ved rotasjon/vindusendring (resize-fallbacken i mobil.svelte.js)
	$effect(() => {
		const h = () => (ommaal += 1);
		window.addEventListener('resize', h);
		return () => window.removeEventListener('resize', h);
	});
	$effect(() => {
		aktiv; ommaal;
		// mål den aktive pillen direkte i DOM-en (bind:this i {#each} er
		// upålitelig i rekkefølgen ved mount)
		const el = stripEl?.querySelector('.pill-aktiv');
		if (!el || !stripEl) return;
		const gutt = el.getBoundingClientRect();
		const strip = stripEl.getBoundingClientRect();
		pil = { x: gutt.left - strip.left + stripEl.scrollLeft, b: gutt.width };
	});
</script>

<nav class="mod-faner">
	<div class="pill-nav" bind:this={stripEl}>
		<span class="pill-ind" style="transform: translateX({pil.x}px); width: {pil.b}px;" aria-hidden="true"></span>
		{#each faner as f (f.id)}
			<button type="button" class="pill" class:pill-aktiv={aktiv === f.id}
				onclick={() => f.velg?.()}>{f.navn}</button>
		{/each}
	</div>
</nav>
