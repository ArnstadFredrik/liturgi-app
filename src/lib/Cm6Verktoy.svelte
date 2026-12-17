<script>
	/** Cm6Verktoy — verktøylinje for WYSIWYG-modus (fase 9.2): knapper
	 *  som formaterer teksten via md-rails rundt seleksjonen. Assistenter
	 *  kommer fra forelderen (Cm6Tekst) som driver CM6 via cmApi().
	 *  KRAV 13.12: sticky under navigasjonen; «flyt» = markert tekst →
	 *  floating-stil (hevet kort); «ferdig» flytter Ferdig opp i linjen.
	 *  Klikk stoppes her (stopPropagation) — ellers bobler Ferdig-klikket
	 *  opp til redigeringsboksen som re-åpner redigering (Ferdig «virket
	 *  ikke» lengre). */
	let { knapper = [], flyt = false, ferdig = null, full = false } = $props();
	import { mdi } from './mdi.js';
	import { mobil } from './mobil.svelte.js';
	import { haptikk } from './haptikk.js';
	function stansBobling(e) { e.stopPropagation(); }
	// Mobil-runde 6 punkt 1: fold — på mobil vises først kjerneknappene
	// (rolle, fet, kursiv) + en fold-knapp; resten kommer frem ved åpning.
	const KJERNE = ['rolle', 'fett', 'kursiv'];
	let foldAapen = $state(false);
	// full (fullscreen-redigering): ALLTID hele verktøylinjen, aldri foldet
	const viste = $derived(full || (mobil.er && foldAapen) || !mobil.er ? knapper : knapper.filter((k) => KJERNE.includes(k.id)));
</script>

	<!-- svelte-ignore a11y_click_events_have_key_events --><!-- onclick/onmousedown stanser bare bobling ved dra/markering i boksen; knappene er selv tabbable -->
<div class="cmt-verktoey" class:flyt role="toolbar" tabindex="-1" onclick={stansBobling} onmousedown={stansBobling}>
	{#each viste as k (k.id)}
		<button
			class="cmt-b {k.ettet ? 'cmt-b-ok' : 'cmt-b-b'}"
			class:on={k.on}
			title={k.tittel}
			onclick={() => { haptikk('selection'); k.handling(); }}
		>{@html k.ikon || k.etikett}</button>
	{/each}
	{#if mobil.er && !full}
		<button class="cmt-b cmt-b-fold" title={foldAapen ? 'Fell sammen verktøylinjen' : 'Vis alle verktøyene'}
			onclick={() => { haptikk('selection'); foldAapen = !foldAapen; }}>
			{@html mdi(foldAapen ? 'chevron-down' : 'dots-horizontal', 15)}
		</button>
	{/if}
	{#if ferdig && !full}
		<!-- full (fullscreen): hodet har Ferdig — ingen dobbelknapp -->
		<button class="cmt-b cmt-b-ferdig" title="Ferdig (lukk redigering)" onclick={ferdig}>{@html mdi('check', 15)}</button>
	{/if}
</div>

<style>
	.cmt-verktoey {
		display: flex;
		gap: 6px;
		padding: 8px 10px;
		border-bottom: 1px solid var(--border);
		flex-wrap: wrap;
		/* flytende ved lange tekstledd: følger med i visningen så lenge
		   redigeringsboksen er på skjermen */
		position: sticky;
		/* under .modul-topp (sticky, z 30, klebet ~44 px): KRAV 13.12 (nr 2)
		   god luft mellom headeren og verktøylinjen */
		top: 54px;
		z-index: 6;
		background: var(--panel2, #f6f1e7);
		border-radius: 8px 8px 0 0;
	}
	/* KRAV 13.12: markert tekst → verktøylinjen dukker opp som flytende kort */
	.cmt-verktoey.flyt {
		border: 1px solid var(--border);
		border-radius: 8px;
		box-shadow: 0 3px 12px rgba(0, 0, 0, 0.18);
	}
	.cmt-b {
		border: 1px solid var(--border);
		background: var(--panel2);
		color: var(--text);
		border-radius: 6px;
		padding: 4px 9px;
		font-size: 12px;
		cursor: pointer;
	}
	.cmt-b:hover { background: var(--hoyre, #efe8da); }
	.cmt-b.on { border-color: #c0392b; color: #c0392b; font-weight: 700; }
	/* Ferdig ligger i verktøylinjen (KRAV 13.12), skjøvet til høyre */
	.cmt-b-ferdig {
		margin-left: auto;
		background: #c0392b;
		border-color: #c0392b;
		color: #fff;
		font-weight: 700;
	}
	.cmt-b-ferdig:hover { background: #a93226; }
</style>
