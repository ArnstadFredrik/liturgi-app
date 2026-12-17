<script>
	import { Tabs, TabsList, TabsTab } from '@ui-sdk/svelte/tabs';
	import { mobil } from './mobil.svelte.js';

	// runde 6-oppfølging: pill-navigasjonen brukes også i Electron-appen
	// (bedre oversikt + gli-animasjon), ikke bare i smale/mobile visninger
	const isElectron = typeof window !== 'undefined' && !!window.liturgi?.isElectron;
	const brukPill = $derived(mobil.er || isElectron);

	/** Felles fane-stripe for undermoduler. Bygget på ui-sdk Tabs:
	 *  piltaster, roving tabindex og aria-selected kommer gratis.
	 *  Panelene ('modul-faner') rendres av forelderen.
	 *  På mobil: pill-navigasjon med glidende indikator (runde 6,
	 *  oppfølging): pillen morfer mellom valgene ved veksling. */
	let { faner = [], aktiv = '' } = $props(); // [{ id, navn, velg }]

	let stripEl = $state(null);
	let ommaal = $state(0);
	let pil = $state({ x: 0, b: 0 });
	// rekalkuler ved rotasjon/vindusendring (resize-fallbacken i mobil.svelte.js)
	$effect(() => {
		if (!brukPill) return;
		const h = () => (ommaal += 1);
		window.addEventListener('resize', h);
		return () => window.removeEventListener('resize', h);
	});
	$effect(() => {
		aktiv; ommaal;
		if (!mobil.er) return;
		// mål den aktive pillen direkte i DOM-en (bind:this i {#each} er
		// upålitelig i rekkefølgen ved mount)
		const el = stripEl?.querySelector('.pill-aktiv');
		if (!el) return;
		const gutt = el.getBoundingClientRect();
		const strip = stripEl.getBoundingClientRect();
		pil = { x: gutt.left - strip.left + stripEl.scrollLeft, b: gutt.width };
	});
</script>

{#if brukPill}
	<nav class="mod-faner">
		<div class="pill-nav" bind:this={stripEl}>
			<span class="pill-ind" style="transform: translateX({pil.x}px); width: {pil.b}px;" aria-hidden="true"></span>
			{#each faner as f (f.id)}
				<button type="button" class="pill" class:pill-aktiv={aktiv === f.id}
					onclick={() => f.velg?.()}>{f.navn}</button>
			{/each}
		</div>
	</nav>
{:else}
	<nav class="mod-faner">
		<Tabs value={aktiv} onValueChange={(v) => faner.find((f) => f.id === v)?.velg?.()}>
			<TabsList class="fb-visning-velger" aria-label="Moduler">
				{#each faner as f (f.id)}
					<TabsTab value={f.id} class={aktiv === f.id ? 'sel' : ''}>{f.navn}</TabsTab>
				{/each}
			</TabsList>
		</Tabs>
	</nav>
{/if}
