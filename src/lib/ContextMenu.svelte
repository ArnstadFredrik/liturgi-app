<script>
	import {
		createMenuController,
		Menu,
		MenuContent,
		MenuItem,
		MenuSeparator,
		MenuSub,
		MenuSubContent,
		MenuSubTrigger
	} from '@ui-sdk/svelte/menu';
	import { untrack } from 'svelte';
	import { app } from '$lib/store.svelte.js';
	import { closeContextMenu } from '$lib/contextmenu.svelte.js';
	import { mobil } from '$lib/mobil.svelte.js';

	/** Kontekstmenyitt på ui-sdk Menu: piltaster, Escape, fokus og
	 *  plasseringskollisjon kommer fra sdk-et. */
	const meny = createMenuController();
	let anker; // usynlig 1×1-punkt som holder menyen ved museposisjonen

	const m = $derived(app.contextMenu);
	/** Fase 3: menyen animerer ut — app.contextMenu nullstilles ved
	 *  lukkestart, så items fanges her for at innholdet ikke kollapser
	 *  midt i ut-faden. */
	let siste = $state([]);
	$effect(() => {
		if (m) siste = m.items;
	});

	// runde 6-oppfølging: på mobil folder undermenyene ut INNE i hovedmenyen
	// (trekkoppfolding) — fly-out-undermenyer gikk utenfor skjermen
	let apenSub = $state(null);
	$effect(() => {
		m;
		apenSub = null;
	});

	$effect(() => {
		const men = m;
		if (!men || !anker) return;
		anker.style.left = men.x + 'px';
		anker.style.top = men.y + 'px';
		untrack(() =>
			meny.open({ anchor: anker, payload: men.items }).then(() => {

				// bare lukk hvis det fortsatt er denne menyen som gjelder (raskt høyre-klikk i rekke)
				// bare lukk hvis det fortsatt er denne menyen som gjelder (raskt høyre-klikk i rekke)
				if (app.contextMenu === men) closeContextMenu();
			})
		);
	});

	function kjor(item) {
		closeContextMenu();
		meny.close();
		item.action();
	}
</script>

<div bind:this={anker} class="ctx-anker" aria-hidden="true"></div>
<Menu controller={meny} onOpenChange={(open) => { untrack(() => { if (!open && app.contextMenu) closeContextMenu(); }); }}>
	<MenuContent class="ctx-menu" side="bottom" align="start" collisionPadding={8}>
		{#snippet children()}
			{#each (m?.items ?? siste) as item, i (i)}
					{#if item === 'sep'}
						<MenuSeparator class="ctx-sep" />
					{:else if item.submenu && mobil.er}
						<!-- mobil: undermenyen folder ut inne i hovedmenyen
							(fly-out-undermenyer gikk utenfor skjermen) -->
						<button type="button" class="ctx-item ctx-sub" onclick={() => (apenSub = apenSub === i ? null : i)}>
							{item.checked ? '✓ ' : ''}{item.label}
							<span class="ctx-pil" class:ctx-pil-apen={apenSub === i}>›</span>
						</button>
						{#if apenSub === i}
							<div class="ctx-submenu">
								{#each item.submenu as sub, j (j)}
									<button type="button" class="ctx-item" disabled={sub.disabled}
										onclick={() => kjor(sub)}>
										{sub.checked ? '✓ ' : ''}{sub.label}
									</button>
								{/each}
							</div>
						{/if}
					{:else if item.submenu}
						<MenuSub>
							<MenuSubTrigger class="ctx-item ctx-sub" disabled={item.disabled}>
								{item.checked ? '✓ ' : ''}{item.label}
							</MenuSubTrigger>
							<MenuSubContent class="ctx-menu" collisionPadding={8}>
								{#each item.submenu as sub, j (j)}
									<MenuItem class="ctx-item" onSelect={() => kjor(sub)}>
										{sub.checked ? '✓ ' : ''}{sub.label}
									</MenuItem>
								{/each}
							</MenuSubContent>
						</MenuSub>
					{:else}
						<MenuItem class="ctx-item {item.danger ? 'danger' : ''}" disabled={item.disabled}
							onSelect={() => kjor(item)}>
							{item.checked ? '✓ ' : ''}{item.label}
						</MenuItem>
					{/if}
			{/each}
		{/snippet}
	</MenuContent>
</Menu>
