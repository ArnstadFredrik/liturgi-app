/** Globale type-deklarasjoner for liturgi-appen.
 *  Gir svelte-check (checkJs via jsconfig.json) riktig oversikt over
 *  electron-preload-API-et og Window-flaggene komponentene bruker. */

interface LiturgiApi {
	dbGet: (nokkel: string) => Promise<{ key?: string; value?: unknown } | null> | null;
	dbSet: (nokkel: string, verdi: unknown) => Promise<unknown> | null;
	dbDel: (nokkel: string) => Promise<unknown> | null;
	isElectron?: boolean;
	salmeHentFlere?: (payload: unknown) => Promise<{ ok?: boolean; error?: string; resultater?: Array<{ key?: string; ok?: boolean; nr?: string; tittel?: string; tekst?: string; error?: string }> }>;
	salmeHent?: (payload: unknown) => Promise<{ ok?: boolean; error?: string; tittel?: string; tekst?: string; nr?: string }>;
	// resten av preload-API-et (fil-dialoger, konvertering a.s.) — any så
	// ujerna metoder ikke blir 'not callable' i checkJs
	[key: string]: any;
}

interface Window {
	liturgi?: LiturgiApi;
	/** eksportoversikt-kontekstmeny-flagg (EksOversikt) */
	__eksMeny?: unknown;
	/** aktivt EditableTekst-ledd (radmeny-koordinering) */
	__etAktiv?: unknown;
	/** test-/sim-koordinering i dev */
	[key: string]: any;
}

// checkJs-fintpuss: vanlige DOM-greiner TS strenger inn i .svelte-JS
// (offsetTop ligger på HTMLElement, men koden holder Element-referanser;
// closest finnes i virkeligheten på Node/EventTarget-siden i Chromium)
interface Element {
	offsetTop: number;
	offsetHeight: number;
}
interface Node {
	closest(selector: string): Element | null;
}
interface EventTarget {
	closest(selector: string): Element | null;
}

// vite define-globals (vite.config) — byggtid-erstattede konstanter
declare const __APP_VERSJON__: string;
declare const __DEV_MODE__: boolean;
