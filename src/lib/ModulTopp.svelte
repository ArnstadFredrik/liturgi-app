<script>
	/** Gjenbrukbar modul-header — samme uttrykk i alle undermoduler.
	 *
	 *  Props:
	 *   - tittel (påkrevd): modulens navn
	 *   - faner / aktiv: valgfri fane-stripe (Modulfaner) til høyre for tittelen
	 *   - klebet (valgfri): bind fra modulens rullespalte; gir den kompakte
	 *     varianten (padding 8px, bakgrunn + hairline) som #main.main-scrollt
	 *     gir hovedredigeringen.
	 *   - under (valgfri): sekundær header UNDER den sticky navigasjonen —
	 *     ruller med innholdet og legger seg aldri over fanenavigasjonen.
	 *   - children (snippet): dag-spesifikt innhold (undertittel, knapper). */
	import Modulfaner from '$lib/Modulfaner.svelte';

	let { tittel = '', faner = [], aktiv = '', klebet = false, under = false, children } = $props();

	// runde 6-oppfølging: rapporter headerens høyde som CSS-variabel så
	// #main og modulinnholdet alltid starter UNDER den (også på to linjer)
	let toppEl = $state(null);
	$effect(() => {
		if (!toppEl) return;
		const sett = () => document.documentElement.style.setProperty('--nav-h', toppEl.offsetHeight + 'px');
		sett();
		const ro = new ResizeObserver(sett);
		ro.observe(toppEl);
		ro.disconnect();
		// fjern hoeyden nar headeren forsvinner (hjem har ingen header)
		document.documentElement.style.removeProperty('--nav-h');
	});
</script>

<header class="modul-topp" bind:this={toppEl} class:klebet class:under>
	<span class="modul-tittel">{tittel}</span>
	{#if faner.length}
		<Modulfaner faner={faner} aktiv={aktiv} />
	{/if}
	{#if children}
		{@render children()}
	{/if}
</header>
