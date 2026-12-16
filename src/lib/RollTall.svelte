<script>
	/** Fase 6 (docs/animasjoner-planen): rollende siffer — tallet ruller til
	 *  ny verdi i stedet for å byttes ut (tidsestimatet i DokInsp).
	 *  Reduced motion dekkes av den globale media-blokken i app.css
	 *  (transition-duration → 0.01ms), så ingen JS-vakt her. */
	import { sifferKolonner, SIFFER_REKKE } from '$lib/rolltall.js';

	let { verdi = 0 } = $props();
	const kolonner = $derived(sifferKolonner(verdi));
</script>

<span class="roll-tall">
	{#each kolonner as kol, i (i)}
		{#if kol.type === 'siffer'}
			<span class="roll-siffer" aria-hidden="true">
				<span class="roll-stabel" style="transform: translateY(-{kol.verdi}em);">
					{#each SIFFER_REKKE as s (s)}<span class="roll-siffer-verdi">{s}</span>{/each}
				</span>
			</span>
		{:else}
			<span class="roll-tegn">{kol.ch}</span>
		{/if}
	{/each}
</span>

<style>
	.roll-tall { display: inline-flex; align-items: baseline; white-space: nowrap; }
	.roll-siffer {
		display: inline-block; height: 1em; overflow: hidden;
		vertical-align: baseline; line-height: 1;
	}
	.roll-stabel {
		display: flex; flex-direction: column; line-height: 1;
		transition: transform var(--dur-in) var(--ease-spring);
		will-change: transform;
	}
	.roll-siffer-verdi { height: 1em; line-height: 1; text-align: center; }
</style>