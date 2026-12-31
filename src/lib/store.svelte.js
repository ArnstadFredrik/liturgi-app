import { pushHistorikk, popHistorikk, peekHistorikk, forberedAngre, angrePlan } from './historikk.svelte.js';
import { toast } from 'svelte-sonner';
import { BUILTIN_TEMPLATES } from './data.js';
import { fyllLesning, oppdaterSkriftlesningInnledning } from './lit.js';
import { oppdaterPrefasjoner } from './prefasjon.js';
import { hentTekster, lesTeksterCache, dagForTjeneste } from './kirkeaar.js';
import { mobil } from './mobil.svelte.js';
import { lesForbFiler } from './forb-filer.js';
import { oppdaterDagensBønn } from './dagens-bonn.js';

const LS_KEY = 'liturgi-store-v1';
const THEME_KEY = 'liturgi-theme';

const erElectron = () => typeof window !== 'undefined' && !!window.liturgi?.isElectron;

export const uid = () => 'i' + Math.random().toString(36).slice(2, 9);

export const app = $state({
	sisteFaner: {}, // per dokument: siste aktive fane (editor/salmer/eksport …)
	templates: [],
	services: [],
	current: null, // referanse til objektet i templates/services
	kind: null, // 'service' | 'template'
	dirty: false,
	showInstr: true,
	showRoles: true,
	theme: 'light', // light | dark   lys er standard
	contextMenu: null, // {x, y, items: [{label, action, danger?} | 'sep']}
	recentServices: [], // Electron: siste gudstjenestefiler på disk
	servicesDir: '', // Electron: stien til tjenestemappen
	innFane: 'generelt', // Innstillinger: aktiv undermodul (styres fra modul-fane-stripen)
	tekstCache: { gaar: false, ferdig: 0, totalt: 0, fase: '' }, // bakgrunnscaching av bibeltekster
	malFavoritter: [], // malnavn merket med stjerne i malmodulen
	maalformer: ['bokmål', 'nynorsk', 'engelsk'], // kjente målformer (utvides fra maalform-modalen)
	åpneTjenester: [], // åpne denne økten: {obj, name, path}
	mobilArk: null, // mobil: hvilket bunnark er åpent ('dokumenter' | 'eksoversikt' | 'eksprofil' | null)
	visning: 'hjem', // 'hjem' | 'maler' | 'bibliotek' | 'innstillinger' | 'maldeler' | 'oversikt' | 'eksport' | 'eksoversikt' | 'editor'
	isolertEksport: false, // eksport-siden åpnet isolert fra mal-listen (ingen undermoduler)
	forbAapneSti: null, // Forberedelse: fil som skal åpnes når modulen åpnes fra Kirkeåret
	sidebarSkjult: false, // macOS-lignende skjulbar sidemeny
	tocSkjult: false, // skjulbar høyre sidemeny (TOC / prosjekt-tre)
	portalToc: false, // en modul (Forberedelse) viser innhold i høyre sidemeny
	forbModul: false, // prekenforberedelse-modulen (Kirkeåret kan generere mapper/filer) — standard AV
	forbRediger: false, // prekenforberedelse-modulen i sidemenyen (redigeringsmodulen) — standard AV
	vimModus: true, // vim i CM6-editorer (appinnstilling, kan skrus av)
	vimAktiv: true, // EFFEKTIV vim: appinnstillingen MEN av på touch-enheter (mobil.svelte pekerGrovt) — skjermstørrelsen styrer ikke dette, så smale desktop-vinduer beholder vim
	cm6Modus: false, // KRAV 21.12: CM6 i produksjon, men EKSPERIMENTELL og må aktiveres manuelt (Innstillinger → Redigering)
	cm6Hybrid: false, // WYSIWYG/live preview: syntaks og prefikser skjult
	cm6VerktoyFlytende: false, // CM6-verktøylinje: false = fast i toppen av boksen, true = flytende ved markert tekst
	fullskjermRedigering: false, // mobil-plan M4: fullscreen-redigeringsfeltet (mobil) er åpent — skjuler FAB o.l.
 // CM6-riktekst (LitCm) i instr-feltet — fase 3: A/B, dev-modus, standard AV
	forbFiler: null, // fil-listen som genereres per dag (null = standard) — leses fra db ved oppstart
	forbFmt: 'md', // filformat for genereringen: 'md' eller 'docx'
	forbMaler: null, // innholdsmaler per filnavn (mustache) — null = standardmaler
	eksVisInnhold: false, // eksport: vis leddinnhold (delt med mac-menyen)
	eksKoblet: true, // eksport: koblet rulling mellom leddliste og forhåndsvisning
	devModus: false, // DEV: malredigeringsverktøy — settes fra main via devTilstand()
	åpneMaler: [], // åpne maler for redigering: {obj, åpenMalId, dev, dirty}
	modal: null
});
if (typeof window !== 'undefined') window.__app = app; // TEMP-TEST

const SIDEBAR_KEY = 'liturgi-sidebar';
export function veksleSidebar() {
	app.sidebarSkjult = !app.sidebarSkjult;
	localStorage.setItem(SIDEBAR_KEY, app.sidebarSkjult ? 'skjult' : 'vis');
}
try {
	app.sidebarSkjult = localStorage.getItem(SIDEBAR_KEY) === 'skjult';
} catch {}

const TOC_KEY = 'liturgi-toc';

export function veksleToc() {
	app.tocSkjult = !app.tocSkjult;
	localStorage.setItem(TOC_KEY, app.tocSkjult ? 'skjult' : 'vis');
}
try {
	app.tocSkjult = localStorage.getItem(TOC_KEY) === 'skjult';
} catch {}

	/** Favoritt-maler: lagres i db (Electron) / lokalStorage, nøkkel = malnavn. */
	export function veksleMalFavoritt(navn) {
		const liste = app.malFavoritter.includes(navn)
			? app.malFavoritter.filter((n) => n !== navn)
			: [...app.malFavoritter, navn];
		app.malFavoritter = liste;
		try { localStorage.setItem('malFavoritter', JSON.stringify(liste)); } catch {}
		window.liturgi?.dbSet?.('malFavoritter', JSON.stringify(liste));
	}

	export function erMalFavoritt(navn) {
		return app.malFavoritter.includes(navn);
	}

	/** Kjente målformer: lagres i db ('maalformer') og holdes synkronisert
	 *  med malene (malFormFor) — nye målformer legges til fra maalform-modalen. */
	export function lagreMaalformer(liste) {
		app.maalformer = [...new Set(liste.map((m) => m.toLowerCase()))];
		try { localStorage.setItem('maalformer', JSON.stringify(app.maalformer)); } catch {}
		window.liturgi?.dbSet?.('maalformer', JSON.stringify(app.maalformer));
	}

	export function leggTilMaalform(mf) {
		const k = (mf ?? '').trim().toLowerCase();
		if (!k) return false;
		if (!app.maalformer.includes(k)) lagreMaalformer([...app.maalformer, k]);
		return true;
	}


/** Sett tema på <html> og lagre valget (lokalStorage + database i Electron). */
export function setTheme(t) {
	app.theme = t;
	document.documentElement.dataset.theme = t;
	localStorage.setItem(THEME_KEY, t);
	window.liturgi?.dbSet?.('tema', t);
	// vibrancy/nativeTheme i Electron følger appens tema
	window.liturgi?.setNativeTheme?.(t);
}

export function initTheme() {
	// eksport-visning: gjenopprett «Vis leddinnhold» + koblet visning fra forrige økt
	try { app.eksVisInnhold = localStorage.getItem('eks-visInnhold') === '1'; app.eksKoblet = localStorage.getItem('eks-koblet') !== '0'; } catch {}
	const saved = localStorage.getItem(THEME_KEY);
	const t = saved ?? (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
	setTheme(t);
	// vibrancy-gjennomsiktighet kun i Electron (markert med .electron på <html>)
	if (typeof window !== 'undefined' && window.liturgi?.isElectron) {
		document.documentElement.classList.add('electron');
	}
	// brukerens lagrede tema i databasen vinner over lokalStorage/gjett
	try {
		const lagret = JSON.parse(localStorage.getItem('malFavoritter') ?? '[]');
		if (Array.isArray(lagret)) app.malFavoritter = lagret;
	} catch {}

	// kjente målformer fra db — slås sammen med standardene
	window.liturgi?.dbGet?.('maalformer')?.then?.((r) => {
		try {
			const liste = JSON.parse(r?.value ?? '[]');
			if (Array.isArray(liste) && liste.length) {
				app.maalformer = [...new Set(['bokmål', 'nynorsk', 'engelsk', ...liste.map((m) => String(m).toLowerCase())])];
			}
		} catch {}
	});

	// favoritter fra databasen vinner over lokalStorage
	window.liturgi?.dbGet?.('malFavoritter')?.then?.((r) => {
		try {
			const liste = JSON.parse(r?.value ?? '[]');
			if (Array.isArray(liste)) app.malFavoritter = liste;
		} catch {}
	});

	window.liturgi?.dbGet?.('tema')?.then?.((r) => {
		if (r?.ok && (r.value === 'dark' || r.value === 'light') && r.value !== app.theme) setTheme(r.value);
	});
}

export function toggleTheme() {
	setTheme(app.theme === 'dark' ? 'light' : 'dark');
}

import { secAlternativer, includeSection, includeItem, malAlternativer, filterTemplateItems, markValgtBorte } from '$lib/deler-logikk.js';

/* ---------- instansiering ---------- */

export function instantiate(it) {
	return {
		id: uid(), tplId: it.id ?? null, type: it.type ?? 'tekst',
		heading: it.heading ?? '', optional: !!it.optional,
		bokstav: it.bokstav ?? null, // skriftlesninger: bokstav fra docx-originalen (A–Y)
		text: autoMark(it.text ?? ''), instr: autoMark(it.instr ?? ''),
		alts: (it.alts ?? []).map((a) => ({ label: a.label ?? '', text: autoMark(a.text ?? '') })),
		selAlt: it.selAlt ?? ((it.alts ?? []).length ? 0 : null), enabled: it.enabled !== false,
		introAlts: (it.introAlts ?? []).map((a) => ({ label: a.label ?? '', text: autoMark(a.text ?? '') })),
		selIntro: it.selIntro ?? ((it.introAlts ?? []).length ? 0 : null),
		avslutningAlts: (it.avslutningAlts ?? []).map((a) => ({ label: a.label ?? '', text: autoMark(a.text ?? '') })),
		selAvsl: it.selAvsl ?? ((it.avslutningAlts ?? []).length ? 0 : null),
		salmeNr: '', salmeTittel: '',
		role: it.role ?? ''
	};
}

/* konverter automatiske rolleprefikser (L |, ML | …) til eksplisitte {{r}}-markører */
export function autoMark(t) {
	// rolleprefikser («L | tekst») er førsteklasses syntaks i riktekst-editoren
	// (redigerbar chip) — pakkes ikke lenger automatisk inn i {{r}}…{{/r}}
	return t ?? '';
}

function migrateItem(it) {
	// rolleprefikser («L | tekst») er førsteklasses syntaks i riktekst-editoren
	// (redigerbar chip) — pakkes ikke lenger automatisk inn i {{r}}…{{/r}}
}

export function newServiceFromTemplate(tpl, include, valgLedd = null, valgtGruppe = null) {
	// valgLedd: Set med id-er på valgfrie ledd brukeren har slått på i
	// «Opprett»-dialogen; valgtGruppe: den valgte del-gruppen (variasjon)
	return {
		id: uid(), kind: 'service', templateId: tpl.id, templateName: tpl.name,
		malForm: tpl.malForm ?? 'bokmål',
		liturgiType: tpl.liturgiType ?? (/vigsel/i.test(tpl.name || '') ? 'vigsel' : /gravferd/i.test(tpl.name || '') ? 'gravferd' : 'gudstjeneste'),
		name: tpl.name, date: '',
		sections: tpl.sections
			.filter((sec) => includeSection(sec, include))
			.map((sec) => {
				// hoveddelen styrt av alternativ/variasjon? da folger ALLE leddene;
				// ellers gjelder alternativ/variasjon per enkeltledd
				const styrt = secAlternativer(sec).length > 0 || !!sec.delGruppe;
				// valgfrie ledd som ikke er valgt med kommer med som «valgt bort»
				// (enabled=false) — id-en ligger i dokumentet og kan hentes frem
				// igjen fra «Valgfrie ledd»-menyen i Oversikten
				const items = markValgtBorte(
					(styrt ? (sec.items ?? []) : filterTemplateItems(sec.items, include, valgtGruppe)).map(instantiate),
					valgLedd
				);
				return { title: sec.title, delGruppe: sec.delGruppe, alternativer: secAlternativer(sec), items };
			}),
		// malens egne eksport-standarder følger med til den nye gudstjenesten
		...(tpl.eksportFormater ? { eksportFormater: { ...tpl.eksportFormater } } : {}),
		...(tpl.eksportValg ? { eksportValg: JSON.parse(JSON.stringify(tpl.eksportValg)) } : {}),
		...(tpl.eksportPptx ? { eksportPptx: JSON.parse(JSON.stringify(tpl.eksportPptx)) } : {}),
		...(tpl.eksportTomSlide != null ? { eksportTomSlide: tpl.eksportTomSlide } : {}),
		// dynamisk bibeltekst-kobling fra malen (lesning → ledd-id)
		// nytt dokument: arver app-standard for eksportinnstillingene (satt i
		// Eksport-modulen når den åpner dokumentet — gamle dokumenter har ikke
		// feltet og røres ikke)
		eksportAppStd: false,
		...(tpl.bibeltekster?.length ? { bibeltekster: JSON.parse(JSON.stringify(tpl.bibeltekster)) } : {}),
		// dynamisk dagens-bønn-kobling fra malen (ledd som henter kirkeårets bønn)
		...(tpl.dagensBønn ? { dagensBønn: JSON.parse(JSON.stringify(tpl.dagensBønn)) } : {}),
		// vigsel: malens valgte kilde til skriftlesningene
		...(tpl.skriftlesningKilde ? { skriftlesningKilde: tpl.skriftlesningKilde } : {})
	};
}

// skriftlesning-hjelperne ligger i skriftlesning.js (ren logikk — testbar);
// mekanikken gjelder KUN vigsel (gravferds-malenes «Skriftlesninger»-seksjon
// leser tre kirkeårstekster og skal aldri få «Velg tekster»-modalen)
export { erSkriftlesningKilde, finnSkriftlesningSeksjon } from './skriftlesning.js';

// secAlternativer / malAlternativer / includeSection ligger i deler-logikk.js
// (ren logikk — testbar) og re-eksporteres her for eksisterende import-steder.
export { secAlternativer, includeSection, includeItem, malAlternativer, filterTemplateItems, markValgtBorte };

/* Dåp og Nattverd kan slås av ved oppretting. To mekanismer:
 *  1. tittel-regler (hardkodet): seksjon «Dåp» / tittel med nattverd
 *  2. alternativ-merker fra malredigeringen (sec.alternativer, flervalg —
 *     en del kan være merket med både dåp og nattverd)
 * Godtar både seksjonsobjekt og gammel tittel-streng (bakoverkompatibelt). */


/** Legg inn manglende deler fra malen i en eksisterende gudstjeneste, på riktig plass. */
export function insertSectionsFromTemplate(svc, titles) {
	const tpl = app.templates.find((t) => t.id === svc.templateId);
	if (!tpl) return;
	for (const title of titles) {
		const tsec = tpl.sections.find((s) => s.title === title);
		if (!tsec || svc.sections.some((s) => s.title === title)) continue;
		// finn innsettingspunkt: før første senere mal-del som finnes i gudstjenesten
		const tIdx = tpl.sections.indexOf(tsec);
		let at = svc.sections.length;
		for (let j = tIdx + 1; j < tpl.sections.length; j++) {
			const pos = svc.sections.findIndex((s) => s.title === tpl.sections[j].title);
			if (pos !== -1) { at = pos; break; }
		}
		// gudstjenestens valgte variasjon: dersom den finnes (samme del-gruppe
		// hos de eksisterende delene) filtreres hoveddelens ledd likt
		const grupper = new Set(svc.sections.map((s) => s.delGruppe).filter(Boolean));
		const valgt = grupper.size === 1 ? [...grupper][0] : null;
		const styrt = secAlternativer(tsec).length > 0 || !!tsec.delGruppe;
		const items = styrt ? (tsec.items ?? []) : (tsec.items ?? []).filter((it) => !it.delGruppe || !valgt || it.delGruppe === valgt);
		svc.sections.splice(at, 0, { title: tsec.title, delGruppe: tsec.delGruppe, alternativer: secAlternativer(tsec), items: items.map(instantiate) });
	}
}

export function newBlankTemplate(name) {
	return {
		id: uid(), kind: 'template', name,
		sections: [{ title: 'I. Samling', items: [] }]
	};
}

/* ---------- lagring ---------- */

/** Electron: lokale maler som skal migreres fra localStorage til disk ved oppstart. */
export let pendingLocalTemplates = [];


export function loadStore() {
	// prekenforberedelse på/av (innstillinger)
	window.liturgi?.dbGet?.('forbModul')?.then?.((r) => {
		app.forbModul = (r?.value ?? '0') === '1';
	});
	window.liturgi?.dbGet?.('vimModus')?.then?.((r) => {
		app.vimModus = (r?.value ?? '1') === '1';
		// touch-enheter (primært peker: coarse): vim automatisk AV —
		// skjermstørrelsen styrer ikke dette, så smale desktop-vinduer beholder vim
		app.vimAktiv = app.vimModus && !mobil.pekerGrovt;
	});
		window.liturgi?.dbGet?.('cm6Modus')?.then?.((r) => {
			// eksplisitt valg vinner; ny installasjon = av (manuell aktivering)
			app.cm6Modus = (r?.value ?? '0') === '1';
		});
		window.liturgi?.dbGet?.('cm6Hybrid')?.then?.((r) => {
			app.cm6Hybrid = (r?.value ?? '0') === '1';
		});
	window.liturgi?.dbGet?.('cm6VerktoyFlytende')?.then?.((r) => {
		// touch-enheter: flytende verktøylinje automatisk AV (fullscreen-
		// redigeringen har fast verktøylinje i hodet)
		app.cm6VerktoyFlytende = (r?.value ?? '0') === '1' && !mobil.pekerGrovt;
	});
	window.liturgi?.dbGet?.('forbRediger')?.then?.((r) => {
		app.forbRediger = (r?.value ?? '0') === '1';
	});
	window.liturgi?.dbGet?.('forbFiler')?.then?.((r) => {
		app.forbFiler = lesForbFiler(r?.value);
	});
	window.liturgi?.dbGet?.('forbFmt')?.then?.((r) => {
		app.forbFmt = r?.value === 'docx' ? 'docx' : 'md';
	});
	window.liturgi?.dbGet?.('forbMaler')?.then?.((r) => {
		try { app.forbMaler = JSON.parse(r?.value || '{}'); } catch { app.forbMaler = {}; }
	});
	window.liturgi?.dbSet?.('prekenforberedelseAktiv', null)?.catch?.(() => {}); // gammel nøkkel ryddes
	try { app.sisteFaner = JSON.parse(localStorage.getItem('liturgi-siste-faner') ?? '{}') ?? {}; } catch { app.sisteFaner = {}; }
	if (erElectron()) {
		window.liturgi?.dbGet?.('sisteFaner')?.then?.((r) => {
			if (r?.value && typeof r.value === 'object') app.sisteFaner = r.value;
		});
		// maler: innebygde + lokale fra ~/.config/Liturgi/maler (lastes async av fileio)
		// gamle lokale maler i localStorage migreres til maler-mappen én gang
		try {
			const s = JSON.parse(localStorage.getItem(LS_KEY) ?? '{}');
			const builtinNames = new Set(BUILTIN_TEMPLATES.map((bt) => bt.name));
			pendingLocalTemplates = (s.templates ?? []).filter(
				(t) => !t.builtinKey && !builtinNames.has(t.name)
			);
		} catch { pendingLocalTemplates = []; }
		app.templates = []; // maler lastes fra disk (maler/originaler + maler/brukermaler)
		app.services = [];
		persist();
		return;
	}
	try {
		const raw = localStorage.getItem(LS_KEY);
		if (raw) {
			const s = JSON.parse(raw);
			// normaliser: gamle/korraupte entries skal ikke krasje oppstarten
			app.templates = (s.templates ?? []).filter((t) => t && typeof t === 'object');
			for (const t of app.templates) {
				t.sections ??= [];
				t.id ??= 'mal-' + Math.random().toString(36).slice(2, 10);
				t.name ??= 'Uten navn';
			}
			// Electron: gudstjenester bor som filer på disk, ikke i localStorage
			if (!erElectron()) app.services = s.services ?? [];
		}
	} catch {
		app.templates = [];
		app.services = [];
	}
	// rydd opp i gamle/dupliserte maler (f.eks. fra vanilla-versjonen som deler lagringsnøkkel):
	// 1) dropp kopier av de innebygde malene som mangler builtinKey (samme navn)
	const builtinNames = new Set(BUILTIN_TEMPLATES.map((bt) => bt.name));
	app.templates = app.templates.filter(
		(t) => t.builtinKey || !builtinNames.has(t.name)
	);
	// 2) dropp maler med duplisert id (behold evt. innebygd versjon)
	app.templates.sort((a, b) => (b.builtinKey ? 1 : 0) - (a.builtinKey ? 1 : 0));
	const seenIds = new Set();
	app.templates = app.templates.filter((t) => {
		if (seenIds.has(t.id)) return false;
		seenIds.add(t.id);
		return true;
	});
	// 3) dropp gudstjenester med duplisert id
	const seenSvc = new Set();
	app.services = app.services.filter((s) => {
		if (seenSvc.has(s.id)) return false;
		seenSvc.add(s.id);
		return true;
	});
	for (const bt of BUILTIN_TEMPLATES) {
		// runde 6 punkt 11: match på seed-ID (ikke builtinKey — builtin-malene
		// har ingen, og undefined === undefined traff første vilkårlige mal:
		// alle 8 ble bakt ned i én med feil innhold)
		const stored = app.templates.find((t) => t.id === bt.id);
		// samme original-avgrensning som Electron-seedingen (hovedgudstjenesten
		// og gravferdsordningen er originaler uten erOriginal-flagg i seed)
		const erOrig = bt.erOriginal || /hovedgudstjeneste|gravferd/i.test(bt.name);
		if (!stored) {
			const copy = JSON.parse(JSON.stringify(bt));
			copy.erOriginal = erOrig;
			for (const sec of (copy.sections ?? [])) for (const it of (sec?.items ?? [])) migrateItem(it);
			app.templates.push(copy);
		} else {
			if (JSON.stringify(stored.sections) !== JSON.stringify(bt.sections)) {
				// innebygd mal er oppdatert – erstatt strukturen (navn og egne maler røres ikke)
				stored.sections = JSON.parse(JSON.stringify(bt.sections));
			}
			if (!erElectron() && (stored.name !== bt.name || stored.erOriginal !== bt.erOriginal)) {
				// web (runde 6 punkt 11): gamle localStorage-kopier kan ha feil navn/
				// innhold fra vanilla-versjonen — innebygde maler resettes fullt ut.
				// (Inni else-greinen: nypushede kopier er allerede rene fra seed.)
				stored.name = bt.name;
				stored.sections = JSON.parse(JSON.stringify(bt.sections));
				stored.erOriginal = erOrig;
			}
		}
	}
	// migrer eksisterende brukerdata til eksplisitte rollemarkører
	for (const t of app.templates) for (const sec of (t.sections ?? [])) for (const it of (sec?.items ?? [])) migrateItem(it);
	for (const s of app.services) for (const sec of (s.sections ?? [])) for (const it of (sec?.items ?? [])) migrateItem(it);
	// runde 6 punkt 13/14 (web): CM6-redigering PÅ som standard (ingen
	// tekniske hindringer) — men Innstillinger kan styre det selv (lagres i
	// localStorage); prekenforberedelse AV (modulen krever Mac-appens filer).
	try {
		const c6 = localStorage.getItem('liturgi-cm6-modus');
		app.cm6Modus = c6 == null ? true : c6 === '1';
	} catch { app.cm6Modus = true; }
	app.forbModul = false;
	// touch-enheter: vim og flytende verktøylinje automatisk AV (mobil-
	// fullscreen-redigeringen har fast verktøylinje i hodet)
	if (mobil.pekerGrovt) {
		app.vimAktiv = false;
		app.cm6VerktoyFlytende = false;
	} else {
		app.vimAktiv = app.vimModus;
	}
	persist();
}

let faneLagreT = null;
/** Lagre siste aktive fane per dokument (db i electron, localStorage i web). */
export function huskFane(noekkel, visning) {
	if (!noekkel || !visning) return;
	app.sisteFaner[noekkel] = visning;
	clearTimeout(faneLagreT);
	faneLagreT = setTimeout(() => {
		// reaktive proxies kan ikke klones gjennom IPC — send en ren kopi
		if (erElectron()) window.liturgi?.dbSet?.('sisteFaner', JSON.parse(JSON.stringify(app.sisteFaner)));
		else { try { localStorage.setItem('liturgi-siste-faner', JSON.stringify(app.sisteFaner)); } catch {} }
	}, 400);
}

/** Siste fane for et dokument (eller null). */
export function hentFane(noekkel) {
	return noekkel ? (app.sisteFaner[noekkel] ?? null) : null;
}

/** Stabil noekkel for et apent dokument (fil-sti i electron, id i web). */
export function dokNoekkel(obj, kind) {
	if (!obj) return '';
	return (kind ?? '') + ':' + (obj.filePath ?? obj.id ?? obj.__åpenId ?? obj.name ?? '');
}

/** Angre siste endring i den åpne gudstjenesten (26.12): fjern nyeste
 *  historikk-snapshot og gjenopprett den forrige. Gir toast med resultatet. */
export function angreTjeneste() {
	const o = app.current;
	if (!o || o.kind === 'template') { toast?.info?.('Ingenting å angre'); return false; }
	// pop fjerner den NYESTE snapshot-en; forrige (= ny siste) er tilstanden
	// før siste endring — den gjenopprettes. (peek før pop ga nyeste = samme
	// som pop — angre gjorde da ingenting; funnet i sim 26.12.)
	// nøkkelen er dokNoekkel (filePath for fil-tjenester i Mac-appen, id for
	// web) — før ble bare o.id brukt, og fil-åpnede tjenester hadde ingen
	// historikk i det hele tatt ('Ingenting å angre' etter ledd-sletting)
	const nokkel = dokNoekkel(o, o.kind);
	const { nyeste, forrige } = forberedAngre(popHistorikk, peekHistorikk, nokkel);
	const plan = angrePlan(nyeste, forrige, app.services, o);
	if (plan.tom) {
		if (nyeste) pushHistorikk(nokkel, nyeste); // legg tilbake — ingenting å gå til
		toast?.info?.('Ingenting å angre for «' + (o.name ?? 'gudstjenesten') + '»');
		return false;
	}
	const kopi = JSON.parse(JSON.stringify(plan.tilstand));
	if (plan.inPlace) {
		// fil-tjeneste (Mac): den lever bare i åpneTjenester — erstatt
		// INNHOLDET i det åpne objektet (referansen brukes av visningen)
		const filePath = o.filePath;
		for (const k of Object.keys(o)) delete o[k];
		Object.assign(o, kopi);
		o.filePath = filePath;
		o.kind = o.kind ?? 'service';
		o.__dirty = true;
		app.current = o;
	} else {
		app.services[plan.idx] = kopi;
		app.current = kopi;
	}
	markDirty();
	toast?.success?.('Angret — tilstanden før siste endring er gjenopprettet');
	return true;
}

export function persist() {
	// Electron: maler bor på disk (~/.config/Liturgi/maler), gudstjenester som filer
	localStorage.setItem(
		LS_KEY,
		JSON.stringify(erElectron() ? {} : { templates: app.templates, services: app.services })
	);
	app.dirty = false;
}

/* Autolagring: hook injisert av fileio.svelte.js (setAutoLagreFn) for å unngå
 * sirkulær import — markDirty kalles fra hele appen, autolagringen trenger
 * skrivefunksjonene i fileio. */
let autoLagreFn = null;
export function setAutoLagreFn(fn) { autoLagreFn = fn; }

export function markDirty() {
	// 26.12: historikk-snapshot ved hver innholdsendring (angre med ⌘Z)
	try { pushHistorikk(dokNoekkel(app.current, app.current?.kind) || null, app.current?.kind === 'template' ? null : app.current); } catch { }
	app.dirty = true;
	if (app.current) app.current.__dirty = true;
	// dirty-status på listeraden — reaktivt (objektets eget __dirty er upålitelig i templaten)
	const e = entryFor(app.current);
	if (e) e.dirty = true;
	const m = malEntryFor(app.current);
	if (m) m.dirty = true;
	window.liturgi?.setDirty?.(true);
	autoLagreFn?.();
}

/** Finn «åpne gudstjenester»-oppføringen for et dokument (åpenId er stabil; identitet er det ikke). */
export function entryFor(obj) {
	const id = obj?.__åpenId;
	return app.åpneTjenester.find((x) => (id != null && x.åpenId === id) || x.obj === obj);
}

/** Hold hovedprosessen oppdatert om dirty-flagget (avsluttingsbekreftelse). */
export function syncDirty() {
	window.liturgi?.setDirty?.(!!app.dirty);
}

/* ---------- CRUD ---------- */

/** Generisk lenke-synk: seksjoner med __lenket { malId, tittel } fyller/
 *  fornyer innholdet sitt fra malen ved åpning (samme idé som den
 *  hardkodede dåp-i-HG-lenken, men generelt). */
export function synkLenkedeSeksjoner(o) {
	if (!o?.sections) return;
	for (const sec of o.sections) {
		const l = sec.__lenket;
		if (!l?.malId || !l?.tittel) continue;
		const mal = app.templates.find((t) => t.id === l.malId);
		const kilde = mal?.sections?.find((s) => s.title === l.tittel);
		if (!kilde) continue;
		// bare skriv ved faktisk endring (hindrer reaktiv self-loop ved kall fra effekter)
		const nytt = JSON.stringify(kilde.items ?? []);
		// tittelen beholdes fra dokumentet («Dåp» — ikke malens lange tittel);
		// kun innholdet lenkes
		if (JSON.stringify(sec.items ?? []) !== nytt) sec.items = JSON.parse(nytt);
	}
}

export function openService(id) {
	// 26.12: baseline-snapshot av den åpnete tilstanden (angre-basis)
	try {
		const base = app.services.find((x) => x.id === id) ?? null;
		if (base) pushHistorikk(dokNoekkel(base, 'service'), base);
	} catch { }
	const s = app.services.find((x) => x.id === id);
	if (!s) return;
	synkLenkedeSeksjoner(s);
	app.current = s;
	app.kind = 'service';
}

export function openTemplate(id) {
	const t = app.templates.find((x) => x.id === id);
	if (!t) return;
	registrerÅpenMal(t, false);
}

/** Finn «Åpne maler»-oppføringen for et mal-dokument (stabil id — identitet er
 *  upålitelig: app.current er en reaktiv proxy, obj-referansen er det ikke). */
export function malEntryFor(obj) {
	const id = obj?.__åpenMalId;
	return app.åpneMaler.find(
		(x) => (id != null && x.åpenMalId === id)
			|| x.obj === obj
			// NB: identitet holder ikke — loadTemplatesFromDisk erstatter
			// mal-objektene ved hver Maler-visning. Match på malens stabile id,
			// ellers kommer duplikat-oppføringer (samme m.obj.id to ganger i
			// sidemenyen) og Sidebar sitt keyed each krasjer Svelte.
			|| (x.obj?.id != null && x.obj.id === obj?.id)
			|| (x.obj?.name && x.obj.name === obj?.name && !obj?.filePath)
	);
}

/** Registrer et mal-dokument som åpent (importeres av malverktoy.svelte.js). */
export function registrerÅpenMal(obj, dev) {
	obj.visInstr = obj.visInstr ?? true;
	obj.visRoles = obj.visRoles ?? true;
	obj.visSalmeinfo = obj.visSalmeinfo ?? true;
	// NB: vanlig tellbar egenskap — ikke-tellbare (defineProperty) forsvinner gjennom
	// $state-proxyen. Fjernes ved lagring (currentJson + malverktoy HELPER_FELTER).
	if (!obj.__åpenMalId) obj.__åpenMalId = uid();
	let e = malEntryFor(obj);
	if (!e) {
		e = { obj, åpenMalId: obj.__åpenMalId, name: obj.name ?? '', dev: !!dev, dirty: false };
		app.åpneMaler.push(e);
	} else {
		e.obj = obj; // frisk objekt-identitet (loadTemplatesFromDisk erstatter dem)
		e.dev = !!dev;
	}
	const sider = ['maler', 'bibliotek', 'innstillinger', 'kirkeaar', 'forberedelse', 'malverktoy'];
	if (sider.includes(app.visning)) app.tilbakeVisning = app.visning;
	app.visning = hentFane(dokNoekkel(obj, 'template')) ?? 'editor';
	app.current = obj;
	app.kind = 'template';
}

export function closeEditor() {
	// fjern gudstjenesten/malen fra «åpne»-listene — alle lukkeveier går hit
	if (app.kind === 'service' && app.current) {
		const e = entryFor(app.current);
		if (e) app.åpneTjenester.splice(app.åpneTjenester.indexOf(e), 1);
	}
	if (app.kind === 'template' && app.current) {
		const m = malEntryFor(app.current);
		if (m) app.åpneMaler.splice(app.åpneMaler.indexOf(m), 1);
	}
	app.current = null;
	app.kind = null;
	// Tilbake-navigasjon: returner til siden brukeren sto på da dokumentet
	// ble åpnet (f.eks. Maler-siden i biblioteksmodulen) — ikke blindt hjem.
	const side = app.visning;
	const gyldigSide = ['maler', 'bibliotek', 'innstillinger', 'kirkeaar', 'forberedelse', 'malverktoy'];
	if (gyldigSide.includes(side)) app.visning = side;
	else { app.visning = app.tilbakeVisning ?? 'hjem'; app.tilbakeVisning = null; }
	app.isolertEksport = false;
}

export function deleteService(id) {
	app.services = app.services.filter((x) => x.id !== id);
	if (app.current && app.current.id === id) closeEditor();
	persist();
}

export function deleteTemplate(id) {
	app.templates = app.templates.filter((x) => x.id !== id);
	if (app.current && app.current.id === id) closeEditor();
	persist();
}

export function saveAsTemplate(name) {
	const t = {
		id: uid(), kind: 'template', name: name || app.current.name,
		liturgiType: app.current.liturgiType ?? 'gudstjeneste',
		sections: JSON.parse(JSON.stringify(app.current.sections)).map((sec) => ({
			title: sec.title,
			items: sec.items.map((x) => ({
				id: x.tplId ?? x.id, type: x.type, heading: x.heading, optional: x.optional, valgStandard: x.valgStandard,
				text: x.text, instr: x.instr, alts: x.alts, selAlt: x.selAlt, role: x.role ?? ''
			}))
		}))
	};
	app.templates.push(t);
	persist();
}

export function createService(name, date, tplId, include, kirkeaar, tekster, valgLedd = null, valgtGruppe = null, navneValg = null) {
	const tpl = app.templates.find((t) => t.id === tplId);
	if (!tpl) return null;
	const s = newServiceFromTemplate(tpl, include, valgLedd, valgtGruppe);
	s.visInstr = true;
	s.visRoles = true;
	s.visSalmeinfo = true;
	s.notater = ''; // notatfeltet på Oversikt-fanen
	// navneforslag: tom navn → «[dato] - [gudstjeneste|Gravferd] - [Kirkeårsdag]»
	// (kirkeårsdag bare for gudstjenester — gravferd har ingen)
	const typeNavn = s.liturgiType === 'gravferd' ? 'Gravferd' : s.liturgiType === 'vigsel' ? 'Vigsel' : 'Gudstjeneste';
	const navneDeler = [date, typeNavn, kirkeaar?.name].filter(Boolean);
	s.name = name || (navneDeler.length > 1 ? navneDeler.join(' - ') : tpl.name);
	s.date = date;
	// dynamiske felter (26.12): verdiene fra 'Kirke og avdøde'-navnemåten
	// (o.dynamiske fyller {{felt:...}}-tokens i leddtekstene, kan endres i Oversikten)
	s.dynamiske = navneValg?.maate === 'kirkeAvdoed'
		? { 'avdøde': navneValg.avdoede ?? '', 'kirke': navneValg.kirke ?? '' }
		: {};
	applyKirkeaar(s, kirkeaar, tekster);
	// gravferdens tekstgruppe-ledd: dynamisk innledning («Det står skrevet i …»)
	// — MÅ kjøre før erElectron()-tidligreturen, ellers fikk tjenester opprettet
	// i appen aldri innledningen (bare web-opprettelsen fikk den; 26.12)
	for (const sec of (s.sections ?? [])) for (const it of (sec.items ?? [])) {
		try { oppdaterSkriftlesningInnledning(it); } catch { }
	}
	if (erElectron()) {
		// gudstjenester lagres som fil — ligger i minnet til «Lagre»
		if (!s.__åpenId) Object.defineProperty(s, '__åpenId', { value: uid(), enumerable: false });
		app.current = s;
		app.kind = 'service';
		// 22.12 (brukerrapport): visningen må UT av modulen den ble opprettet
		// fra — fra Innstillinger forble visningen 'innstillinger' og
		// modul-headeren hang igjen (Innstillinger + dens faner) mens
		// gudstjenesten var åpen i innholdet
		app.visning = 'editor';
		app.dirty = true;
		window.liturgi?.setDirty?.(true);
		if (!app.åpneTjenester.some((x) => x.åpenId === s.__åpenId)) {
			app.åpneTjenester.push({ obj: app.current, name: s.name, path: null, åpenId: s.__åpenId, dirty: true });
		}
		return s;
	}

	app.services.push(s);
	persist();
	try { pushHistorikk(dokNoekkel(s, 'service'), s); } catch { } // angre-baseline
	openService(s.id);
	return s;
}

/** Bønne-formatering og dynamisk dagens-bønn-logikk ligger i dagens-bonn.js
 *  (ren modul — enhetstestbar uten runes); re-eksporteres her. */
export { formaterBønn } from './dagens-bonn.js';
import { markerHentet } from './kopi-status.js';

/** Opprett en gudstjeneste fra en tidligere («Opprett fra gudstjeneste»).
 *  Ledd-id-ene bevares slik at eksportvalg, delvalg, koblinger (bibeltekster/
 *  dagensBønn) og dyn-alternativer følger med. Dynamisk innhold OPPDATERES
 *  IKKE automatisk — kopiertFra-loggen driver indikatoren i høyre
 *  sidemeny (kopi-status.js); hent-på-nytt i kommandosenteret markerer ferskt.
 *  Vedleggsfilene kopieres inn i tmp-mappen (kopi — originalen beholder sine). */
export async function opprettFraService(svc, { dato, navn } = {}) {
	if (!svc) return null;
	const s = JSON.parse(JSON.stringify(svc, (k, v) => (k === '__dirty' || k === 'filePath' ? undefined : v)));
	s.id = uid();
	s.kind = 'service';
	s.__dirty = true;
	s.date = dato ?? svc.date ?? '';
	s.name = navn || ((s.date ? s.date + ' - ' : '') + (svc.name || 'gudstjeneste') + ' (kopi)');
	s.filePath = undefined;
	s.kopiertFra = { dato: svc.date ?? '', kirkeaar: svc.kirkeaar?.name ?? null, bibelHentet: false, bonnHentet: false };
	// originalens kirkeårsdag gjelder ikke lenger som manuelt valg når datoen
	// er endret — ellers henter «på nytt» den GAMLE dagens tekster
	if (s.date !== (svc.date ?? '')) s.kirkeaar = null;
	app.services.push(s);
	// 22.12: kopien registreres i «Åpne gudstjenester» med en gang (path: null
	// til den lagres) — før måtte den lagres først og åpnes fra Sist brukt
	if (erElectron()) {
		if (!s.__åpenId) Object.defineProperty(s, '__åpenId', { value: uid(), enumerable: false });
		if (!app.åpneTjenester.some((x) => x.åpenId === s.__åpenId)) {
			app.åpneTjenester.push({ obj: s, name: s.name, path: null, åpenId: s.__åpenId, dirty: true });
		}
		window.liturgi?.setDirty?.(true);
	}

	const filer = [];
	for (const sec of (s.sections ?? [])) for (const it of (sec.items ?? [])) for (const v of (it.vedlegg ?? [])) if (v.fil) filer.push(v.fil);
	if (filer.length && svc.filePath && window.liturgi?.vedleggKopiTilTmp) {
		try {
			const r = await window.liturgi.vedleggKopiTilTmp(svc.filePath, filer);
			if (r?.ok && r.flyttet) {
				for (const sec of (s.sections ?? [])) for (const it of (sec.items ?? [])) for (const v of (it.vedlegg ?? [])) {
					if (r.flyttet[v.fil]) v.fil = r.flyttet[v.fil];
				}
			}
		} catch { /* vedlegg er valgfrie — kopien opprettes uansett */ }
	}
	persist();
	openService(s.id);
	return s;
}

/** Fyll inn dagens bønn og bibeltekster fra kirkeåret i en ny gudstjeneste. */
export function applyKirkeaar(svc, k, tekster) {
	if (!k) return;
	svc.kirkeaar = { name: k.name, color: k.color, periodInfo: k.periodInfo, period: k.period, series: k.series };

	// Prefasjon (NBM 2020): sorter kirkeårsbestemte alternativer og velg
	// aktuell kirkeårs-prefasjon automatisk (brukerkrav des 2026 — gjelder
	// KUN prefasjonen; øvrig kirkeårsinnhold spør brukeren først)
	const pref = oppdaterPrefasjoner(svc, k);

	// Dagens bønn: kobling fra malen (dagensBønn) + leddtittel-heuristikken —
	// alt samlet i oppdaterDagensBønn (dyn-alternativ byttes ut på stedet)
	oppdaterDagensBønn(svc, k);

	for (const sec of svc.sections) {
		for (const it of sec.items) {
			const h = (it.heading || '').toLowerCase();
			const erIngress = h.includes('ingress');
			// dynamisk kobling fra malen (Bibeltekster-fanen) styrer først
			const kobling = (svc.bibeltekster ?? []).find((b) => b.leddId === it.id);
			if (kobling) {
				const nokkel = kobling.lesning;
				const ref = nokkel === 'E' ? k.E : nokkel === 'L2' ? k.L2 : k.L1;
				if (ref) {
					fyllLesning(it, ref, tekster?.[nokkel], nokkel === 'E');
					if (nokkel === 'L1') it.instr = tekstrekkeInstr(it.instr, k.series);
					continue;
				}
			}
			if (h.includes('dagens bønn')) {
				// håndtert av oppdaterDagensBønn over
			} else if (h.includes('første lesning') && !erIngress && k.L1) {
				fyllLesning(it, k.L1, tekster?.L1);
				it.instr = tekstrekkeInstr(it.instr, k.series);
			} else if (h.includes('andre lesning') && !erIngress && k.L2) {
				fyllLesning(it, k.L2, tekster?.L2);
			} else if (h.includes('evangelium') && !erIngress && k.E) {
				fyllLesning(it, k.E, tekster?.E, true);
			}
		}
	}
	delete svc.kopiertFra; // innholdet er nettopp hentet for denne dato/kirkeårsdagen
	return pref.valgte.length ? pref.valgte[0] : null;
}

/** Hent dagens bønn fra kirkeåret på nytt i en åpnet gudstjeneste
 *  (dagens-bønn-koblinger + leddtittel-heuristikken; bibeltekstene røres ikke).
 *  Dynamiske alternativer byttes ut på stedet (samme dyn-id) — aldri nye.
 *  Returnerer antall oppdaterte ledd; kaster hvis kirkeårsdagen ikke finnes. */
export async function hentBønnPåNytt(svc) {
	if (!svc) return 0;
	const k = dagForTjeneste(svc);
	if (!k) throw new Error('Ingen kirkeårsdag funnet for ' + (svc.date ?? 'ukjent dato'));
	await hentTekster(k.day, await lesTeksterCache(), k.series); // sikre frisk henting/cache
	const n = oppdaterDagensBønn(svc, k);
	markerHentet(svc, 'bonn');
	return n;
}

/** Hent bibeltekstene fra kirkeåret på nytt i en åpnet gudstjeneste
 *  (lesningsledd + dynamiske koblinger; Dagens bønn røres ikke).
 *  Returnerer antall fylte lesninger; kaster hvis kirkeårsdagen ikke finnes. */
export async function hentBibelteksterPåNytt(svc) {
	if (!svc) return 0;
	// Manuelt valgt kirkeårsdag (svc.kirkeaar) vinner over datoens nærmeste
	// dag — ellers overskrives f.eks. Julaften med 4. s. i advent på 18. des.
	const k = dagForTjeneste(svc);
	if (!k) throw new Error('Ingen kirkeårsdag funnet for ' + (svc.date ?? 'ukjent dato'));
	const tekster = await hentTekster(k.day, await lesTeksterCache(), k.series);
	const erLesningsLedd = (x) => {
		const h = (x.heading || '').toLowerCase();
		return x.type === 'lesning' ||
			(!h.includes('ingress') && (h.includes('første lesning') || h.includes('andre lesning') || h.includes('evangelium')));
	};
	let n = 0;
	for (const sec of svc.sections) {
		for (const x of sec.items) {
			if (!erLesningsLedd(x)) continue;
			const kobling = (svc.bibeltekster ?? []).find((b) => b.leddId === x.id);
			const lesning = kobling?.lesning ??
				((x.heading || '').toLowerCase().includes('evangelium') ? 'E'
					: (x.heading || '').toLowerCase().includes('andre lesning') ? 'L2' : 'L1');
			const ref = lesning === 'E' ? k.E : lesning === 'L2' ? k.L2 : k.L1;
			if (!ref) continue;
			fyllLesning(x, ref, tekster?.[lesning], lesning === 'E');
			if (lesning === 'L1') x.instr = tekstrekkeInstr(x.instr, k.series);
			n++;
		}
	}
	markerHentet(svc, 'bibel');
	return n;
}

/** Tekstrekken i instruksjonen: erstatt en eksisterende 'Tekstrekke X' i stedet
 *  for å legge på enda en hver gang tekstene hentes på nytt (brukerønske 26.12). */
function tekstrekkeInstr(instr, rekke) {
	const rensket = (instr ?? '').replace(/\s*Tekstrekke [A-Z0-9]+/g, '').replace(/\s{2,}/g, ' ').trim();
	return (rensket ? rensket + ' ' : '') + 'Tekstrekke ' + rekke;
}

export function sortedServices() {
	return [...app.services].sort(
		(a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.name.localeCompare(b.name)
	);
}



