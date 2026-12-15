<script>
	/** EditableText — dispatcher (fase 7.2/9): app.cm6Modus på → Cm6Tekst
	 *  (CM6-basert riktekst), av → EditableTekst (gammel modul, uendret).
	 *  Viktig: Svelte 5-bindinger forplanter seg bare gjennom destrukturerte
	 *  $bindable-plukker — derfor destruktureres verdien her og sendes med
	 *  eksplisitt bind:value (spread-forwarding skar av kjeden oppover:
	 *  visningen fikk teksten, men it.text i leddobjektet gjorde det ikke). */
	import { app } from '$lib/store.svelte.js';
	import Cm6Tekst from './Cm6Tekst.svelte';
	import TekstGammel from './EditableTekst.svelte';

	let { value = $bindable(''), kind = 'lit', plassholder = '[Klikk for å skrive]', startRedigering = false, visFerdig = true, dirty = true, hybrid = false, mdModus = false } = $props();
</script>

{#if app.devModus && app.cm6Modus}
	<Cm6Tekst bind:value={value} {kind} {plassholder} {startRedigering} {visFerdig} hybrid={app.cm6Hybrid} />
{:else}
	<TekstGammel bind:value={value} {kind} {plassholder} {startRedigering} {visFerdig} {dirty} {hybrid} {mdModus} />
{/if}
