<script>
	/** Cm6Verktoy — verktøylinje for WYSIWYG-modus (fase 9.2): knapper
	 *  som formaterer teksten via md-rails rundt seleksjonen. Assistenter
	 *  kommer fra forelderen (Cm6Tekst) som driver CM6 via cmApi(). */
	let { knapper = [] } = $props();
	import { mdi } from './mdi.js';
</script>

<div class="cmt-verktoey" role="toolbar">
	{#each knapper as k (k.id)}
		<button
			class="cmt-b {k.ettet ? 'cmt-b-ok' : 'cmt-b-b'}"
			class:on={k.on}
			title={k.tittel}
			onclick={() => k.handling()}
		>{@html k.ikon || k.etikett}</button>
	{/each}
</div>

<style>
	.cmt-verktoey {
		display: flex;
		gap: 4px;
		padding: 4px 6px;
		border-bottom: 1px solid var(--border);
		flex-wrap: wrap;
		/* flytende ved lange tekstledd: følger med i visningen så lenge
		   redigeringsboksen er på skjermen */
		position: sticky;
		/* under .modul-topp (sticky, z 30, klebet ~44 px): badget må ligge
		   UNDER topp-menyen, ikke bak den */
		top: 46px;
		z-index: 6;
		background: var(--panel2, #f6f1e7);
		border-radius: 8px 8px 0 0;
	}
	.cmt-b {
		border: 1px solid var(--border);
		background: var(--panel2);
		color: var(--text);
		border-radius: 6px;
		padding: 2px 8px;
		font-size: 12px;
		cursor: pointer;
	}
	.cmt-b:hover { background: var(--hoyre, #efe8da); }
	.cmt-b.on { border-color: #c0392b; color: #c0392b; font-weight: 700; }
</style>
