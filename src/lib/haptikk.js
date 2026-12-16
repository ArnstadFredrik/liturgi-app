/** Haptisk tilbakemelding på mobil (punkt 14, 21.12) — web-haptics:
 *  navigator.vibrate der det finnes (Android/Chromium), ellers
 *  bibliotekets checkbox-fallback (Safari). Importeres latent med
 *  dynamisk import — feiler aldri appen om pakken eller plattformen
 *  nekter; haptics er pynt, aldri kritisk.
 *  NB: iPhone/iPad har INGEN vibrasjons-API i Safari (Apple tillater det
 *  ikke); der kan bare bibliotekets svake checkbox-tick forsøkes. */
let modul = null;
let h = null;

async function hentModul() {
	if (modul !== null) return modul;
	try {
		modul = await import('web-haptics');
	} catch {
		modul = false;
	}
	return modul;
}

/** haptikk('light' | 'medium' | 'heavy' | 'selection' | …) — bare på
 *  touch-enheter (pointer: coarse); ingenting på desktop. */
export function haptikk(m = 'light') {
	try {
		if (typeof window === 'undefined' || !window.matchMedia?.('(pointer: coarse)').matches) return;
		void hentModul().then((m2) => {
			if (!m2) {
				// biblioteket utilgjengelig: direkte vibrasjon som reserve
				try { navigator.vibrate?.(m === 'medium' ? 25 : 15); } catch {}
				return;
			}
			h ??= new m2.WebHaptics();
			h.trigger(m);
		});
	} catch {
		/* haptics er pynt — aldri kritisk */
	}
}
