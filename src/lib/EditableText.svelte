
<script>
	/** EditableText — dispatcher (fase 7.2): app.cm6Modus på → Cm6Tekst
	 *  (CM6-basert riktekst), av → EditableTekst (gammel modul, uendret).
	 *  Dev-gatet i Innstillinger; release får aldri cm6Modus før bruker
	 *  aktivt ber om det (settings-nøkkel cm6Modus). */
	import { app } from '$lib/store.svelte.js';
	import Cm6Tekst from './Cm6Tekst.svelte';
	import TekstGammel from './EditableTekst.svelte';

	let p = $props();
</script>

{#if app.devModus && app.cm6Modus}
	<Cm6Tekst {...p} hybrid={app.cm6Hybrid} />
{:else}
	<TekstGammel {...p} />
{/if}
