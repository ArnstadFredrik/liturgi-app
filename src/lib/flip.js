import { tick } from 'svelte';

/** Fase 4 (docs/animasjoner-plan.md): manuell FLIP for listemutasjoner der
 *  Sveltes animate:flip ikke kan brukes (elementet er ikke eneste barn av
 *  the keyed each — f.eks. med en {#if}-wrapper inni blokken).
 *
 *  Kall funksjonen FØR mutasjonen: posisjonene måles synkront, resten
 *  spiller etter Sveltes flush (tick) — kallet er fire-og-glem.
 *  Reduced motion: ingenting animeres.
 *
 *  NB: fungerer bare for lister med STABILE nøkler (elementet flytter seg
 *  i DOM-en ved rekkefølgeendring). Index-nøkkelte lister gjenbruker
 *  elementene på plass — der gir FLIP ingen effekt (status quo beholdes). */
export function flipOver(velger, varighet = 200) {
	if (typeof window === 'undefined') return Promise.resolve();
	if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve();
	const snaps = new Map();
	for (const el of document.querySelectorAll(velger)) {
		snaps.set(el, el.getBoundingClientRect().top);
	}
	if (!snaps.size) return Promise.resolve();
	return tick().then(() => {
		for (const [el, gammel] of snaps) {
			if (!el.isConnected) continue;
			const naa = el.getBoundingClientRect().top;
			const dy = gammel - naa;
			if (Math.abs(dy) < 1) continue;
			el.animate(
				[{ transform: `translateY(${dy}px)` }, { transform: 'none' }],
				{ duration: varighet, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
			);
		}
	});
}