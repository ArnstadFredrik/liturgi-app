/** Portal-action (mobil-plan runde 5): flytter noden til et annet sted i DOM
 *  mens actionen er montert, og legger den tilbake ved destroy. Brukes for
 *  mobilens bunnark/skrim — de må ligge i <body>, utenfor #app, slik at
 *  transforms/filters på forfedre aldri gjør dem til containing blocks for
 *  position:fixed (feilrapport 21.12: overlay over sidemenyene).
 *
 *  use:portal={'body'} — alltid portert
 *  use:portal={mobil.er ? 'body' : null} — bare portert når målet er satt
 *  (null = ingen flytting, noden blir der den er). */
export function portal(node, target) {
	let vert = null;
	function flytt(t) {
		if (!t || !node.isConnected) return;
		const host = typeof t === 'string' ? document.querySelector(t) : t;
		if (!host) return;
		vert = node.parentElement;
		host.appendChild(node);
	}
	if (target) flytt(target);
	return {
		update(t) {
			// målet fjernet (f.eks. mobil.av): flytt tilbake; nytt mål: flytt dit
			if (!t && vert) { vert.appendChild(node); vert = null; }
			else if (t) flytt(t);
		},
		destroy() {
			if (vert) vert.appendChild(node);
			else node.remove();
		}
	};
}
