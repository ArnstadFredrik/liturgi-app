
<script>
	/** Cm6Tekst — CM6-basert riktekstfelt (fase 7.1): erstatter
	 *  EditableText når app.cm6Modus er på (dev-gatet A/B-bryter).
	 *  Visning = litHtml fra lit.js (samme kilde som eksporten leser);
	 *  klikk åpner CM6-redigering via LitCm (vim, badges, liturgimerker,
	 *  hybrid når app.cm6Hybrid er på). Ferdig-knapp + auto-ferdig
	 *  (kun én åpen redigering) som i gammel modul. */
	import { tick } from 'svelte';
	import { litHtml } from '$lib/lit.js';
	import { app, markDirty } from '$lib/store.svelte.js';
	import LitCm from './LitCm.svelte';

	let { value = $bindable(''), kind = 'lit', plassholder = '[Klikk for å skrive]', startRedigering = false, visFerdig = true, hybrid = false } = $props();

	let rediger = $state(false);
	const cls = $derived(kind === 'instr' ? 'instr' : kind === 'etikett' ? 'etikett' : 'lit-text');
	let api = { __cm: true, done: () => {}, __gone: false };

	$effect(() => {
		if (startRedigering && !rediger) {
			start();
		}
	});

	function start() {
		// auto-ferdig: lukk annen åpen CM6-tekstredigering
		if (window.__cmTekstAktiv && window.__cmTekstAktiv !== api && !window.__cmTekstAktiv.__gone) {
			try { window.__cmTekstAktiv.done(); } catch {}
		}
		window.__cmTekstAktiv = api;
		rediger = true;
	}

	function done() {
		rediger = false;
		api.__gone = false;
		markDirty();
	}
	api.done = done;
</script>

{#if rediger}
	<div class="cmt-vert" class:cmt-instr={kind === 'instr'}>
		<LitCm
		bind:value={value}
		kind={kind}
		hybrid={hybrid}
		vimAktiv={app.vimModus}
		type={hybrid ? 'hybrid' : 'riktekst'}
		onAvslutt={done}
	/>
		{#if visFerdig}
			<div class="cmt-ferdig">
				<button class="primary" onclick={done}>Ferdig</button>
			</div>
		{/if}
	</div>
{:else}
	<div class={cls} onclick={start}>
		{#if value}
			{#if kind === 'etikett'}{@html value}{:else}{@html litHtml(value)}{/if}
		{:else}
			<span class="et-empty">{plassholder}</span>
		{/if}
	</div>
{/if}

<style>
	.cmt-vert {
		border: 1px solid var(--border);
		border-radius: 8px;
		padding: 6px 10px;
		background: var(--panel2);
	}
	.cmt-instr { padding: 4px 8px; }
	.cmt-ferdig { display: flex; justify-content: flex-end; }
</style>
