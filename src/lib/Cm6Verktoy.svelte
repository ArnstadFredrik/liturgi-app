<script>
	/** Cm6Verktoy — verktøylinje for WYSIWYG-modus (fase 9.2): knapper
	 *  som formaterer teksten via md-rails rundt seleksjonen. Assistenter
	 *  kommer fra forelderen (Cm6Tekst) som driver CM6 via cmApi(). */
	let { knapper = [], aktiv = () => false } = $props();
	import { mdi } from './mdi.js';
</script>

<div class="cmt-verktoey" role="toolbar">
	{#each knapper as k (k.id)}
		<button
			class="cmt-b {k.ettet ? 'cmt-b-ok' : 'cmt-b-b'}"
			class:on={aktiv(k.id)}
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
