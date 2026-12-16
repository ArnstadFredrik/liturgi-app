<script>
	/** MobilArk (mobil-plan runde 3, punkt 2/8): generisk bunnark — panelet
	 *  kommer fra bunnen av skjermen med drag-ned-for-å-lukke (håndtaket).
	 *  Brukes for sidemeny-innhold som på mobil ikke får plass ved siden av:
	 *  dokumentliste, dokumentpanelet (TOC), eksportens leddoversikt osv. */
	import { mdi } from '$lib/mdi.js';
	import { portal } from '$lib/portal.js';

	let { tittel = '', onclose = () => {}, children } = $props();

	let dragY = $state(0);
	let startY = null;

	function ned(e) {
		startY = (e.touches?.[0] ?? e).clientY;
	}
	function flytt(e) {
		if (startY == null) return;
		const y = (e.touches?.[0] ?? e).clientY;
		dragY = Math.max(0, y - startY);
	}
	function opp() {
		if (dragY > 80) onclose();
		dragY = 0;
		startY = null;
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="mobil-ark" role="dialog" aria-label={tittel} use:portal={'body'}>
	<button class="mobil-ark-bak" aria-label="Lukk" onclick={onclose}></button>
	<div class="mobil-ark-panel" style={dragY ? `transform: translateY(${dragY}px); transition: none;` : ''}>
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div class="mobil-ark-hanke" ontouchstart={ned} ontouchmove={flytt} ontouchend={opp} ontouchcancel={opp}>
			<div class="mobil-ark-hanke-linje"></div>
		</div>
		<div class="mobil-ark-hode">
			<span class="mobil-ark-tittel">{tittel}</span>
			<button class="mobil-ark-lukk" onclick={onclose} aria-label="Lukk">{@html mdi('close', 16)}</button>
		</div>
		<div class="mobil-ark-kropp">
			{@render children()}
		</div>
	</div>
</div>
