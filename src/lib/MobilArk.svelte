<script>
	/** MobilArk (mobil-plan runde 3; shadcn-drawer-utførelse, oppfølging 21.12):
	 *  generisk bunnark i shadcn-drawer-stil — flytende panel med innstikk fra
	 *  kanten, håndtak oppe, dovet skrim bak, drag-ned-for-å-lukke med
	 *  fartssensor og spring-utslipp (panelet følger fingeren og snapper/
	 *  lukker med myk overgang). Brukes for sidemeny-innhold som på mobil ikke
	 *  får plass ved siden av: dokumentliste, dokumentpanelet (TOC),
	 *  eksportens leddoversikt osv. */
	import { mdi } from '$lib/mdi.js';
	import { portal } from '$lib/portal.js';

	let { tittel = '', onclose = () => {}, children } = $props();

	let dragY = $state(0);
	let startY = null;
	let startTid = 0;
	let glir = $state(false); // utslipps-animasjon (snap hjem / lukk)
	let lukker = $state(false); // ut-animasjon før panelet fjernes

	/** Alle lukkeveier går hit: spiller ut-animasjonen før onclose. */
	function lukk() {
		if (lukker) return;
		lukker = true;
		setTimeout(() => onclose(), 220);
	}

	function ned(e) {
		if (glir) return;
		startY = (e.touches?.[0] ?? e).clientY;
		startTid = performance.now();
	}
	function flytt(e) {
		if (startY == null) return;
		const y = (e.touches?.[0] ?? e).clientY;
		dragY = Math.max(0, y - startY);
	}
	function opp() {
		if (startY == null) return;
		const varighet = Math.max(1, performance.now() - startTid);
		const fart = dragY / varighet; // px per ms
		const skalLukke = dragY > 96 || fart > 0.55;
		glir = true;
		if (skalLukke) {
			dragY = window.innerHeight;
			setTimeout(() => {
				glir = false;
				dragY = 0;
				lukk();
			}, 230);
		} else {
			// snap hjem med myk overgang
			setTimeout(() => {
				glir = false;
				dragY = 0;
			}, 240);
		}
		startY = null;
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="mobil-ark" class:mobil-ark-lukker={lukker} role="dialog" aria-label={tittel} use:portal={'body'}>
	<button class="mobil-ark-bak" aria-label="Lukk" onclick={lukk}></button>
	<div
		class="mobil-ark-panel"
		class:mobil-ark-glir={glir}
		style={dragY ? `transform: translateY(${dragY}px);` : ''}
	>
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div class="mobil-ark-hanke" ontouchstart={ned} ontouchmove={flytt} ontouchend={opp} ontouchcancel={opp}
			onpointerdown={ned} onpointermove={flytt} onpointerup={opp} onpointercancel={opp}>
			<div class="mobil-ark-hanke-linje"></div>
		</div>
		<div class="mobil-ark-hode">
			<span class="mobil-ark-tittel">{tittel}</span>
			<button class="mobil-ark-lukk" onclick={lukk} aria-label="Lukk">{@html mdi('close', 16)}</button>
		</div>
		<div class="mobil-ark-kropp">
			{@render children()}
		</div>
	</div>
</div>
