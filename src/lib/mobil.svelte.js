/** Mobil-deteksjon for mobil-planen (docs/mobil-plan.md, M1–M4):
 *  breakpoint ≤ 640 px (samme grense som tabell→kort-reglene i app.css).
 *  `mobil.er` er reaktiv (Svelte 5 runes i .svelte.js) — komponenter som
 *  leser den rendres på nytt når vinduet krymper/roterer. `mobil.pekerGrovt`
 *  (pointer: coarse) brukes der touch-atferd er selve poenget, men
 *  breakpointen styrer interaksjonsendringene så et smalt skjermbord ikke
 *  mister funksjonalitet. */

export const mobil = $state({ er: false, pekerGrovt: false });

if (typeof window !== 'undefined' && window.matchMedia) {
	const bredde = window.matchMedia('(max-width: 640px)');
	const grovt = window.matchMedia('(pointer: coarse)');
	const oppdater = () => {
		mobil.er = bredde.matches;
		mobil.pekerGrovt = grovt.matches;
	};
	oppdater();
	bredde.addEventListener('change', oppdater);
	grovt.addEventListener('change', oppdater);
	// fallback: noen miljøer (CDP-emulering, enkelte webviews) fyrer ikke
	// matchMedia-change pålitelig — resize dekker vinduskrymping/rotasjon.
	window.addEventListener('resize', oppdater);
	window.addEventListener('orientationchange', oppdater);
}
