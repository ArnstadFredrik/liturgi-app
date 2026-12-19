<script>
	/** Gjenbrukbar modul-header — samme uttrykk i alle undermoduler.
	 *
	 *  Props:
	 *   - tittel (påkrevd): modulens navn
	 *   - faner / aktiv: valgfri fane-stripe (Modulfaner) til høyre for tittelen
	 *   - klebet (valgfri): bind fra modulens rullespalte; gir den kompakte
	 *     varianten (padding 8px, bakgrunn + hairline) som #main.main-scrollt
	 *     gir hovedredigeringen.
	 *   - under (valgfri): sekundær header UNDER den sticky navigasjonen —
	 *     ruller med innholdet og legger seg aldri over fanenavigasjonen.
	 *   - children (snippet): dag-spesifikt innhold (undertittel, knapper). */
	import { flushSync } from 'svelte';
	import Modulfaner from '$lib/Modulfaner.svelte';

	let { tittel = '', faner = [], aktiv = '', klebet = false, under = false, children } = $props();

	// runde 6-oppfølging: rapporter headerens høyde som CSS-variabel så
	// #main og modulinnholdet alltid starter UNDER den (også på to linjer)
	let toppEl = $state(null);
	$effect(() => {
		if (!toppEl) return;
		const sett = () => document.documentElement.style.setProperty('--nav-h', toppEl.offsetHeight + 'px');
		sett();
		const ro = new ResizeObserver(sett);
		ro.observe(toppEl);
		ro.disconnect();
		// fjern høyden når headeren forsvinner (hjem har ingen header)
		document.documentElement.style.removeProperty('--nav-h');
	});

	// Kollapsende header (moduler med faner): utvidet = stor sentrert tittel
	// (linje 1) + piller sentrert (linje 2); kompakt (klebet / #main
	// main-scrollt) = én linje — tittel venstre, piller til høyre. Tittel og
	// pillstripe glir mellom posisjonene med FLIP: layout-offset før
	// tilstandsendring, mål etter DOM-oppdatering, inverter med transform og
	// spill av. main-scrollt sitter på #main (utenfor komponenten) og fanges
	// med en attributt-observer.
	let kompakt = $state(false);
	let mainScrollt = $state(false);
	/** @type {{ left: number, top: number, font?: number } | null} */
	let forrigeTittel = null;
	/** @type {{ left: number, top: number, font?: number } | null} */
	let forrigeFaner = null;
	let tittelEl = $state(null);
	let fanerEl = $state(null);

	$effect(() => {
		kompakt = klebet || mainScrollt;
	});

	$effect(() => {
		if (!toppEl) return;
		const main = toppEl.closest('#main');
		if (!main) return;
		const les = () => {
			// fang posisjonene HER — observeren fyrr FØR headerens eget DOM
			// endres. flushSync tvinger kompakt-flushen (DOM kollapset) FØR
			// spill: WAAPI-animasjonen starter på det inverterte utgangspunktet
			// og første paint viser allerede bevegelsen — ingen hakking.
			forrigeTittel = lagrePos(tittelEl);
			forrigeFaner = lagrePos(fanerEl);
			mainScrollt = main.classList.contains('main-scrollt');
			flushSync();
			spillFlip(tittelEl, forrigeTittel, true);
			spillFlip(fanerEl, forrigeFaner, false);
		};
		les();
		const obs = new MutationObserver(les);
		obs.observe(main, { attributes: true, attributeFilter: ['class'] });
		return () => obs.disconnect();
	});

	/** @param {HTMLElement | null} el */
	const lagrePos = (el) =>
		el ? { left: el.offsetLeft, top: el.offsetTop, font: parseFloat(getComputedStyle(el).fontSize) || 17 } : null;

	/**
	 * FLIP-spill via Web Animations API: hele animasjonen kjører på
	 * compositor (transform) — ingen setTimeout-race mot scrollen og ingen
	 * per-frame layout (tittelens font-endring krympes via scale i stedet
	 * for ekte font-endring). Posisjonene fanges i $effect.pre FØR DOM-en
	 * kollapser, så bevegelsen er i gang før collapse-painten.
	 * @param {HTMLElement | null} el
	 * @param {{ left: number, top: number, font?: number } | null} forrige
	 * @param {boolean} [skaler]
	 */
	const spillFlip = (el, forrige, skaler = false) => {
		if (!el || !forrige) return;
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		const dx = forrige.left - el.offsetLeft;
		const dy = forrige.top - el.offsetTop;
		// skala etter FONT-ratio (ikke bredde: i utvidet modus spenner tittelen
		// hele raden og bredde-ratioen eksploderer)
		const s = skaler && forrige.font ? forrige.font / (parseFloat(getComputedStyle(el).fontSize) || 17) : 1;
		if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(s - 1) < 0.01) return;
		for (const a of el.getAnimations()) a.cancel();
		el.animate(
			[
				{ transform: `translate(${dx}px, ${dy}px) scale(${s})`, transformOrigin: 'left top' },
				{ transform: 'translate(0, 0) scale(1)' },
			],
			{ duration: 340, easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)' }
		);
	};

</script>

<header
	class="modul-topp {faner.length && !under ? 'med-faner' : ''}"
	class:modul-kompakt={kompakt && faner.length > 0 && !under}
	bind:this={toppEl}
	class:klebet
	class:under
>
	<span class="modul-tittel" bind:this={tittelEl}>{tittel}</span>
	{#if faner.length}
		<span class="mod-faner-omslag" bind:this={fanerEl}>
			<Modulfaner faner={faner} aktiv={aktiv} />
		</span>
	{/if}
	{#if children}
		{@render children()}
	{/if}
</header>
