<script>
	import { untrack } from 'svelte';
	import { app, markDirty } from '$lib/store.svelte.js';
	import { mobil } from '$lib/mobil.svelte.js';
	import { Toggle } from '@ui-sdk/svelte/toggle';
	import { saveCurrent, saveCurrentToFile } from '$lib/fileio.svelte.js';
	import { rasteriserPdf, exportWord, exportPptx, buildPdfBase64, byggSlidePlan, byggPdfSider, nlDate, safeName, roleSegments, splitChunks, delPptSider, delPptSegs, flytAvsnitt, stripNotat, lysbildeTallFor } from '$lib/export.js';
	import { lookupKirkeaar } from '$lib/kirkeaar.js';
	import { vedleggProfil, vedleggSetProfil } from '$lib/vedlegg.js';
	import { tilKode, lesKode, kodeFor, standardFor, skrivKode, nesteKode, speilInnhold } from '$lib/eksport-valg.js';
	import { prompt } from '$lib/modal.svelte.js';
	import { openContextMenu } from '$lib/contextmenu.svelte.js';
	import { litHtml, leddTekst, salmeTekst } from '$lib/lit.js';
	import IkonKnapp from '$lib/IkonKnapp.svelte';
	import { mdi } from '$lib/mdi.js';
	import { toast } from 'svelte-sonner';

	const isElectron = typeof window !== 'undefined' && !!window.liturgi?.isElectron;

	const INNBYGGET = ['Prest', 'Medarbeider', 'Menighet', 'Skjerm'];

	let egneProfiler = $state([]);   // egendefinerte profilnavn (i databasen)
	// eksport-profilen huskes mellom undermodulene (og mellom skter): bytt gjerne
	// tilbake til redigeringen - profilen du var i er fortsatt valgt nr du kommer tilbake
	let aktiv = $state((() => {
		try { return localStorage.getItem('eks-aktiv-profil') || 'Prest'; } catch { return 'Prest'; }
	})());
	let valg = $state({});           // per profil per dokument: { nokkel: bool }
	let visInnhold = $derived(app.eksVisInnhold);
	// PPTX-forhåndsvisning (undermodul): slidene som HTML
	let pptSlides = $state([]); // [{ big, tekstStorrelse, tittelStorrelse, deler }]
	// formater = GLOBALS for eksporten (hele eksporten, alle profiler):
	// word/pdf/pptx + lysbildemanus. Blanke sider er Skjerm-profilens eget valg.
	let formater = $state({ word: true, pptx: false, pdf: false, lysManus: false, mp: false, mpPy: false });
	let appFormater = $state({ word: true, pptx: false, pdf: false, lysManus: false, mp: false, mpPy: false }); // app-standard (DB)
	let appInnst = $state(null); // app-standard for profil-innstillingene (DB, kun nye dokumenter)
	// ALLE eksportinnstillingene lagres per profil i o.eksportInnst[profil]
	// (instr, salmeinfo, tomSlide, visTittel, tekstSkala, tittelSkala, ekstra,
	// leddtitler, lysBakgrunn, justering, lysManus + de gamle: tittel,
	// visAvsnittstitler, storrelse, kolonner, marger, avstand, korteTitler).
	// Leses med getInnst()/setInnst() nedenfor - ingen egne $state-er. Skjerm-
	// profilens ppt-valg ligger under 'Skjerm'. Redigeringsmodulens visnings-
	// valg (o.visInstr/o.visSalmeinfo/o.visRoles) gjelder KUN redigeringen.
	let pptVersjon = $state(0);         // økes ved utvalgsendring — live-oppdaterer slidevisningen
	let visNotater = $state(false);     // notatvisning: notatfelt ved siden av hver slide
	let pptZoom = $state(1);            // zoom på lysbildevisningen (localStorage ppt-zoom)
	try {
		const z = localStorage.getItem('ppt-zoom');
		if (z !== null) pptZoom = Math.min(2, Math.max(0.5, +z || 1));
	} catch {}
	let eksporterer = $state(false);
	let nyProfilNavn = $state('');
	let zoomNivå = $state(1.5); // kun visning (lagres i lokalStorage) — 150 % er ny standard
	try {
		const lagret = localStorage.getItem('eks-zoom2') ?? localStorage.getItem('eks-zoom');
		if (lagret !== null) zoomNivå = +lagret || 1.5; // gammel nøkkel med 1 (gammel standard) migreres ikke — 1,5 gjelder
		else localStorage.removeItem('eks-zoom');
		// Responsiv fase D: på små skjermer startes zoomen passet til bredden
		// (150 % standard ga sår på 390 px); brukerens egne lagredte valg får stå
		if (lagret === null && typeof window !== 'undefined' && window.innerWidth < 700) {
			zoomNivå = 0.7;
		}
	} catch {}
	function zoom(v) {
		const inner = document.querySelector('#eks-forhvisning .eks-forh-inner');
		if (!inner) { zoomNivå = v; try { localStorage.setItem('eks-zoom2', String(v)); } catch {} return; }
		// anker: siden (og relativ posisjon i den) som er midt i visningen følger med ved zoom
		const sider = [...inner.querySelectorAll('.eks-side')];
		const midt = inner.scrollTop + inner.clientHeight / 2;
		let idx = 0, rel = 0.5;
		for (let i = 0; i < sider.length; i++) {
			const top = sider[i].offsetTop - inner.offsetTop, h = sider[i].offsetHeight + 18;
			if (midt >= top) { idx = i; rel = Math.min(1, Math.max(0, (midt - top) / h)); }
		}
		zoomNivå = v;
		try { localStorage.setItem('eks-zoom2', String(v)); } catch {}
		requestAnimationFrame(() => {
			const s = [...inner.querySelectorAll('.eks-side')][idx];
			if (s) inner.scrollTop = Math.max(0, s.offsetTop - inner.offsetTop + rel * (s.offsetHeight + 18) - inner.clientHeight / 2);
		});
	}
	// pinch-to-zoom (trackpad) + dra for å panorere i visningen
	// koblet rulling mellom venstre liste og forhåndsvisningen (kan slås av i menyen)
	let kobletLås = 0;
	// engangsflagg: den programmatiske scrollen skal ikke utløse tilbake-rulling
	// (tids-lås alene sviktet ved scroll-momentum — siden "låste" seg fast)
	let hoppOver = { liste: false, visning: false };
	function fraForhvisning() {
		if (!app.eksKoblet || Date.now() < kobletLås) return;
		if (hoppOver.visning) { hoppOver.visning = false; return; }
		const liste = document.querySelector('.eksport-liste');
		if (!liste) return;
		if (aktiv === 'Skjerm') {
			// lysbildene ↔ leddlisten: finn øverste synlige slide → slotten → raden
			const sider = [...document.querySelectorAll('#eks-ppt .ppt-side')];
			if (!sider.length) return;
			const vp = sider[0].parentElement.getBoundingClientRect();
			let idx = 0;
			sider.forEach((s, i) => { if (s.getBoundingClientRect().top <= vp.top + 40) idx = i; });
			const slot = slotForSlide(idx);
			if (!slot) return;
			const rad = liste.querySelector('.eksport-rad[data-slot="' + slot + '"]');
			if (rad) { hoppOver.liste = true; rullTil(rad); }
			return;
		}
		const inner = document.querySelector('#eks-forhvisning .eks-forh-inner');
		if (!inner) return;
		const topp = inner.scrollTop + 40;
		const kart = window.__eksSecSider ?? {};
		let sec = null;
		for (const [s, p] of Object.entries(kart).map(([s, p]) => [+s, p]).sort((a, b) => a[1] - b[1])) {
			const el = inner.querySelectorAll('.eks-side')[p - 1];
			if (el && el.offsetTop - inner.offsetTop <= topp) sec = s;
		}
		if (sec == null) return;
		const hode = liste.querySelector(`.eksport-seksjon[data-sec="${sec}"]`);
		if (hode) { hoppOver.liste = true; liste.scrollTop = Math.max(0, hode.offsetTop - liste.offsetTop - 6); }
	}
	function fraListe() {
		if (!app.eksKoblet || Date.now() < kobletLås) return;
		if (hoppOver.liste) { hoppOver.liste = false; return; }
		const liste = document.querySelector('.eksport-liste');
		if (!liste) return;
		const topp = liste.scrollTop + 40;
		if (aktiv === 'Skjerm') {
			// leddlisten ↔ lysbildene: finn øverste synlige leddrad → slotten → sliden
			let slot = null;
			for (const rad of liste.querySelectorAll('.eksport-rad[data-slot]')) {
				if (rad.offsetTop - liste.offsetTop <= topp && pptSlidePos[rad.dataset.slot] !== undefined) slot = rad.dataset.slot;
			}
			if (slot == null) return;
			const idx = pptSlidePos[slot];
			const el = [...document.querySelectorAll('#eks-ppt .ppt-side')][idx];
			if (el) { hoppOver.visning = true; rullTil(el); }
			return;
		}
		const inner = document.querySelector('#eks-forhvisning .eks-forh-inner');
		if (!inner) return;
		let sec = null;
		for (const hode of liste.querySelectorAll('.eksport-seksjon[data-sec]')) {
			if (hode.offsetTop - liste.offsetTop <= topp) sec = +hode.dataset.sec;
		}
		if (sec == null) return;
		const el = inner.querySelectorAll('.eks-side')[window.__eksSecSider?.[sec] - 1];
		if (el) { hoppOver.visning = true; inner.scrollTop = Math.max(0, el.offsetTop - inner.offsetTop - 8); }
	}
	function lenket(node) {
		const h = () => (node.classList.contains('eksport-liste') ? fraListe : fraForhvisning)();
		node.addEventListener('scroll', h, { passive: true });
		return { destroy: () => node.removeEventListener('scroll', h) };
	}
	// TOC-navigering (kalles fra Avsnitt-listen i +page.svelte): glidende rull til seksjonens side
	window.__eksTilSec = (sec) => {
		const inner = document.querySelector('#eks-forhvisning .eks-forh-inner');
		const el = inner?.querySelectorAll('.eks-side')[window.__eksSecSider?.[sec] - 1];
		if (inner && el) {
			kobletLås = Date.now() + 900; // unngå at koblet rulling slåss med animasjonen
			inner.scrollTo({ top: Math.max(0, el.offsetTop - inner.offsetTop - 8), behavior: 'smooth' });
		}
	};
	/** PRINT-profilene: klikk på et ledd → rull PDF-forhåndsvisningen til leddets side. */
	function visSide(slot) {
		const side = window.__eksLeddSider?.[slot];
		if (!side) return;
		kobletLås = Date.now() + 900;
		rullTil([...document.querySelectorAll('#eks-forhvisning .eks-side')][side - 1]);
	}
	/** PRINT-profilene: klikk på en side → rull leddlisten til leddet på den siden. */
	function visSideRad(sideNr) {
		const kart = window.__eksLeddSider ?? {};
		let best = null;
		for (const [slot, p] of Object.entries(kart)) {
			if (p <= sideNr && (best == null || p > kart[best])) best = slot;
		}
		if (!best) {
			// fall tilbake til seksjonen
			const skart = window.__eksSecSider ?? {};
			for (const [s, p] of Object.entries(skart)) if (p <= sideNr && (best == null || p > skart[best])) best = 'sec:' + s;
		}
		if (best == null) return;
		kobletLås = Date.now() + 900;
		hoppOver.liste = true;
		const el = best.startsWith('sec:')
			? document.querySelector('.eksport-seksjon[data-sec="' + best.slice(4) + '"]')
			: document.querySelector('.eksport-liste [data-slot="' + best + '"]');
		rullTil(el);
	}
	function pinnehendelse(node, tilZoom = null) {
		let avstand = null;
		let start = null; // {x, y, scrollX, scrollY} for panning
		const bruk = (e) => e.ctrlKey || e.metaKey;
		function ned(e) {
			// pinch start (ctrl/meta + wheel håndteres på wheel) — trackpad-pinch gir ctrl+wheel
			if (e.pointerType === 'touch' && e.isPrimary) {
				start = { x: e.clientX, y: e.clientY, sx: node.scrollLeft, sy: node.scrollTop };
			}
		}
		function flytt(e) {
			if (e.pointerType === 'touch' && start) {
				node.scrollLeft = start.sx - (e.clientX - start.x);
				node.scrollTop = start.sy - (e.clientY - start.y);
			}
		}
		function opp() { start = null; avstand = null; }
		const hjul = (e) => {
			if (!bruk(e)) return; // vanlig scroll skal forbli vanlig scroll
			e.preventDefault();
			const f = Math.min(2.5, Math.max(0.4, (tilZoom ? pptZoom : zoomNivå) * (1 - e.deltaY * 0.004)));
			if (tilZoom) tilZoom(f); else zoom(f);
		};
		node.addEventListener('wheel', hjul, { passive: false });
		node.addEventListener('pointerdown', ned);
		node.addEventListener('pointermove', flytt);
		node.addEventListener('pointerup', opp);
		node.addEventListener('pointercancel', opp);
		return { destroy() {
			node.removeEventListener('wheel', hjul);
			node.removeEventListener('pointerdown', ned);
			node.removeEventListener('pointermove', flytt);
			node.removeEventListener('pointerup', opp);
			node.removeEventListener('pointercancel', opp);
		} };
	}
	// manuell fontstørrelse per profil (pt, lagres som skala i eksportInnst)
	const grunnPt = { hoveddel: 11, ledd: 11, tekst: 10 };
	const skrift = $derived(o?.eksportInnst?.[aktiv]?.skriftSkala ?? {});
	function ptVerdi(omr, grunn) { return Math.round(grunn * (skrift[omr] ?? 1) * 10) / 10; }
	function settPt(omr, verdi, grunn) {
		const n = parseFloat(verdi);
		if (!o || !isFinite(n) || n <= 0) return;
		if (!o) return;
		o.eksportInnst = o.eksportInnst ?? {};
		const innst = o.eksportInnst[aktiv] ?? {};
		o.eksportInnst[aktiv] = { ...innst, skriftSkala: { ...(innst.skriftSkala ?? {}), [omr]: n / grunn } };
		markDirty();
	}
	function settSkrift(omr, v) {
		if (!o) return;
		o.eksportInnst = o.eksportInnst ?? {};
		const innst = o.eksportInnst[aktiv] ?? {};
		o.eksportInnst[aktiv] = { ...innst, skriftSkala: { ...(innst.skriftSkala ?? {}), [omr]: v } };
		markDirty();
	}
	function nullstillSkrift() {
		if (!o) return;
		const innst = o.eksportInnst?.[aktiv] ?? {};
		o.eksportInnst[aktiv] = { ...innst, skriftSkala: undefined };
		markDirty();
	}

	$effect(() => {
		// app-standard for formater (DB), brukes når dokumentet ikke har egne valg
		// NB: db-lesene er IKKE reaktive og skriver bare ved faktisk innholdsendring:
		// dbGet().then() leverer NYE objekter per IPC-svar — en blind skriving her
		// re-trigget effekten (som leser appFormater selv) i evig loop med 3
		// IPC-kall per runde (frys-diagnose, dev-log-6).
		if (isElectron) {
			const likInnhold = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
			untrack(() => {
				window.liturgi.dbGet('eksportFormater').then((r) => {
					if (r?.ok && r.value && typeof r.value === 'object' && !likInnhold(r.value, appFormater)) appFormater = r.value;
				});
				window.liturgi.dbGet('eksportInnstStandard').then((r) => {
					if (r?.ok && r.value && typeof r.value === 'object' && !likInnhold(r.value, appInnst)) appInnst = r.value;
				});
				window.liturgi.dbGet('eksportProfiler').then((r) => {
					if (r?.ok && Array.isArray(r.value) && !likInnhold(r.value, egneProfiler)) {
						egneProfiler = r.value;
						const alle = ['Prest', 'Medarbeider', 'Menighet', 'Skjerm', ...r.value];
						if (!alle.includes(aktiv)) { aktiv = 'Prest'; try { localStorage.setItem('eks-aktiv-profil', 'Prest'); } catch {} }
					}
				});
			});
		}
		if (o) {
			// dokumentets egne formater-valg, ellers app-standard
			// NB: KOPI, aldri alias av o.eksportFormater-proxien — lysManus-
			// migreringen skrev da rett inn i o fra sin egen effekt, som bumpet
			// o og kjørte effekten på nytt (uendelig effekt-loop, dev-log-5).
			// pptx-sjekken på slutten leser også den LOKALE kopien, ikke
			// signalet — å lese det effekten selv skriver gir samme loop.
			const egne = o.eksportFormater;
			const f = egne ? { ...egne } : { ...appFormater };
			// MIGRERING lysManus: var lagret per profil — samle til sentralt flagg
			if (f.lysManus === undefined) f.lysManus = !!appFormater.lysManus;
			let migrertLysManus = false;
			for (const kryss of Object.values(o.eksportInnst ?? {})) {
				if (kryss?.lysManus === true) { f.lysManus = true; migrertLysManus = true; }
				if (kryss && 'lysManus' in kryss) delete kryss.lysManus;
			}
			formater = f;
			if (migrertLysManus) { markDirty(); toast.info('Lysbildemanus er nå et formatvalg (gjelder hele eksporten).'); }
			// app-standard for innstillingene: KUN nye dokumenter (eksportAppStd
			// settes false i createService; gamle dokumenter har ikke feltet og
			// røres ikke — deres egne valg vinner alltid over standarden).
			// 'ekstra' (manuelle slides) er dokumentinnhold, ikke preferanse,
			// og hoppes over i standarden.
			if (appInnst && o.eksportAppStd === false) {
				o.eksportInnst = o.eksportInnst ?? {};
				for (const p of Object.keys(appInnst)) {
					const { ekstra: _dropp, ...std } = appInnst[p] ?? {};
					o.eksportInnst[p] = { ...(o.eksportInnst[p] ?? {}), ...std };
				}
				o.eksportAppStd = true;
				markDirty();
			}
			// MIGRERING V2: alle innstillingene per profil + leddvalg per ledd-id
			if (!o.eksportInnstV2) {
				const seed = {};
				// profil-standarder (brukerens ønsker): Menighet/Skjerm skal verken ha
				// instruksjoner eller salmeinfo; Prest/Medarbeider beholder begge.
				// Eksplisitt false på dokumentet (bruker har valgt bort) vinner fortsatt.
				const stdAv = (p) => p === 'Menighet' || p === 'Skjerm';
				for (const p of profiler) seed[p] = {
					instr: o.visInstr === false ? false : !stdAv(p),
					salmeinfo: o.visSalmeinfo === false ? false : !stdAv(p)
				};
				const sk = o.eksportPptx ?? {};
				seed.Skjerm = {
					...seed.Skjerm,
					visTittel: sk.visTittel ?? true,
					tekstSkala: sk.tekstSkala ?? 1,
					tittelSkala: sk.tittelSkala ?? 1,
					ekstra: JSON.parse(JSON.stringify(sk.ekstra ?? [])),
					leddtitler: sk.leddtitler ?? false,
					lysBakgrunn: sk.lysBakgrunn ?? false,
					justering: sk.justering ?? 'center',
					lysManus: sk.lysManus ?? false,
					tomSlide: o.eksportTomSlideModus ?? (o.eksportTomSlide ? 'alle' : 'smart')
				};
				o.eksportInnst = { ...(o.eksportInnst ?? {}) };
				for (const p of Object.keys(seed)) o.eksportInnst[p] = { ...seed[p], ...(o.eksportInnst[p] ?? {}) };
				// leddvalg: gammel indeks-nkkel ('si:ii') -> id-nkkel (posisjon i NVERENDE
				// struktur; nyere endringer i dokumentet tyr da ikke lenger utvalget)
				const migrer = (mappe) => {
					const ut = {};
					for (const k of Object.keys(mappe ?? {})) {
						const m = /^(\d+):(\d+)(:.*)?$/.exec(k);
						if (!m) { ut[k] = mappe[k]; continue; }
						const it = o.sections?.[+m[1]]?.items?.[+m[2]];
						if (it?.id) ut[it.id + (m[3] ?? '')] = mappe[k];
					}
					return ut;
				};
				o.eksportValg = Object.fromEntries(Object.entries(o.eksportValg ?? {}).map(([p, v]) => [p, migrer(v)]));
				o.eksportInnstV2 = true;
				markDirty();
			}
			// MIGRERING V3: tri-state utvalg ('hode' klar). Gamle booler uendret.
			if (!o.eksportValgV3) { o.eksportValgV3 = true; markDirty(); }
			// lagrede leddvalg per profil (persistert i .liturgi-filen, nklet p ledd-id)
			if (o.eksportValg) valg = JSON.parse(JSON.stringify(o.eksportValg));
			if (!f.pptx && aktiv === 'Skjerm') { aktiv = 'Prest'; try { localStorage.setItem('eks-aktiv-profil', 'Prest'); } catch {} }
		}
		// hurtigeksport fra høyremenyen
		if (typeof window !== 'undefined' && window.__eksportKunAktiv) {
			window.__eksportKunAktiv = false;
			setTimeout(() => eksporterKunAktiv(), 300);
		}
	});

	const o = $derived(app.current);
	// 'Skjerm' er PowerPoint-modulen: gjenbruker ledd-listen med MENIGHETENS utvalg
	const profiler = $derived(['Prest', 'Medarbeider', 'Menighet', 'Skjerm', ...egneProfiler]);
	const datoTekst = $derived(o?.date ? nlDate(o.date) : '');

	// menylinje/kontekstmeny: «Vis navn» og «Hovedtitler» (print-profilene)
	/** Lagre-meny: ett punkt for lagring (og .limal-kopi for maler) — holder
	 *  verktøylinjen kompakt i stedet for to fulle knapper. */
		/* Nivå 1-3 i eksport-planen: Lagre flyttes til panelet, Sideoppsett/Typografi
	/* dropApen: 'skermo' | 'skermvis' | 'side' | 'typo' | 'visning' | null. */
	let dropApen = $state(null);
	// runde 6-oppfolging: verktoylinjen kan kollapse (aapen på desktop som standard)
	let eksFold = $state(typeof window !== 'undefined' && !window.matchMedia('(max-width: 640px)').matches);
	function stengDrops(e) {
		if (!dropApen) return;
		if (e.target.closest?.('.eks-drop')) return;
		dropApen = null;
	}
	function veksleDrop(d) { dropApen = dropApen === d ? null : d; }
	const sideChip = $derived(
		(getInnst('storrelse', 'A5') === 'A4' ? 'A4' : 'A5') + ' · ' + getInnst('kolonner', 1) + ' kol · '
		+ (getInnst('marger', aktiv === 'Menighet' ? 'smal' : 'normal') === 'smal' ? 'Smal' : getInnst('marger') === 'bred' ? 'Bred' : 'Normal')
	);
		const visningTell = $derived(
		['leddtitler', 'visTittel', 'instr', 'salmeinfo', 'lysBakgrunn']
			.map((k) => getInnst(k, k === 'leddtitler' || k === 'lysBakgrunn' ? false : true)).filter(Boolean).length
		+ (visNotater ? 1 : 0)
	);
	const typoChipSkjerm = $derived(
		Math.round(getInnst('tekstSkala', 1) * 38) + ' / ' + Math.round(getInnst('tittelSkala', 1) * 40)
		+ ' · ' + (getInnst('justering', 'center') === 'left' ? 'Venstre' : getInnst('justering') === 'right' ? 'Høyre' : 'Sentrert')
	);
const typoChip = $derived('Aa ' + ptVerdi('hoveddel', 11) + ' / ' + ptVerdi('ledd', 11) + ' / ' + ptVerdi('tekst', 10));
/** Chip for print-profilenes Visning-meny: antall på-valg av de seks visningsvalgene. */
const visningChip = $derived(
	['tittel', 'visAvsnittstitler', 'instr', 'salmeinfo'].filter((k) => getInnst(k, true)).length
	+ ['korteTitler', 'vedleggThumb'].filter((k) => getInnst(k, false)).length
);
function lagreMeny(e) {
		const r = e.currentTarget.getBoundingClientRect();
		const punkter = [{ label: 'Lagre', action: () => saveCurrent() }];
		if (app.kind === 'template') punkter.push({ label: 'Lagre mal-fil (.limal)', action: () => saveCurrentToFile() });
		openContextMenu(r.left, r.bottom + 4, punkter);
	}

	function eksMeny(x, y) {
		const chk = (b) => !!b;
		if (aktiv === 'Skjerm') {
			openContextMenu(x, y, [
				{ label: 'Leddtitler', checked: chk(getInnst('leddtitler', false)), action: () => window.__eksMeny('eks:leddtitler') },
				{ label: 'Tittelslide', checked: chk(getInnst('visTittel', true)), action: () => window.__eksMeny('eks:tittelslide') },
				{ label: 'Instruksjoner', checked: chk(getInnst('instr', true)), action: () => window.__eksMeny('eks:instr') },
				{ label: 'Salmeinfo', checked: chk(getInnst('salmeinfo', true)), action: () => window.__eksMeny('eks:salmeinfo') },
				{ label: 'Kort refreng', checked: chk(getInnst('kortRefreng', false)), action: () => window.__eksMeny('eks:kortRefreng') },
				{ label: 'Lys bakgrunn', checked: chk(getInnst('lysBakgrunn', false)), action: () => window.__eksMeny('eks:lys') },
					{ label: 'Lysbildemanus (formatvalg)', checked: chk(formater.lysManus), action: () => settFormater('lysManus', !formater.lysManus) },
				'sep',
				{ label: 'Justering', submenu: [
					{ label: 'Venstrejustert', checked: getInnst('justering', 'center') === 'left', action: () => window.__eksMeny('eks:justering:left') },
					{ label: 'Sentrert', checked: getInnst('justering', 'center') === 'center', action: () => window.__eksMeny('eks:justering:center') },
					{ label: 'Høyrejustert', checked: getInnst('justering', 'center') === 'right', action: () => window.__eksMeny('eks:justering:right') }
				] }
			]);
		} else {
			openContextMenu(x, y, [
				{ label: 'Vis navn', checked: chk(getInnst('tittel', true)), action: () => window.__eksMeny('eks:tittel') },
				{ label: 'Hovedtitler', checked: chk(getInnst('visAvsnittstitler', true)), action: () => window.__eksMeny('eks:avsnitt') },
				{ label: 'Korte titler', checked: chk(getInnst('korteTitler', false)), action: () => window.__eksMeny('eks:korteTitler') },
				{ label: 'Instruksjoner', checked: chk(getInnst('instr', true)), action: () => window.__eksMeny('eks:instr') },
				{ label: 'Salmeinfo', checked: chk(getInnst('salmeinfo', true)), action: () => window.__eksMeny('eks:salmeinfo') },
				{ label: 'Kort refreng', checked: chk(getInnst('kortRefreng', false)), action: () => window.__eksMeny('eks:kortRefreng') },
				'sep',
				{ label: 'Format', submenu: [
					{ label: 'A4', checked: getInnst('storrelse', 'A5') === 'A4', action: () => window.__eksMeny('eks:format:A4') },
					{ label: 'A5', checked: getInnst('storrelse', 'A5') === 'A5', action: () => window.__eksMeny('eks:format:A5') }
				] },
				{ label: 'Kolonner', submenu: [
					{ label: '1 kolonne', checked: getInnst('kolonner', 1) === 1, action: () => window.__eksMeny('eks:kolonner:1') },
					{ label: '2 kolonner', checked: getInnst('kolonner', 1) === 2, action: () => window.__eksMeny('eks:kolonner:2') }
				] },
				{ label: 'Marger', submenu: [
					{ label: 'Bred', checked: getInnst('marger', 'normal') === 'bred', action: () => window.__eksMeny('eks:marger:bred') },
					{ label: 'Normal', checked: getInnst('marger', 'normal') === 'normal', action: () => window.__eksMeny('eks:marger:normal') },
					{ label: 'Smal', checked: getInnst('marger', 'normal') === 'smal', action: () => window.__eksMeny('eks:marger:smal') }
				] },
				{ label: 'Avstand', submenu: [
					{ label: 'Tett', checked: getInnst('avstand', 'normal') === 'tett', action: () => window.__eksMeny('eks:avstand:tett') },
					{ label: 'Normal', checked: getInnst('avstand', 'normal') === 'normal', action: () => window.__eksMeny('eks:avstand:normal') },
					{ label: 'Luftig', checked: getInnst('avstand', 'normal') === 'luft', action: () => window.__eksMeny('eks:avstand:luft') }
				] }
			]);
		}
	}

	/** Kontekstmeny pr profil: deaktiver/aktiver for denne gudstjenesten. */
	function profilMeny(x, y, p) {
		const av = !!o?.eksProfilerAv?.[p]; // capture-first: ls verdien FR menyen  pnes
		openContextMenu(x, y, [
			{ label: av ? 'Aktiver profilen for denne gudstjenesten' : 'Deaktiver profilen for denne gudstjenesten',
			  action: () => window.__eksMeny('eks:profAv:' + p) }
		]);
	}

	// myPresenter-eksport (DEV kun): .liturgi -> pakke for myPresenters lokale API
	function lastNedFil(navn, innhold, mime) {
		if (window.liturgi?.saveFile) {
			const ending = navn.split('.').pop();
			window.liturgi.saveFile({ defaultName: navn, json: innhold, filters: [{ name: ending.toUpperCase(), extensions: [ending] }] });
			return;
		}
		const blob = new Blob([innhold], { type: mime });
		const a = document.createElement('a');
		a.href = URL.createObjectURL(blob);
		a.download = navn;
		document.body.appendChild(a);
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 5000);
		a.remove();
	}
	/** Fil-telling-stil som Word/PDF-greinene: returnerer antall filer. */
	/** myPresenter-formatet (DEV): fil-telling-stil som Word/PDF-greinene.
	 *  Lagres STILLE i gudstjeneste-mappen med samme navnekonvensjon
	 *  (dato - navn - Skjerm) via lagrePdf (base64 -> fil, ingen dialog);
	 *  i nettleser: vanlig nedlasting. */
	async function eksporterMypresenterFiler() {
		if (!__DEV_MODE__ || !formater.mpPy) return 0;
		const m = await import('$lib/mypresenter.js');
		const kopi = klonMedValg(o, 'Skjerm'); // skjermplanen er myPresenter-territoriet
		const pakke = m.byggMypresenterPakke(kopi, salmeTekst);
		const base = baseNavn('Skjerm');
		const filer = [
			[base + '.json', JSON.stringify(pakke, null, 2), 'application/json'],
			[base + '_push.py', m.mypresenterPython(), 'text/x-python'],
			[base + '_push.bat', m.mypresenterLaunchers(base).bat, 'application/octet-stream'],
			[base + '_push.command', m.mypresenterLaunchers(base).command, 'application/octet-stream'],
		];
		let n = 0;
		for (const [navn, innhold, mime] of filer) {
			try {
				if (isElectron && window.liturgi?.lagrePdf) {
					const b64 = btoa(unescape(encodeURIComponent(innhold)));
					const r = await window.liturgi.lagrePdf(b64, navn, o.filePath);
					if (r.ok) { n++; continue; }
					toast.error('Klarte ikke lagre ' + navn + ': ' + (r.error ?? 'ukjent feil'));
					continue;
				}
				lastNedFil(navn, innhold, mime);
				n++;
			} catch (e) {
				toast.error('Klarte ikke lagre ' + navn + ': ' + (e?.message ?? e));
			}
		}
		return n;
	}
	/** 'Send til myPresenter': uten filer — hovedprosessen snakker rett med
	 *  det lokale API-et (Node-WS uten Origin-header slipper gjennom 403-regelen). */
	async function sendTilMypresenter() {
		if (!window.liturgi?.mypresenterSend) {
			toast.error('Send til myPresenter krever Electron-appen (nettleseren er blokkert av myPresenter). Bruk pakkefilene.');
			return;
		}
		try {
			const m = await import('$lib/mypresenter.js');
			const kopi = klonMedValg(o, 'Skjerm');
			const pakke = m.byggMypresenterPakke(kopi, salmeTekst);
			eksporterer = true;
			const r = await window.liturgi.mypresenterSend(pakke, 'ws://127.0.0.1:4710');
			if (r.ok) {
				toast.success('Sendt til myPresenter: ' + pakke.songs.length + ' salmer, rundown «' + pakke.name + '» opprettet' + (r.rundownId ? '' : ''));
			} else {
				toast.error('Klarte ikke sende: ' + (r.error ?? 'ukjent feil'));
			}
		} catch (e) {
			toast.error('Klarte ikke sende til myPresenter: ' + (e?.message ?? e));
		} finally {
			eksporterer = false;
		}
	}
	window.__eksMeny = (id) => {
		// format 'eks:<nokkel>' (bryter) eller 'eks:<nokkel>:<verdi>' (valg)
		const [, nk, v] = id.split(':');
		if (nk === 'tittel') setInnst('tittel', !getInnst('tittel', true));
		else if (nk === 'avsnitt') setInnst('visAvsnittstitler', !getInnst('visAvsnittstitler', true));
		else if (nk === 'korteTitler') setInnst('korteTitler', !getInnst('korteTitler', false));
		else if (nk === 'instr') setInnst('instr', !getInnst('instr', true));
		else if (nk === 'salmeinfo') setInnst('salmeinfo', !getInnst('salmeinfo', true));
		else if (nk === 'kortRefreng') setInnst('kortRefreng', !getInnst('kortRefreng', false));
		else if (nk === 'format') setInnst('storrelse', v);
		else if (nk === 'kolonner') setInnst('kolonner', +v);
		else if (nk === 'marger') setInnst('marger', v);
		else if (nk === 'avstand') setInnst('avstand', v);
		else if (nk === 'leddtitler') { setInnst('leddtitler', !getInnst('leddtitler', false)); }
			else if (nk === 'tittelslide') { setInnst('visTittel', !getInnst('visTittel', true)); }
		else if (nk === 'lys') { setInnst('lysBakgrunn', !getInnst('lysBakgrunn', false)); }
		else if (nk === 'lysbmanus') { settFormater('lysManus', !formater.lysManus); }
		else if (nk === 'justering') { setInnst('justering', v); }
		else if (nk === 'profAv') { settProfil(v, !profilAv(v)); }
	};
	// menylinje-tilstand: valgene (sjekkbokser/radioer i Eksportvalg-menyen)
	$effect(() => {
		app.eksMenyTilstand = aktiv === 'Skjerm'
			? { skjerm: true, leddtitler: getInnst('leddtitler', false), blank: getInnst('tomSlide', 'av') !== 'av', tittelslide: getInnst('visTittel', true), instr: getInnst('instr', true), salmeinfo: getInnst('salmeinfo', true), kortRefreng: getInnst('kortRefreng', false), lys: getInnst('lysBakgrunn', false), justering: getInnst('justering', 'center') }
			: { tittel: getInnst('tittel', true), avsnitt: getInnst('visAvsnittstitler', true), korteTitler: getInnst('korteTitler', false), instr: getInnst('instr', true), salmeinfo: getInnst('salmeinfo', true), kortRefreng: getInnst('kortRefreng', false), format: getInnst('storrelse', 'A5'), kolonner: getInnst('kolonner', 1), marger: getInnst('marger', 'normal'), avstand: getInnst('avstand', 'normal') };
	});
	// kommandosenter: profiler + eksportkjøring (fra paletten)
	window.__eksProfilInfo = () => ({ aktiv, profiler: [...profiler] });
	window.__eksByttProfil = (p) => { try { byttProfil(p); } catch {} };
	window.__eksKjor = (p) => {
		const n = p === 'alle' ? eksporterAlle() : eksporterProfil(p);
		Promise.resolve(n).catch((e) => toast.error('Klarte ikke eksportere: ' + (e?.message ?? e)));
	};
	$effect(() => () => { window.__eksMeny = null; window.__eksTilLedd = null; window.__eksProfilInfo = null; window.__eksporterAlle = null; window.__eksByttProfil = null; window.__eksKjor = null; });

	/** Portal: flytt panel-noden inn i høyre sidemeny (#toc-side) mens eksportvisningen er åpen. */
	function portal(node, target) {
		const host = document.querySelector(target);
		// prepend: Profiler/Format/handlinger vises fr AVSNITT-listen (arbeidsflyten)
		host?.prepend(node);
		return { destroy() { node.remove(); } };
	}

	/** Forhåndsvisning: PDF-layouten bygges av SAMME motor som eksporten
	 *  (buildPdfBase64 med tegnesporing) og rendres som SVG side for side —
	 *  identiske linjebrudd og paginering, uten pdf.js-rasterisering. */
	let pdfSider = $state([]); // { w, h, ops: [{ type: 'text'|'line', … }] } per side
	const PX_PER_MM = 250 / 148; // forhåndsvisningsskala: A5-kortet er 250 px bredt ved zoom 1
	let rendrerStatus = $state(''); // '' | 'oppdatert' — toast over visningen
	let innstVersjon = $state(0); // økes ved setInnst — garanterer at forhåndsvisningen re-rendrer
	let statusTimer = null; // debounca «Oppdatert»-banneret (ingen blink ved raske re-rendringer)
	$effect(() => {
		// lettvekts-loopsjekk: røyktestene maler at denne telleren LIGGER STILLE
		// når ingenting endres (en reaktiv-loop = teller som klimber i hvile)
		window.__eksRuns = (window.__eksRuns ?? 0) + 1;
		innstVersjon; // avhengighet: re-render når sideinnstillingene endres
		if (aktiv === 'Skjerm') { pdfSider = []; rendrerStatus = ''; return; }
		if (!o || (app.kind !== 'service' && app.kind !== 'template')) { pdfSider = []; rendrerStatus = ''; return; }
		try {
			const valg = { storrelse: getInnst('storrelse', 'A5'), kolonner: getInnst('kolonner', aktiv === 'Menighet' ? 2 : 1), vedleggThumb: getInnst('vedleggThumb', false), marger: getInnst('marger', aktiv === 'Menighet' ? 'smal' : 'normal'), tittel: getInnst('tittel', true), visAvsnittstitler: getInnst('visAvsnittstitler', true), avstand: getInnst('avstand', 'normal'), kortRefreng: getInnst('kortRefreng', false), skriftSkala: { hoveddel: 1, ledd: 1, tekst: 1, ...skrift } };
			// NB: les RESULTATET, aldri pdfSider-state her — effekten skriver pdfSider,
			// så å lese den i samme effekt gir en uendelig effekt-loop.
			// bilde-data til forhåndsvisningen (ppData leses → re-rendrer når lastet)
			const ud = {};
			for (const fil in ppData) {
				const u = ppData[fil];
				if (u && typeof u === 'object') {
					if (u.sider) { ud[fil] = { sider: u.sider, pw: u.pw, ph: u.ph }; continue; }
					// bilde: { url, w, h } — data og mime splittes ut; pixlmål videre til motoren
					if (u.url) { ud[fil] = { data: u.url.split(',')[1] ?? '', mime: u.url.slice(5, u.url.indexOf(';') || 10), w: u.w, h: u.h }; continue; }
				}
				if (typeof u === 'string') ud[fil] = { data: u.split(',')[1] ?? '', mime: u.slice(5, u.indexOf(';') || 10) };
			}
			valg.vedleggData = ud;
			const sider = byggPdfSider(klonMedValg(o, aktiv), aktiv === 'Menighet' ? false : getInnst('instr', true), valg).sider;
			pdfSider = sider;
			// Avsnitt → side-kartlegging (brukes av Avsnitt-listen i høyremenyen)
			const kart = {};
			const leddKart = {}; // 'si:ii' → side (klikk på ledd → rull til siden)
			(app.current?.sections ?? []).forEach((sec, i) => {
				const t = (sec.title || '').replace(/\s+/g, ' ').trim();
				let fra = 0;
				if (t.length >= 2) {
					const idx = sider.findIndex((side) => side.ops.some((op) => op.type === 'text' && op.text.replace(/\s+/g, ' ').includes(t)));
					if (idx >= 0) { kart[i] = idx + 1; fra = idx; }
				}
				// per-ledd: første side (fra seksjonens side og utover) med leddets overskrift
				(sec.items ?? []).forEach((it, ii) => {
					if (it.enabled === false) return;
					const h = (it.heading || '').replace(/\s+/g, ' ').trim();
					if (h.length < 2) return;
					for (let p = fra; p < sider.length; p++) {
						if (sider[p].ops.some((op) => op.type === 'text' && op.text.replace(/\s+/g, ' ').includes(h))) { leddKart[i + ':' + ii] = p + 1; break; }
					}
				});
			});
			window.__eksSecSider = kart;
			window.__eksLeddSider = leddKart;
			rendrerStatus = 'oppdatert';
			// NB: ingen les av rendrerStatus her - det gjorde banneret til en effekt-
			// avhengighet: timeout-nsullet loekte re-render + banner permanent.
			clearTimeout(statusTimer);
			statusTimer = setTimeout(() => { rendrerStatus = ''; statusTimer = null; }, 1500);
		} catch (e) {
			console.error('Forhåndsvisning feilet:', e);
			rendrerStatus = '';
		}
	});

	/** Valg-nkkel: leddets ID (stabil ved innsetting/sletting/flytting av ledd -
	 *  indeks-nkler ble overstyrte nr brukeren la til ledd i starten). */
	function nokkel(it) { return it?.id ?? ''; }
	/** DOM-/plan-slot: 'si:ii' (rad-anker og pptx-plan-internt). */
	function slot(si, ii) { return si + ':' + ii; }

	/** Skjerm-profilen deler utvalg med Menighet — endringer gjelder begge. */
	function valgProfil() { return aktiv; }

	/** Valgene for en profil. Kilden er o.eksportValg (persistert i .liturgi-
	 *  filen og skrevet av BÅDE denne modulen og Eksportoversikten) — leses
	 *  fortrinnsvis derfra så boksen alltid gjenspeiler utvalget der det ble
	 *  satt. `valg` er kun et reaktivt speil/fallback. Skjerm arver
	 *  hovedboks-valg som den ikke har egne verdier for fra det delte
	 *  Menighet-utvalget (startpunkt), men egne Skjerm-valg vinner alltid.
	 *  Del-nøklene (:t/:i/:a/:br) arves ikke. */
	function lesValg(p) {
		if (p !== 'Skjerm') return o?.eksportValg?.[p] ?? valg[p];
		const egen = o?.eksportValg?.['Skjerm'] ?? valg['Skjerm'];
		const delt = o?.eksportValg?.['Menighet'] ?? valg['Menighet'];
		if (!egen) return delt;
		if (!delt) return egen;
		const sammensatt = { ...egen };
		for (const k of Object.keys(delt)) {
			if (/^\d+:\d+$/.test(k) && sammensatt[k] === undefined) sammensatt[k] = delt[k];
		}
		return sammensatt;
	}


	/** Tri-state per ledd for den aktive profilen: 'alt' | 'hode' | 'borte'.
	 *  Kilden er eksport-valg.js (leses også av Eksportoversikten). */
	function tilstand(si, ii, it) {
		return kodeFor(lesValg(valgProfil()), aktiv, it);
	}

	/** Er leddet med i den aktive profilen? ('borte' = ikke med). */
	function erMed(si, ii, it) {
		return tilstand(si, ii, it) !== 'borte';
	}

	/** Skal leddets overskrift være med? Tri-state: bare 'borte' tar den bort. */
	function visHode(si, ii) {
		return tilstand(si, ii, {}) !== 'borte';
	}

	/** Skal leddets innhold være med? 'hode'-tilstanden = nei; ellers ':t'-nøkkelen. */
	function visTekstDel(it) {
		if (lesKode(lesValg(valgProfil()), it) === 'hode') return false;
		const v = lesValg(valgProfil())?.[nokkel(it) + ':t'];
		return v !== undefined ? v : true;
	}

	/** Koden boksen og kontekstmenyen skal VISE: hovedvalget speilet mot
	 *  dele-valgene (speilInnhold i eksport-valg.js). Når innholdet er tatt
	 *  bort vises «alt» som «hode», slik at boksen alltid gjenspeiler det som
	 *  faktisk kommer med i eksporten. */
	function visningsKode(si, ii, it) {
		const k = tilstand(si, ii, it);
		if (k !== 'alt') return k;
		return speilInnhold(k, visInnholdStatus(si, ii, it));
	}

	/** Hovedboks-sykkelen: sykler fra den VISTE koden, ikke bare det lagrede
	 *  hovedvalget. «alt» etter at innholdet er tatt bort rydder ':t' slik
	 *  at lovet «ta med alt» faktisk slår til. */
	function sykleHoved(si, ii, it) {
		const neste = nesteKode(visningsKode(si, ii, it));
		sett(it, neste);
		if (neste === 'alt' && lesValg(valgProfil())?.[nokkel(it) + ':t'] === false) settDel(it, ':t', true);
	}


	/** Tittel-teksten på hovedboksen: beskriver den viste tilstanden
	 *  og hva neste klikk gir. */
	function hovedchkTittel(si, ii, it) {
		const vises = visningsKode(si, ii, it);
		if (vises === 'alt') return 'Eksportutvalg: alt med — neste klikk: kun overskrift';
		if (vises === 'hode') return 'Eksportutvalg: kun overskrift' + (tilstand(si, ii, it) === 'alt' ? ' (innholdet er tatt bort)' : '') + ' — neste klikk: helt borte';
		return 'Eksportutvalg: ikke med — neste klikk: ta med alt';
	}

	/** Innstillinger for aktiv profil (per dokument). */
	function profInnst() {
		return o?.eksportInnst?.[aktiv] ?? {};
	}

	function setInnst(k, v) {
		if (!o) return;
		o.eksportInnst = o.eksportInnst ?? {};
		o.eksportInnst[aktiv] = { ...profInnst(), [k]: v };
		innstVersjon++;
		markDirty();
	}

	function getInnst(k, def) {
		if (o?.eksportInnst?.[aktiv]?.[k] !== undefined) return o.eksportInnst[aktiv][k];
		if (k === 'kolonner') return aktiv === 'Menighet' ? 2 : 1;
		if (k === 'storrelse') return 'A5';
		if (k === 'bibel') return aktiv === 'Menighet' ? 'ref' : 'full';
		return def;
	}

	/** Samme som getInnst, men for en vilkårlig profil — brukes av eksportløkken slik at
	 *  «Eksportér alle» overholder hver profils egne valg (ikke den aktive profilen). */
	function getInnstP(profil, k, def) {
		if (o?.eksportInnst?.[profil]?.[k] !== undefined) return o.eksportInnst[profil][k];
		if (k === 'kolonner') return profil === 'Menighet' ? 2 : 1;
		if (k === 'tomSlide') return 'smart';
		if (k === 'storrelse') return 'A5';
		if (k === 'marger') return profil === 'Menighet' ? 'smal' : 'normal';
		return def;
	}

	/** Skal leddets innledning ('i') eller avslutning ('a') være med?
 *  Skjerm/Menighet-profilene kan velge bort deler pr. ledd (lagres med «:i»/«:a»). */
	/** Eksternt innhold pr ledd: ':ved' (standard med) — gjelder ALLE profiler. */
	function visVed(si, ii, it) {
		if (it && it.enabled === false) return false;
		const v = lesValg(valgProfil())?.[nokkel(it) + ':ved'];
		if (v === false) return false;
		// profilvalget i Behandle vedlegg-modalen: vedlegget må være med i AKTIV profil
		const vs = it.vedlegg ?? [];
		return !vs.length || vs.some((x) => vedleggProfil(x, valgProfil()));
	}

	function visDel(si, ii, d, it) {
		// dele-valg gjelder ALLE profiler (brukeren vil kunne ta bort
		// innledning/avslutning også i Prest/Medarbeider)
		if (it && !visInnholdStatus(si, ii, it)) return false;
		const v = lesValg(valgProfil())?.[nokkel(it) + ':' + d];
		return v !== undefined ? v : true;
	}

	/** Er leddets innhold (broteksten) med? Bibelref-modus teller som uten innhold. */
	function visInnholdStatus(si, ii, it) {
		if (erBibel(it) && visBibel(si, ii, it)) return false; // bare referanse
		return visTekstDel(it);
	}

	/** leddTekst med dele-valget (innledning/avslutning borte når valgt bort). */
	function leddTekstValgt(it, si, ii) {
		if (!it.introAlts?.length && !it.avslutningAlts?.length) return leddTekst(it);
		const t = { ...it,
			introAlts: visDel(si, ii, 'i', it) ? it.introAlts : [],
			avslutningAlts: visDel(si, ii, 'a', it) ? it.avslutningAlts : [],
		};
		return leddTekst(t);
	}

	/** Er leddet et bibeltekst-ledd? Defineres av BIBELREF-linjen i teksten
	 *  (ikke av overskriften — «Ingress til lesning» matcher ellers med).
	 *  FOTNOTE er kun generell liten tekstnotis-formatering. */
	function erBibel(it) {
		const tekster = [it.text, ...(it.alts || []).map((a) => a.text)];
		return tekster.some((t) => t && /^BIBELREF \|/m.test(t));
	}

	/** Skal leddet vise bibelreferanse i stedet for hele teksten? (lagres med «:br»-nøkkel;
	 *  standard: på for Menighet på lesningsledd) */
	function visBibel(si, ii, it) {
		if (aktiv === 'Skjerm') {
			// Skjerm: full bibeltekst som standard; egne endringer lagres separat (eksportValg.Skjerm)
			const v = valg['Skjerm']?.[nokkel(it) + ':br'];
			if (v !== undefined) return v;
			return o?.eksportValg?.Skjerm?.[nokkel(it) + ':br'] ?? false;
		}
		const v = valg[valgProfil()]?.[nokkel(it) + ':br'];
		if (v !== undefined) return v;
		const lagret = o?.eksportValg?.[valgProfil()]?.[nokkel(it) + ':br'];
		if (lagret !== undefined) return lagret;
		return aktiv === 'Menighet' && erBibel(it);
	}

	/** Enten-eller for bibelledd: Bibelreferanse (innholdet bort) ↔ Hele teksten.
	 *  Skjerm lagrer sitt eget valg; Menighet deler som før. */
	/** Tri-state for bibelknappene: trykk på den AKNIVE knappen igjen = 'hode'
	 *  (kun overskrift + vedlegg); trykk på den andre gjenoppretter tekst. */
	function bibelKlikk(si, ii, it, tilRef) {
		const aktivRef = visBibel(si, ii, it);
		const denneErMed = tilRef ? aktivRef : !aktivRef;
		if (!denneErMed) {
			// bytt modus; ledd i 'hode' vekker teksten tilbake
			byttBibelmodus(si, ii, it);
			if (tilstand(si, ii, it) === 'hode') sett(it, 'alt');
			return;
		}
		// knappen var allerede aktiv: trykk igjen = 'hode' (kun overskrift + vedlegg)
		sett(it, tilstand(si, ii, it) === 'hode' ? 'alt' : 'hode');
	}

	function byttBibelmodus(si, ii, it) {
		const ref = !visBibel(si, ii, it);
		if (aktiv === 'Skjerm') {
			if (!valg['Skjerm']) valg['Skjerm'] = {};
			valg['Skjerm'][nokkel(it) + ':br'] = ref;
			if (o) {
				o.eksportValg = o.eksportValg ?? {};
				o.eksportValg.Skjerm = { ...valg['Skjerm'] };
			}
			pptVersjon++;
			markDirty();
			return;
		}
		settDel(it, ':br', ref);
	}

	/** Tri-state-modus for bibelknapp-paret: 'full' | 'ref' | 'hode'
	 *  (kun overskrift). I 'hode' er INGEN av knappene aktiv — ellers ser
	 *  «slett innholdet»-klikket ut som ingenting skjedde. */
	function bibelModus(si, ii, it) {
		if (tilstand(si, ii, it) === 'hode') return 'hode';
		return visBibel(si, ii, it) ? 'ref' : 'full';
	}

	/** Referansen som skal vises i overskriften (valgt alternativ eller leddteksten). */
	function bibelrefTxt(it) {
		const r = bibelref(it);
		if (!r) return '';
		return Array.isArray(r) ? (r[it.selAlt ?? 0] || r[0] || '') : r;
	}

	function settDel(it, del, v) {
		const vp = valgProfil();
		if (!valg[vp]) valg[vp] = {};
		valg[vp][nokkel(it) + del] = v;
		if (o) {
			o.eksportValg = o.eksportValg ?? {};
			o.eksportValg[vp] = { ...valg[vp] };
		}
		pptVersjon++;
		markDirty();
	}

	function sett(it, m) {
		const vp = valgProfil();
		if (!valg[vp]) valg[vp] = {};
		skrivKode(valg[vp], it, m);
		if (o) {
			o.eksportValg = o.eksportValg ?? {};
			o.eksportValg[vp] = { ...valg[vp] };
		}
		pptVersjon++;
		markDirty();
	}

	function byttProfil(p) {
		aktiv = p;
		try { localStorage.setItem('eks-aktiv-profil', p); } catch {}
		const vp = valgProfil();
		if (o?.eksportValg?.[vp]) valg[vp] = { ...o.eksportValg[vp] };
		else delete valg[vp];
	}

	function lagEgenProfil() {
		prompt('Ny profil', 'Navn på profilen', (navn) => {
			if (!navn?.trim()) return;
			if (profiler.some((p) => p.toLowerCase() === navn.toLowerCase())) { alert('Det finnes allerede en profil med det navnet'); return; }
			egneProfiler.push(navn);
			if (isElectron) window.liturgi.dbSet('eksportProfiler', [...egneProfiler]);
			byttProfil(navn);
		});
	}

	function slettEgenProfil(p) {
		egneProfiler = egneProfiler.filter((x) => x !== p);
		if (isElectron) window.liturgi.dbSet('eksportProfiler', [...egneProfiler]);
		if (aktiv === p) byttProfil('Prest');
	}

	function settFormater(k, v) {
		formater = { ...formater, [k]: v };
		if (o) { o.eksportFormater = { ...formater }; }
		// Skjerm-profilen er kun tilgjengelig mens PowerPoint-formatet er valgt
		if (k === 'pptx' && !v && aktiv === 'Skjerm') byttProfil('Prest');
		markDirty();
	}

	/** Lagre gjeldende formatvalg som app-standard (gjelder nye dokumenter). */
	function lagreStandardFormater() {
		appFormater = { ...formater };
		if (isElectron) window.liturgi.dbSet('eksportFormater', { ...formater });
		toast.success('Formatvalgene er lagret som app-standard');
	}

	/** Lagre ALLE profilenes eksportinnstillinger som app-standard — arves av
	 *  nye gudstjenester (manuelle slides og leddvalg følger ikke med). */
	function lagreStandardInnst() {
		const kopi = JSON.parse(JSON.stringify(o?.eksportInnst ?? {}));
		for (const p of Object.keys(kopi)) delete kopi[p]?.ekstra;
		appInnst = kopi;
		if (isElectron) window.liturgi.dbSet('eksportInnstStandard', kopi);
		toast.success('Innstillingene er lagret som app-standard — nye gudstjenester arver dem');
	}

	function settTomSlideModus(m) {
		setInnst('tomSlide', m);
		pptVersjon++;
	}


	/** Bygg slidene (samme logikk som exportPptx) til HTML-forhåndsvisning. */
	function byggPptSlides() {
		if (!o) { pptSlides = []; return; }
		const tekstStorrelse = Math.round((getInnstP('Skjerm', 'tekstSkala', 1) ?? 1) * 38); // grunn 38 pt
		const tittelStorrelse = Math.round((getInnstP('Skjerm', 'tittelSkala', 1) ?? 1) * 40);
		const slides = [];
		const push = (segs, big = false, blank = false, notat = '', notatSlot = '', leddStart = false) => slides.push({ big, blank, notat, notatSlot, leddStart, lys: getInnstP('Skjerm', 'lysBakgrunn', false), tekstStorrelse, tittelStorrelse, deler: blank ? [] : (typeof segs === 'string' ? [{ text: segs }] : segs) });
		pptSlidePos = {};
		pptSlotVed = [];
		// Forhåndsvisningen konsumerer SAMME plan som pptx-eksporten (byggSlidePlan)
		// — fordeling av ledd og blanke sider blir da identisk, alltid.
		const kopi = klonMedValg(o, 'Menighet', 'Skjerm');
		// forhåndsvisningen viser ALLTID Skjerm-profilen — les dens valg direkte
		const plan = byggSlidePlan(kopi, {
			tomSlideModus: getInnstP('Skjerm', 'tomSlide', 'av'),
			showInstr: getInnstP('Skjerm', 'instr', true),
			tekstSkala: getInnstP('Skjerm', 'tekstSkala', 1),
			tittelSkala: getInnstP('Skjerm', 'tittelSkala', 1),
			ekstra: getInnstP('Skjerm', 'ekstra', []),
			visLeddtitler: getInnstP('Skjerm', 'leddtitler', false),
			// KRAV 16.12: vedleggenes sideantall inn i planen (én entry per side)
			vedleggData: ppData
		});
		let forrNokkel = null; // forrige ledd med egne slides (vedlegg evt. «ledd-start»)
		plan.forEach((s, idx) => {
			if (s.vedlegg) {
				const ved = s.vedlegg;
				const d = ppData[ved.fil];
				// Når vedlegget er leddets FOERSTE slide (innholdet valgt bort),
				// markeres det som «ledd-start» lik andre ledd-start-slides
				const forstILeddet = !!s.nokkel && s.nokkel !== forrNokkel;
				// Klikk-i-liste: leddets posisjon må registreres OGSÅ når den
				// første sliden er et vedlegg (Evangelium «hode» + tegninger —
				// klikk i leddoversikten rullet ellers ingen steder)
				if (s.nokkel && pptSlidePos[s.nokkel] == null) {
					pptSlidePos[s.nokkel] = slides.length;
					pptSlotVed[slides.length] = s.nokkel;
				}
				// rasteriserte sider (pdf / pptx-via-soffice): én slide per side —
				// likt med eksporten; uten data får vi plassholder med navn
				const sider = d && typeof d === 'object' ? d.sider : null;
				if (s.side != null && sider?.length) {
					// KRAV 16.12: planen har allerede delt opp per side — én slide
					// per entry, ellers dobbelt-ekspanderes vedlegget
					// KRAV 21.12: notater per vedleggsside (sideNotater[sideNr])
					push([], false, false, (ved.sideNotater?.[s.side]) ?? ved.notat ?? '', forstILeddet ? s.nokkel : '', forstILeddet);
					const sl = slides[slides.length - 1];
					sl.vedlegg = { ...ved, bildeUrl: sider[s.side - 1], side: s.side, siderTotal: s.siderTotal ?? sider.length };
					sl.vedleggSlot = { ved: s.ved, side: s.side, nokkel: s.nokkel };
					forrNokkel = s.nokkel;
					return;
				}
				if (sider?.length) {
					sider.forEach((url, di) => {
						push([], false, false, (ved.sideNotater?.[di + 1]) ?? ved.notat ?? '', forstILeddet && di === 0 ? s.nokkel : '', forstILeddet && di === 0);
						const sl = slides[slides.length - 1];
						sl.vedlegg = { ...ved, bildeUrl: url, side: di + 1, siderTotal: sider.length };
						sl.vedleggSlot = { ved: s.ved, side: di + 1, nokkel: s.nokkel };
					});
					forrNokkel = s.nokkel;
					return;
				}
				push([], false, false, ved.notat ?? '', forstILeddet ? s.nokkel : '', forstILeddet);
				const sl = slides[slides.length - 1];
				const medieIkon = ved.type === 'video' ? 'movie-open-outline' : ved.type === 'lyd' ? 'music-box-outline' : null;
				sl.vedlegg = { ...ved, medieIkon, bildeUrl: typeof d === 'string' ? d : (d?.url ?? null) };
				sl.vedleggSlot = { ved: s.ved, side: 0, nokkel: s.nokkel };
				forrNokkel = s.nokkel;
				return;
			}
			if (s.nokkel) forrNokkel = s.nokkel;
			if (s.blank) { push(null, false, true); return; }
			if (s.big && !getInnstP('Skjerm', 'visTittel', true)) return; // tittelsliden kan skrus av
			const slot = s.nokkel ?? '';
			if (slot && pptSlidePos[slot] == null) {
				pptSlidePos[slot] = slides.length;
				pptSlotVed[slides.length] = slot;
			}
			push(s.segs, s.big, false, s.notat ?? '', slot, (s.del ?? 0) === 0 && !!slot);
		});
		pptSlides = slides;
	}
	// bygg forhåndsvisningen når Skjerm-profilen er aktiv eller noe endres (live)
	$effect(() => {
		if (aktiv !== 'Skjerm') return;
		window.__eksPptRuns = (window.__eksPptRuns ?? 0) + 1; // loopsjekk for røyktestene
		// les Skjerm-profilens egne nøkler (følger forhåndsvisningen live ved endring)
		const SK = 'Skjerm';
		for (const k of ['tekstSkala', 'tittelSkala', 'visTittel', 'leddtitler', 'justering', 'tomSlide']) getInnstP(SK, k, undefined);
		ppData; // bilde-/siderdata: forhåndsvisningen bygges på nytt når filene er lest
		getInnstP(SK, 'ekstra', []).length; pptVersjon; o?.name; o?.date;
		Promise.resolve().then(() => {
			try { byggPptSlides(); } catch (e) { console.error('PPTX-forhåndsvisning:', e); window.__pptErr = e?.message + '\n' + (e?.stack ?? '').slice(0, 300); }
		});
	});

	/** Slideposisjoner for klikk-i-liste → scroll: leddnøkkel → slideindeks, 'e<i>' → egne slides. */
	let pptSlidePos = {};
	const regnNokler = () => {
		const n = [];
		o?.sections?.forEach((sec, si) => sec.items?.forEach((it, ii) => { if (it.enabled !== false) n.push(slot(si, ii)); }));
		return n;
	};

	/** Egne slides for en plassering: [{ i, e }] med originalindeks (each-nøkkel). */
	function ekstraEtter(slot) {
		return (getInnst('ekstra', []) ?? []).map((e, i) => ({ e, i })).filter(({ e }) => (e.etter ?? '') === slot);
	}

	/** Flytt egne slide ei én plass opp (-1) eller ned (+1) i layouten. */
	function flyttEkstra(ei, retning) {
		const ekstra = [...getInnst('ekstra', [])];
		const e = ekstra[ei];
		if (!e) return;
		const nokler = regnNokler();
		const gruppe = (slot) => ekstra.map((x, i) => ({ x, i })).filter(({ x }) => (x.etter ?? '') === slot);
		const slot = e.etter ?? '';
		const g = gruppe(slot);
		const pos = g.findIndex(({ i }) => i === ei);
		if (retning < 0) {
			if (pos > 0) {
				const annen = g[pos - 1].i;
				[ekstra[ei], ekstra[annen]] = [ekstra[annen], ekstra[ei]];
			} else if (slot !== '') {
				const idx = nokler.indexOf(slot);
				e.etter = idx <= 0 ? '' : nokler[idx - 1];
			} else return; // aller øverst
		} else {
			if (pos < g.length - 1) {
				const annen = g[pos + 1].i;
				[ekstra[ei], ekstra[annen]] = [ekstra[annen], ekstra[ei]];
			} else {
				const idx = nokler.indexOf(slot);
				if (idx < nokler.length - 1) e.etter = nokler[idx + 1];
				else return; // nederst
			}
		}
		setInnst('ekstra', ekstra);
	}

	/** Drag-drop: plasser egna slide ei etter et ledd (slot) eller etter en annen egna slide. */
	let dragEkstra = null;
	function flyttEkstraTil(ei, mal) {
		const ekstra = [...getInnst('ekstra', [])];
		const e = ekstra[ei];
		if (!e) return;
		if (mal.type === 'item') {
			e.etter = mal.slot;
			setInnst('ekstra', getInnst('ekstra', []));
			return;
		}
		// manuell målt: samme slot som målet, rett etter den i rekkefølgen
		const malIdx = mal.idx;
		e.etter = ekstra[malIdx].etter ?? '';
		const [x] = ekstra.splice(ei, 1);
		const pos = malIdx > ei ? malIdx : malIdx + 1;
		ekstra.splice(pos, 0, x);
		setInnst('ekstra', ekstra);
	}

	/** Ny manuell side rett over/under en eksisterende manuell side (samme plassering i rekkefølgen). */
	function nyPptSideNær(ei, plass) {
		const ekstra = [...(getInnst('ekstra', []) ?? [])];
		const e = ekstra[ei];
		if (!e) return;
		ekstra.splice(plass === 'over' ? ei : ei + 1, 0, { tittel: '', innhold: '', etter: e.etter ?? '' });
		setInnst('ekstra', ekstra);
	}
	/** Ny manuell side over/under et ledd (slot) — «over» plasserer den etter forrige ledd. */
	function nyPptSideVed(slot, plass) {
		let etter = slot;
		if (plass === 'over') {
			const nokler = regnNokler();
			const idx = nokler.indexOf(slot);
			etter = idx <= 0 ? '' : nokler[idx - 1];
		}
		setInnst('ekstra', [...(getInnst('ekstra', []) ?? []), { tittel: '', innhold: '', etter }]);
	}

	/** Høyreklikkmeny for en manuell side: flytting + ny side over/under + fjern. */
	function menyEkstra(e, ei) {
		e.preventDefault();
		openContextMenu(e.clientX, e.clientY, [
			{ label: 'Flytt sliden opp', action: () => flyttEkstra(ei, -1) },
			{ label: 'Flytt sliden ned', action: () => flyttEkstra(ei, 1) },
			'sep',
			{ label: 'Ny side over', action: () => nyPptSideNær(ei, 'over') },
			{ label: 'Ny side under', action: () => nyPptSideNær(ei, 'under') },
			'sep',
			{ label: 'Fjern sliden', action: () => fjernPptSide(ei), danger: true }
		]);
	}
	/** Høyreklikkmeny for et ledd (Skjerm): ny manuell side over/under leddet. */
	/** ':side' per profil — dokument-nivå-sideskift som standard. */
	function sideNa(it) {
		const lagret = lesValg(valgProfil());
		const v = lagret?.[nokkel(it) + ':side'];
		return v !== undefined ? v : !!it.sideskift;
	}

	function menyLedd(e, si, ii) {
		e.preventDefault();
		const it = o.sections[si]?.items?.[ii];
		if (!it) return;
		const k = visningsKode(si, ii, it);
		const punkter = [
			{ label: 'Ta med alt (overskrift + innhold)', checked: k === 'alt', action: () => sett(it, 'alt') },
			{ label: 'Kun overskrift', checked: k === 'hode', action: () => sett(it, 'hode') },
			{ label: 'Helt borte fra eksporten', checked: k === 'borte', action: () => sett(it, 'borte') },
			{ label: 'Følg standarden for profilen', action: () => sett(it, 'standard') }
		];
		if (aktiv === 'Skjerm') {
			punkter.push(
				{ label: 'Ny side over leddet', action: () => nyPptSideVed(slot(si, ii), 'over') },
				{ label: 'Ny side under leddet', action: () => nyPptSideVed(slot(si, ii), 'under') }
			);
		}
		punkter.push({ label: (sideNa(it) ? '✓ ' : '') + 'Sideskift før dette leddet', action: () => { settDel(it, ':side', !sideNa(it)); } });
		openContextMenu(e.clientX, e.clientY, punkter);
	}
	function pptZoomTil(v) {
		const liste = document.querySelector('.ppt-side-liste');
		let anker = null;
		if (liste) {
			const st = liste.getBoundingClientRect();
			for (const s of liste.querySelectorAll('.ppt-side')) {
				if (s.getBoundingClientRect().bottom > st.top) { anker = s; break; }
			}
		}
		pptZoom = Math.min(2, Math.max(0.5, Math.round(v * 100) / 100));
		try { localStorage.setItem('ppt-zoom', String(pptZoom)); } catch {}
		requestAnimationFrame(() => anker?.scrollIntoView({ block: 'start' }));
	}

	/** Lagre egendefinert slidenotat på leddet (brukes av notatvisningens notatfelt). */
	function settSlideNotat(slide, v) {
		// KRAV 21.12: vedleggsslides lagrer per side (sideNotater[sideNr]);
		// side 0 = enkeltvedlegg (video/lyd) — hele vedleggets notat.
		const vs = slide.vedleggSlot;
		if (vs && o) {
			const mm = /^(\d+):(\d+)$/.exec(vs.nokkel ?? '');
			const it = mm ? o.sections?.[+mm[1]]?.items?.[+mm[2]] : null;
			const ved = it?.vedlegg?.[vs.ved];
			if (!ved) return;
			if (vs.side === 0) ved.notat = v;
			else {
				ved.sideNotater ??= {};
				if (v) ved.sideNotater[vs.side] = v;
				else delete ved.sideNotater[vs.side];
			}
			markDirty();
			return;
		}
		const m = /^(\d+):(\d+)$/.exec(slide.notatSlot ?? '');
		if (!m || !o) return;
		const it = o.sections?.[+m[1]]?.items?.[+m[2]];
		if (!it) return;
		it.pptNotat = v;
		markDirty();
		// ingen pptVersjon-økning: o-avlesningen i effekten bygger om, og feltet beholder fokus
	}

	/** Klikk på et lysbilde → scroll leddoversikten til riktig rad. */
	function visListeRad(slot) {
		kobletLås = Date.now() + 900;
		rullTil(document.querySelector('.eksport-liste [data-slot="' + slot + '"]'));
	}
	// dokumentpanelet (TOC) kan navigere direkte til et ledd
	window.__eksTilLedd = (nok) => { try { visListeRad(nok); } catch {} };

	/** Klikk på et ledd i oversikten → scroll forhåndsvisningen til slidet. */
	let pptSlotVed = []; // slideindeks → slot (fylles i byggPptSlides)
	function slotForSlide(idx) {
		for (let i = Math.min(idx, pptSlotVed.length - 1); i >= 0; i--) {
			if (pptSlotVed[i]) return pptSlotVed[i];
		}
		return null;
	}
	/** Klikk på et ledd i oversikten → scroll forhåndsvisningen til slidet. */
	function visSlide(slot) {
		const idx = pptSlidePos[slot];
		if (idx === undefined) return;
		kobletLås = Date.now() + 900;
		const el = [...document.querySelectorAll('#eks-ppt .ppt-side')][idx];
		rullTil(el);
		// kort puls på slidet så det er lett å se hvor man landet
		if (el) {
			el.classList.remove('ppt-puls');
			void el.offsetWidth; // restart animasjonen
			el.classList.add('ppt-puls');
			setTimeout(() => el.classList.remove('ppt-puls'), 1700);
		}
	}
	/** Scroll ETTERDET: kun innenfor forhåndsvisningsruten (første rullbare forfar) — aldri
	 *  vinduet (scrollIntoView rullet hele siden, slik at top-bar-en forsvant). */
	function rullTil(el) {
		if (!el) return;
		for (let n = el.parentElement; n; n = n.parentElement) {
			const st = getComputedStyle(n);
			if (n.scrollHeight > n.clientHeight + 2 && /(auto|scroll)/.test(st.overflowY)) {
				n.scrollTop += el.getBoundingClientRect().top - n.getBoundingClientRect().top - 8;
				return;
			}
		}
	}

	function leggTilPptSide() {
		setInnst('ekstra', [...getInnst('ekstra', []), { tittel: '', innhold: '' }]);
	}
	function fjernPptSide(i) {
		setInnst('ekstra', getInnst('ekstra', []).filter((_, idx) => idx !== i));
	}
	function oppdaterPptSide(i, k, v) {
		setInnst('ekstra', getInnst('ekstra', []).map((e, idx) => idx === i ? { ...e, [k]: v } : e));
	}



	/** Profiler kan deaktiveres for DENNE gudstjenesten (hoyreklikk p profilen):
 *  deaktiverte profiler tas ikke med i eksportn alle profilene.
 *  Lagres i dokumentet (o.eksProfilerAv) og flger .liturgi-filen. */
	let profilerAv = $derived(o?.eksProfilerAv ?? {});
	function profilAv(p) { return !!profilerAv?.[p]; }
	function settProfil(p, av) {
		if (!o) return;
		const nv = { ...(o.eksProfilerAv ?? {}) };
		if (av) nv[p] = true; else delete nv[p];
		o.eksProfilerAv = nv;
		markDirty();
		if (av && aktiv === p) {
			const neste = profiler.find((x) => !nv[x]);
			if (neste) byttProfil(neste);
		}
	}

	/** Kopi av gudstjenesten med bare valgte ledd aktivert for en profil. */
	function klonMedValg(svc, profil, brProfil = null) {
		const kopi = JSON.parse(JSON.stringify(svc));
		// vedleggsbasen: filePath strippedes av JSON-replaceren, og må overføres særskilt
		kopi.__vedleggBase = svc?.filePath ?? '';
		// cwd for vedleggslesing: filePath strippedes av JSON-replaceren, så
		// runtime-basen må overføres særskilt (vedlegg: sidekatalogen)
		kopi.__vedleggBase = svc?.filePath ?? '';
		// profilnavnet trengs for vedleggs-profil-filteret (print/word)
		kopi.__eksProfil = profil;
		// lagrede valg i filen går foran øktens midlertidige valg.
		// brProfil (pptx → Skjerm): SKJERM-profilens visning er styrende for
		// alle per-ledd valg (hovedboks, innhold, innledning/avslutning, bibelref)
		const lagret = brProfil ? lesValg(brProfil) : lesValg(profil);
		const brLagret = lagret;
		// tittelen (navn + dato) og salmeinfo styres av VISNINGSPROFILENs
		// innstillinger: brProfil når den finnes (pptx → Skjerm), ellers
		// profil (print). Da følger 'Eksportér alle' hver profils egne
		// visningsvalg — og Skjerm blir ALDRI overstyrt av Menighet.
		const visProfil = brProfil ?? profil;
		kopi.__visTittel = getInnstP(visProfil, 'tittel', true);
		const visSalmeinfo = getInnstP(visProfil, 'salmeinfo', true);
		const stripSalmeinfo = (t) => !t ? t
			// NB: kollaps ikke \n\n her — tomme linjer mellom salmevers skal overleve
		: t.replace(/^@(?:COPYRIGHT|copyright|c)\b ?\|? ?.*$\n?/gm, '')
				.replace(/^\n+/, '').replace(/\n+$/, '');
		kopi.sections?.forEach((sec, si) => {
			sec.items?.forEach((it, ii) => {
				const original = svc.sections?.[si]?.items?.[ii];
				// «Fjern fra gudstjenesten» i kontekstmenyen gjelder også for eksport
				if (original && original.enabled === false) { it.enabled = false; return; }
				if (!visSalmeinfo) {
					it.text = stripSalmeinfo(it.text);
					if (it.alts?.length) it.alts.forEach((a) => { a.text = stripSalmeinfo(a.text); });
				}
				const kode = tilKode(lagret?.[it.id] ?? standardFor(brProfil ?? profil, it));
				it.enabled = kode !== 'borte';
				// «Korte titler»: salmetittelen vises uten leddets navn (f.eks. uten
				// 'Inngangssalme:') - frst og fremst for plass i 2-kolonne-visningen.
				it.__kortTittel = false;
				if (it.type === 'salme' && getInnstP(brProfil ?? profil, 'korteTitler', false)) {
					it.__kortTittel = true;
					it.heading = '';
				}
				// per-ledd valg: hovedboksen styrer overskriften; «:t» styrer innholdet.
				// NB: «:t» er ikke eksponert for bibelledd (Hele teksten/Bibelref. erstatter den),
				// så et stalte «:t»: false må ikke stripppe bibelteksten når «Hele teksten» er valgt.
				const erB = erBibel(it);
				// per-ledd dele-valg (Skjerm/Menighet): innledning/avslutning kan tas bort.
				// Merkene brukes av Smart-modusen: skjulte deler gir blank side.
				const innholdBorte = (!erB && lagret?.[it.id + ':t'] === false);
				if (lagret?.[it.id + ':i'] === false) { it.introAlts = []; it.__skjultIntro = true; }
				if (lagret?.[it.id + ':a'] === false) { it.avslutningAlts = []; it.__skjultAvsl = true; }
				it.__visOverskrift = it.enabled;
				it.__visInnhold = kode === 'alt' && ((!erB && lagret?.[it.id + ':t'] !== undefined) ? lagret[it.id + ':t'] : true);
				// eksternt innhold pr ledd pr profil (':ved' i leddoversikten)
				it.__vedleggAv = lagret?.[it.id + ':ved'] !== false;
				// sideskift pr ledd pr profil (':side'); dokument-nivå-verdien er standard
				it.__sideskift = lagret?.[it.id + ':side'] !== undefined ? lagret[it.id + ':side'] : !!it.sideskift;
				// per-ledd bibelreferanse: er Bibelreferanse-valgt, skift innholdet til referansen
				// og legg referansen til overskriften
				const bref = brProfil ? (brLagret?.[it.id + ':br'] ?? false)
					: (lagret?.[it.id + ':br'] !== undefined ? lagret[it.id + ':br'] : (profil === 'Menighet' && erBibel(it)));
				if (bref) {
					const r = bibelref(it);
					if (r) {
						if (it.alts?.length) {
							const refs = Array.isArray(r) ? r : it.alts.map(() => r);
							it.alts.forEach((alt, ai) => { if (refs[ai]) alt.text = refs[ai]; });
							if (it.alts[it.selAlt ?? 0]?.text) it.__ref = it.alts[it.selAlt ?? 0].text;
						} else {
							it.__ref = it.text;
							it.text = r;
						}
						// referansen skal frem i overskriften: «3. Andre lesning — Rom 4,1-8»
						if (it.__ref || r) it.heading = (it.heading || '').replace(/\s*—\s*[^—]*$/, '') + ' — ' + (Array.isArray(r) ? r[it.selAlt ?? 0] || r[0] || '' : r);
						it.__visInnhold = false; // kun referansen i overskriften — ingen innholdsslides/avsnitt
					}
				}
				// INNHOLDET OVERSTYRER innledning/avslutning: skjult innhold tar dem med seg ut
				if (innholdBorte || it.__visInnhold === false) {
					// Leddet vises fortsatt på Skjerm når vedleggene følger — da skal ikke
					// Smart sette blank FØR leddet (vedlegget blir «første» lysbilde)
					const bareVedlegg = it.__vedleggAv !== false &&
						(it.vedlegg ?? []).some((v) => vedleggProfil(v, 'Skjerm'));
					if (it.introAlts?.length) { it.introAlts = []; it.__skjultIntro = !bareVedlegg; }
					if (it.avslutningAlts?.length) { it.avslutningAlts = []; it.__skjultAvsl = true; }
				}
			});
		});
		return kopi;
	}

	/** Bibelreferanse-modus per ledd: finn referansen i teksten (tre former: BIBELREF-linjen,
	 *  «står skrevet i/hos [ref]:»-innledningen og referansen som siste linje, f.eks. «Sal 68,21»).
	 *  Uten kjent referanse brukes kirkeårets oppslag (Første/Andre lesning/Evangelium ↔ L1/L2/E). */
	function bibelref(it) {
		const k = o?.date ? lookupKirkeaar(o.date) : null;
		const kkRefs = k ? { første: k.L1, andre: k.L2, evangelium: k.E } : {};
		const finnRef = (tekst) => {
			if (!tekst) return null;
			const fn = tekst.match(/^BIBELREF \| ?(.*)$/m);
			if (fn) return fn[1].trim();
			const intro = tekst.match(/står skrevet (?:i\/hos|i|hos) ([^:\n]+):/);
			if (intro && /\d/.test(intro[1])) return intro[1].trim();
			// siste linje som ligner en referanse (kort, uten rollemerk/skille/tegnsetting, med tall)
			const linjer = tekst.split('\n').map((l) => l.trim()).filter(Boolean);
			const siste = linjer.at(-1) ?? '';
			if (linjer.length > 1 && /^[^|:;.!?]{1,30}$/.test(siste) && /[,0-9]/.test(siste)) return siste;
			return null;
		};
		if (it.alts?.length) {
			const refs = [];
			for (const alt of it.alts) refs.push(finnRef(alt.text));
			// leddet har ingen referanse i teksten — slå opp kirkeårets referanse
			const h = (it.heading || '').toLowerCase();
			if (refs.every((r) => !r)) {
				const kkr = h.includes('evangelium') ? kkRefs?.evangelium : h.includes('andre') ? kkRefs?.andre : h.includes('første') ? kkRefs?.første : null;
				if (kkr) refs.fill(kkr);
			}
			return refs;
		}
		const ref = finnRef(it.text);
		if (ref) return ref;
		const h = (it.heading || '').toLowerCase();
		const kkr = h.includes('evangelium') ? kkRefs?.evangelium : h.includes('andre') ? kkRefs?.andre : h.includes('første') ? kkRefs?.første : null;
		return kkr ?? null;
	}

	function baseNavn(profil) {
		return safeName([o?.date ?? '', o?.name ?? '', profil].filter(Boolean).join(' - '));
	}

	/** Les vedleggsfiler för eksporten (data + mål i px). Med thumbnails på
	 *  rasteriseres også pdf-en — og pptx via LibreOffice — til side-bilder. */
	async function hentVedleggData(thumb) {
		const ut = {};
		const filer = new Set();
		for (const sec of (o?.sections ?? [])) for (const it of (sec.items ?? [])) for (const v of (it.vedlegg ?? [])) {
			if (v.type === 'bilde' || v.type === 'pdf' || /\.(pdf|pptx|ppt|odp)$/i.test(v.fil ?? '')) filer.add(v.fil);
		}
		await Promise.all([...filer].map(async (fil) => {
			try {
				if (/\.(pptx|ppt|odp)$/i.test(fil)) {
					const c = await window.liturgi?.vedleggSofficePdf?.(o.filePath ?? '', fil);
					if (!c?.ok) return;
								const m = await rasteriserPdf(c.data, 'application/pdf');
				ut[fil] = { data: 'data:application/pdf;base64,' + c.data, mime: 'application/pdf', sider: m.sider, pw: m.pw, ph: m.ph };
					return;
				}
				const r = await window.liturgi?.vedleggLes?.(o.filePath ?? '', fil);
				if (!r?.ok) return;
				if ((r.mime ?? '').includes('pdf')) {
					const m = await rasteriserPdf(r.data, r.mime);
				ut[fil] = { data: 'data:application/pdf;base64,' + r.data, mime: r.mime, sider: m.sider, pw: m.pw, ph: m.ph };
					return;
				}
				const url = 'data:' + (r.mime ?? 'image/png') + ';base64,' + r.data;
				const m = await new Promise((res) => {
					const img = new Image();
					img.onload = () => res({ w: img.naturalWidth, h: img.naturalHeight });
					img.onerror = () => res(null);
					img.src = url;
				});
				ut[fil] = { data: url, mime: r.mime, ...(m ? { w: m.w, h: m.h } : {}) };
			} catch { }
		}));
		return ut;
	}

	// vedleggs-bilder til forhåndsvisningen: bilder leses, pdf/pptx-sider
	// rasteriseres (pdf direkte, presentasjonsfiler via LibreOffice) så
	// forhåndsvisningen viser akkurat det eksporten gjør
	let ppData = $state({});
	$effect(() => {
		window.__eksPpDataRuns = (window.__eksPpDataRuns ?? 0) + 1; // loopsjekk for røyktestene
		ppData = {};
		const filpath = o?.filePath ?? '';
		const filer = new Set();
		for (const sec of (o?.sections ?? [])) for (const it of (sec.items ?? [])) for (const v of (it.vedlegg ?? [])) {
			// ALLE vedlegg lastes (også mål print) — print-profilenes forhåndsvisning
			// tegner dem likeeins; Skjerm-eksporten filtrerer selv på maal
			if (v.type === 'bilde' || v.type === 'pdf' || /\.(pdf|pptx|ppt|odp)$/i.test(v.fil ?? '')) filer.add(v.fil);
		}
		// film: poster-frame (ffmpeg, hurtiglagret) vises i forhåndsvisningen
		for (const sec of (o?.sections ?? [])) for (const it of (sec.items ?? [])) for (const v of (it.vedlegg ?? [])) {
			if (v.type !== 'video') continue;
			Promise.resolve().then(async () => {
				try {
					const p = await window.liturgi?.vedleggPoster?.(filpath, v.fil ?? '');
					if (p?.ok) ppData = { ...ppData, [v.fil]: { url: 'data:' + p.mime + ';base64,' + p.data, medie: 'video' } };
				} catch (e) { console.error('vedlegg-poster feila for', v.fil, e?.message ?? e); }
			});
		}
		[...filer].forEach(async (fil) => {
			try {
				if (/\.(pptx|ppt|odp)$/i.test(fil)) {
					const c = await window.liturgi?.vedleggSofficePdf?.(filpath, fil);
					if (!c?.ok) { console.error('vedlegg (soffice) feila:', fil, c?.error); return; }
					const m = await rasteriserPdf(c.data, 'application/pdf');
					ppData = { ...ppData, [fil]: { sider: m.sider, pw: m.pw, ph: m.ph } };
					return;
				}
				const r = await window.liturgi?.vedleggLes?.(filpath, fil);
				if (!r?.ok) { console.error('vedlegg kunne ikke leses:', fil, r?.error); return; }
				if ((r.mime ?? '').includes('pdf')) {
					const m = await rasteriserPdf(r.data, r.mime);
					ppData = { ...ppData, [fil]: { sider: m.sider, pw: m.pw, ph: m.ph } };
					return;
				}
				const url = 'data:' + (r.mime ?? 'image/png') + ';base64,' + r.data;
				const md = await new Promise((res) => {
					const img = new Image();
					img.onload = () => res({ w: img.naturalWidth, h: img.naturalHeight });
					img.onerror = () => res(null);
					img.src = url;
				});
				// objekt (ikke ren streng) slik at forhåndsvisningen får pixlmålene —
				// PDF-motoren regner høyden ut av w/h; mangler de blir den NaN
				ppData = { ...ppData, [fil]: { url, w: md?.w, h: md?.h } };
			} catch (e) { console.error('vedlegg-forhåndsvisning feila for', fil, e?.message ?? e); }
		});
	});

	async function eksporterProfil(profil) {
		if (profil === 'Skjerm') return eksporterPptx(); // Skjerm-profilen eksporterer PPTX
		const base = baseNavn(profil);
		let n = 0;
		// vedlegg til print: filinnholdet forhåndsleses (bilde-data + mål)
		const vedleggData = await hentVedleggData(true);
		// Menighetsprogrammet har aldri instruksjoner; ellers PROFILENS egne instr-valg
		const instr = profil === 'Menighet' ? false : getInnstP(profil, 'instr', true);
		if (formater.word) {
			let kopi = klonMedValg(o, profil);
			const res = await exportWord(kopi, instr, base + '.docx', {
				tittel: getInnstP(profil, 'tittel', true),
				vedleggThumb: getInnstP(profil, 'vedleggThumb', false),
				vedleggData,
				storrelse: getInnstP(profil, 'storrelse', 'A5'),
				kolonner: getInnstP(profil, 'kolonner', profil === 'Menighet' ? 2 : 1),
				marger: getInnstP(profil, 'marger', profil === 'Menighet' ? 'smal' : 'normal'),
				visAvsnittstitler: getInnstP(profil, 'visAvsnittstitler', true),
				avstand: getInnstP(profil, 'avstand', 'normal'),
				kortRefreng: getInnstP(profil, 'kortRefreng', false),
				skriftSkala: { hoveddel: 1, ledd: 1, tekst: 1, ...(o?.eksportInnst?.[profil]?.skriftSkala ?? {}) }
			}, isElectron);
			if (res) {
				const r = await window.liturgi.lagrePdf(res.base64, res.filnavn, o.filePath);
				if (r.ok) { toast.success(res.filnavn + ' → ' + r.filePath); n++; }
				else toast.error('Klarte ikke lagre: ' + (r.error ?? 'ukjent feil'));
			} else n++;
		}
		if (formater.pdf && isElectron) {
						let kopi = klonMedValg(o, profil);
								const { base64 } = buildPdfBase64(kopi, instr, {
						vedleggThumb: getInnstP(profil, 'vedleggThumb', false),
						vedleggData,
						storrelse: getInnstP(profil, 'storrelse', 'A5'),
						kolonner: getInnstP(profil, 'kolonner', profil === 'Menighet' ? 2 : 1),
						marger: getInnstP(profil, 'marger', profil === 'Menighet' ? 'smal' : 'normal'),
						tittel: getInnstP(profil, 'tittel', true),
						visAvsnittstitler: getInnstP(profil, 'visAvsnittstitler', true),
						avstand: getInnstP(profil, 'avstand', 'normal'),
						kortRefreng: getInnstP(profil, 'kortRefreng', false),
						skriftSkala: { hoveddel: 1, ledd: 1, tekst: 1, ...(o?.eksportInnst?.[profil]?.skriftSkala ?? {}) }
					});
			const r = await window.liturgi.lagrePdf(base64, base + '.pdf', o.filePath);
			if (r.ok) { toast.success('PDF: ' + r.filePath); n++; }
			else toast.error('Klarte ikke lagre PDF: ' + (r.error ?? 'ukjent feil'));
		}
		return n;
	}

	/** PowerPoint-eksporten (Skjerm-profilen): følger Menighet-utvalget; instruksjoner per dokument. */
	async function eksporterPptx() {
		// Skjerm-profilen eksporterer kun når PowerPoint-formatet er valgt
		if (!formater.pptx) { toast.info('PowerPoint (Skjerm) er ikke valgt under Format.'); return 0; }
		// utvalg og deler = Skjerm-profilens visning; ALLE innstillingene leses
		// fra Skjerm-profilen (getInnstP), så 'Eksportér alle' følger dem
		const kopi = klonMedValg(o, 'Menighet', 'Skjerm');
		const res = await exportPptx(kopi, {
			filnavn: baseNavn('Skjerm') + '.pptx',
			tomSlideModus: getInnstP('Skjerm', 'tomSlide', 'av'),
			showInstr: getInnstP('Skjerm', 'instr', true),
			tekstSkala: getInnstP('Skjerm', 'tekstSkala', 1),
			tittelSkala: getInnstP('Skjerm', 'tittelSkala', 1),
			ekstra: getInnstP('Skjerm', 'ekstra', []),
			visTittel: getInnstP('Skjerm', 'visTittel', true),
			visLeddtitler: getInnstP('Skjerm', 'leddtitler', false),
			justering: getInnstP('Skjerm', 'justering', 'center'),
			lysBakgrunn: getInnstP('Skjerm', 'lysBakgrunn', false),
			kortRefreng: getInnstP('Skjerm', 'kortRefreng', false),
			// vedlegs-filer som ikke kom med i eksporten: melding i stedet for stillhet
			paaVedleggFeil: (feil) => toast.warning('Ikke med i eksporten — ' + feil.join('; '))
		}, isElectron);
		if (res) {
			const r = await window.liturgi.lagrePdf(res.base64, res.filnavn, o.filePath);
			if (r.ok) { toast.success(res.filnavn + ' → ' + r.filePath); }
			else toast.error('Klarte ikke lagre: ' + (r.error ?? 'ukjent feil'));
			// lysbildemanus: medarbeider-utvalg og -format, lysbildenummer i venstre marg.
			// Formatet følger eksportens formatvalg (Word/PDF) — fallback PDF.
			let n = r.ok ? 1 : 0;
			const vilWord = !!formater.word, vilPdf = !!formater.pdf;
			const lysFormater = vilWord || vilPdf ? { word: vilWord, pdf: vilPdf || !vilWord } : { word: false, pdf: true };
			if (formater.lysManus && res.plan && (lysFormater.word || lysFormater.pdf)) {
				const medKopi = klonMedValg(o, 'Medarbeider');
				const tall = lysbildeTallFor(res.plan, medKopi, { storrelse: Math.round(getInnst('tekstSkala', 1) * 38), visLeddtitler: getInnst('leddtitler', false) });
				// planens slidegrupper per ledd: kilden til tall-plasseringen i manuset
				const planGrupper = {};
				for (const s of res.plan) {
					if (s.nokkel == null || s.blank) continue;
					(planGrupper[s.nokkel] ??= []).push(s.segs);
				}
				Object.defineProperty(tall.lysPpt, 'grupper', { value: planGrupper, enumerable: false });
				// planens ren-tekst per slide (for tekstmatching ved margtall): gjr
				// nummerplasseringen robust nr innledning/avslutning-valgene skiller
				// seg mellom profilene (manus-gruppene matches p innhold, ikke index)
				const planTekst = {};
				for (const s of res.plan) {
					if (s.nokkel == null || s.blank) continue;
					const txt = (Array.isArray(s.segs) ? s.segs.map((x) => x.text).join('') : String(s.segs ?? '')).replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 60);
					if (!txt) continue;
					(planTekst[s.nokkel] ??= []).push({ n: s.nr, tekst: txt, del: s.del ?? 0 });
				}
				Object.defineProperty(tall.lysPpt, 'planTekst', { value: planTekst, enumerable: false });
				// vedleggs-slidenes numre per ledd: kommer fra planen via
				// lysbildeTallFor (tall.vedleggs = per vedlegg, per side)
				// filnavnet: profilen (Medarbeider) byttes ut med «Lysbildemanus»
				const base = safeName([o?.date ?? '', o?.name ?? '', 'Lysbildemanus'].filter(Boolean).join(' - '));
				const innst = {
					tomSlideModus: getInnstP('Skjerm', 'tomSlide', 'av'),
					storrelse: getInnstP('Medarbeider', 'storrelse', 'A5'),
					kolonner: getInnstP('Medarbeider', 'kolonner', 1),
					marger: getInnstP('Medarbeider', 'marger', 'normal'),
					tittel: getInnst('tittel', true),
					visAvsnittstitler: getInnstP('Medarbeider', 'visAvsnittstitler', true),
					avstand: getInnstP('Medarbeider', 'avstand', 'normal'),
					kortRefreng: getInnstP('Medarbeider', 'kortRefreng', false),
					skriftSkala: { hoveddel: 1, ledd: 1, tekst: 1, ...(o?.eksportInnst?.['Medarbeider']?.skriftSkala ?? {}) },
					lysbildeTall: tall,
					// vedleggene følger med også i manuset (samme som Medarbeider-utskriften)
					vedleggData: await hentVedleggData(true),
					vedleggThumb: getInnstP('Medarbeider', 'vedleggThumb', false)
				};
				if (lysFormater.pdf && isElectron) {
					const { base64 } = buildPdfBase64(medKopi, getInnst('instr', true), innst);
					const rp = await window.liturgi.lagrePdf(base64, base + '.pdf', o.filePath);
					if (rp.ok) { toast.success('Lysbildemanus (PDF) → ' + rp.filePath); n++; }
					else toast.error('Klarte ikke lagre manuset: ' + (rp.error ?? 'ukjent feil'));
				}
				if (lysFormater.word) {
					const rw = await exportWord(medKopi, getInnst('instr', true), base + '.docx', innst, isElectron);
					if (rw) {
						const rd = await window.liturgi.lagrePdf(rw.base64, rw.filnavn, o.filePath);
						if (rd.ok) { toast.success('Lysbildemanus (Word) → ' + rd.filePath); n++; }
						else toast.error('Klarte ikke lagre manuset: ' + (rd.error ?? 'ukjent feil'));
					} else n++;
				}
			}
			return n;
		}
		return 0;
	}


	window.__eksporterAlle = () => eksporterAlle(); // kontekstmenyen kan eksportere direkt
	async function eksporterAlle() {
		if (!o) return;
		eksporterer = true;
		try {
			let n = 0;
			for (const p of profiler) {
				if (o.eksProfilerAv?.[p]) continue; // deaktivert for denne gudstjenesten
				if (p === 'Skjerm' && !formater.pptx) continue; // PPTX kun når formatet er valgt
				n += await eksporterProfil(p);
			}
			// myPresenter-pakken er ikke profil-basert: én pakke per gudstjeneste
			if (__DEV_MODE__ && (formater.mp || formater.mpPy)) n += await eksporterMypresenterFiler();
			if (n) toast.success(n === 1 ? 'Eksportert 1 fil' : 'Eksportert ' + n + ' filer');
		} catch (e) {
			toast.error('Klarte ikke eksportere: ' + e.message);
		} finally {
			eksporterer = false;
		}
	}

	async function eksporterKunAktiv() {
		if (!o) return;
		eksporterer = true;
		try {
			let n = await eksporterProfil(aktiv);
			if (__DEV_MODE__ && (formater.mp || formater.mpPy)) n += await eksporterMypresenterFiler();
			if (n) toast.success('Eksportert «' + aktiv + '»');
		} catch (e) {
			toast.error('Klarte ikke eksportere: ' + e.message);
		} finally {
			eksporterer = false;
		}
	}

	$effect(() => {
		// Eksportmodulen skal alltid starte med toppen i viewet: #main beholder
		// scrollTop fra redigeringsvisningen (overflow:hidden klemmer den til
		// marg-overflowen på 84 px) og toppen forsvinner ut av vinduet.
		const main = document.querySelector('main');
		if (main) main.scrollTop = 0;
		document.documentElement.scrollTop = 0;
		window.scrollTo(0, 0);
	});
</script>
<svelte:window onclick={stengDrops} />

<div id="eksport-side" role="presentation" oncontextmenu={(e) => { if (e.target.closest('.eksport-rad, .ppt-side')) return; e.preventDefault(); eksMeny(e.clientX, e.clientY); }}>

	{#if !o || (app.kind !== 'service' && app.kind !== 'template')}
		<p class="eksport-ingress">Åpne en gudstjeneste eller en mal for å eksportere.</p>
	{:else}
		<p class="eksport-ingress">Velg profil til høyre, juster leddene som skal med, og eksportér.</p>


		<details class="eks-baand-fold" bind:open={eksFold}>
			<summary class="eks-fold-sum">
				{@html mdi('tune', 14)} Verktøy
				<span class="eks-fold-pil">{@html mdi(eksFold ? 'chevron-up' : 'chevron-down', 14)}</span>
			</summary>
			<div class="eks-baand">
			<button class="eks-flere" title="Flere valg" onclick={(e) => eksMeny(e.clientX, e.clientY)}>{@html mdi('tune', 14)} Valg {@html mdi('chevron-down', 12)}</button>
			{#if aktiv === 'Skjerm'}
			<div class="eks-drop">
				<button class="eks-flere" title="Typografi: skriftstørrelse på slidene og tittelsliden, og tekstjustering" onclick={() => veksleDrop('skermo')}>
					{@html mdi('format-bold', 14)} Typografi <span class="eks-chip">{typoChipSkjerm}</span> {@html mdi('chevron-down', 12)}
				</button>
				{#if dropApen === 'skermo'}
				<div class="eks-drop-meny" role="menu">
					<div class="eks-drop-rad"><span>Tekst (pt)</span><input type="number" min="12" max="60" step="any" value={Math.round(getInnst('tekstSkala', 1) * 38)} onchange={(e) => { setInnst('tekstSkala', +e.currentTarget.value / 38); }} /></div>
					<div class="eks-drop-rad"><span>Tittel (pt)</span><input type="number" min="20" max="90" step="any" value={Math.round(getInnst('tittelSkala', 1) * 40)} onchange={(e) => { setInnst('tittelSkala', +e.currentTarget.value / 40); }} /></div>
					<div class="eks-drop-rad"><span>Justering</span><select value={getInnst('justering', 'center')} onchange={(e) => { setInnst('justering', e.currentTarget.value); }}><option value="left">Venstrejustert</option><option value="center">Sentrert</option><option value="right">Høyrejustert</option></select></div>
				</div>
				{/if}
			</div>
			<div class="eks-drop">
				<button class="eks-flere" title="Visning: hva som vises på slidene" onclick={() => veksleDrop('skermvis')}>
					{@html mdi('presentation', 14)} Visning <span class="eks-chip">Visning ({visningTell})</span> {@html mdi('chevron-down', 12)}
				</button>
				{#if dropApen === 'skermvis'}
				<div class="eks-drop-meny" role="menu">
					<div class="eks-drop-rad"><Toggle class="eks-toggle" pressed={getInnst('leddtitler', false)} title="Leddtitler med på slidene (standard uten)" onPressedChange={(v) => setInnst('leddtitler', v)}>{@html mdi('format-title', 14)} Leddtitler</Toggle></div>
					<div class="eks-drop-rad"><Toggle class="eks-toggle" pressed={getInnst('visTittel', true)} title="Tittelslide med navn og dato" onPressedChange={(v) => setInnst('visTittel', v)}>{@html mdi('presentation', 14)} Tittelslide</Toggle></div>
					<div class="eks-drop-rad"><Toggle class="eks-toggle" pressed={getInnst('instr', true)} title="Instruksjonene (rød kursiv) med på slidene" onPressedChange={(v) => { setInnst('instr', v); pptVersjon++; }}>{@html mdi('text', 14)} Instruksjoner</Toggle></div>
					<div class="eks-drop-rad"><Toggle class="eks-toggle" pressed={getInnst('salmeinfo', true)} title="Salmeinfo (tekst/melodi/oversettelse og ©-linjer fra salmedatabasen) med i eksporten. Gjelder alle profiler." onPressedChange={(v) => setInnst('salmeinfo', v)}>{@html mdi('copyright', 14)} Salmeinfo</Toggle></div>
					<div class="eks-drop-rad"><Toggle class="eks-toggle" pressed={getInnst('lysBakgrunn', false)} title="Lys bakgrunn på slidene (standard mørk)" onPressedChange={(v) => setInnst('lysBakgrunn', v)}>{@html mdi('theme-light-dark', 14)} Lys bakgrunn</Toggle></div>
					<div class="eks-drop-rad"><Toggle class="eks-toggle" pressed={visNotater} title="Notatvisning: notatfelt ved siden av hver slide (notatet følger med til PowerPoint)" onPressedChange={(v) => (visNotater = v)}>{@html mdi('script-text-outline', 14)} Notater</Toggle></div>
				</div>
				{/if}
			</div>
			<div class="eks-felt" title="Blanke sider mellom leddene: Alle = mellom alle ledd, Smart = kun der ledd som ikke er med i presentasjonen ligger mellom viste ledd"><span>Blanke</span><select value={getInnstP('Skjerm', 'tomSlide', 'av')} onchange={(e) => settTomSlideModus(e.currentTarget.value)}>
				<option value="av">Ingen</option>
				<option value="alle">Alle</option>
				<option value="smart">Smart</option>
			</select></div>
			<label class="eksport-chk" title="Lysbildemanus (Word/PDF) eksporteres sammen med PowerPoint-filen — gjelder hele eksporten (Format-valget)"><input type="checkbox" checked={formater.lysManus} onchange={(e) => settFormater('lysManus', e.currentTarget.checked)} /> Lysbildemanus</label>
			<button class="wide eks-ppt-ekstra" title="Legg til en ekstra side med egen tittel og innhold" onclick={leggTilPptSide}>{@html mdi('plus', 13)} Ekstra side</button>
			{:else}
			<div class="eks-drop">
				<button class="eks-flere" title="Sideoppsett: format, kolonner, marger og luft" onclick={() => veksleDrop('side')}>
					{@html mdi('page-layout-sidebar-right', 14)} Sideoppsett <span class="eks-chip">{sideChip}</span> {@html mdi('chevron-down', 12)}
				</button>
				{#if dropApen === 'side'}
				<div class="eks-drop-meny" role="menu">
					<div class="eks-drop-rad"><span>Format</span><select value={getInnst('storrelse', 'A5') === 'A4' ? 'A4' : 'A5'} onchange={(e) => setInnst('storrelse', e.currentTarget.value)}><option value="A4">A4</option><option value="A5">A5</option></select></div>
					<div class="eks-drop-rad"><span>Kolonner</span><select value={String(getInnst('kolonner', 1))} onchange={(e) => setInnst('kolonner', +e.currentTarget.value)}><option value="1">1 kolonne</option><option value="2">2 kolonner</option></select></div>
					<div class="eks-drop-rad"><span>Marger</span><select value={getInnst('marger', aktiv === 'Menighet' ? 'smal' : 'normal')} onchange={(e) => setInnst('marger', e.currentTarget.value)} title="Marger i Word/PDF"><option value="bred">Bred marg</option><option value="normal">Normal marg</option><option value="smal">Smal marg</option></select></div>
					<div class="eks-drop-rad"><span>Avstand</span><select value={getInnst('avstand', 'normal')} onchange={(e) => setInnst('avstand', e.currentTarget.value)} title="Luft får/etter ledd i visning, Word og PDF"><option value="tett">Tett</option><option value="normal">Normal</option><option value="luft">Luftig</option></select></div>
				</div>
				{/if}
			</div>
			<div class="eks-drop">
				<button class="eks-flere" title="Typografi: skriftstørrelser per nivå" onclick={() => veksleDrop('typo')}>
					{@html mdi('format-bold', 14)} Typografi <span class="eks-chip">{typoChip}</span> {@html mdi('chevron-down', 12)}
				</button>
				{#if dropApen === 'typo'}
				<div class="eks-drop-meny" role="menu">
					<div class="eks-drop-rad"><span>Hoveddel</span><input type="number" min="6" max="20" step="any" value={ptVerdi('hoveddel', 11)} onchange={(e) => settPt('hoveddel', e.currentTarget.value, 11)} /></div>
					<div class="eks-drop-rad"><span>Ledd</span><input type="number" min="6" max="20" step="any" value={ptVerdi('ledd', 11)} onchange={(e) => settPt('ledd', e.currentTarget.value, 11)} /></div>
					<div class="eks-drop-rad"><span>Tekst</span><input type="number" min="6" max="20" step="any" value={ptVerdi('tekst', 10)} onchange={(e) => settPt('tekst', e.currentTarget.value, 10)} /></div>
					<button type="button" class="wide eks-tilbakestill" title="Tilbakestill fontstørrelsene (11 / 11 / 10 pt)" onclick={nullstillSkrift}>{@html mdi('refresh', 13)} Tilbakestill</button>
				</div>
				{/if}
			</div>
			<div class="eks-drop">
				<button class="eks-flere" title="Visning: hva som vises i Word/PDF-eksporten" onclick={() => veksleDrop('visning')}>
					{@html mdi('eye-outline', 14)} Visning <span class="eks-chip">Visning ({visningChip})</span> {@html mdi('chevron-down', 12)}
				</button>
				{#if dropApen === 'visning'}
				<div class="eks-drop-meny" role="menu">
					<div class="eks-drop-rad"><Toggle class="eks-toggle" pressed={getInnst('tittel', true)} title="Gudstjenestenavn og dato med i eksporten" onPressedChange={(v) => setInnst('tittel', v)}>{@html mdi('tag-outline', 14)} Vis navn</Toggle></div>
					<div class="eks-drop-rad"><Toggle class="eks-toggle" pressed={getInnst('visAvsnittstitler', true)} title="Hoveddel-overskriftene («Forberedelse», «Hoveddel» …) med i eksporten" onPressedChange={(v) => setInnst('visAvsnittstitler', v)}>{@html mdi('format-header-2', 14)} Hovedtitler</Toggle></div>
					<div class="eks-drop-rad"><Toggle class="eks-toggle" pressed={getInnst('instr', true)} title="Instruksjonene (rød kursiv) med i Word/PDF-eksporten. Menighetsprogrammet har aldri instruksjoner." onPressedChange={(v) => setInnst('instr', v)}>{@html mdi('text', 14)} Instruksjoner</Toggle></div>
					<div class="eks-drop-rad"><Toggle class="eks-toggle" pressed={getInnst('salmeinfo', true)} title="Salmeinfo (tekst/melodi/oversettelse og ©-linjer fra salmedatabasen) med i eksporten. Gjelder alle profiler." onPressedChange={(v) => setInnst('salmeinfo', v)}>{@html mdi('copyright', 14)} Salmeinfo</Toggle></div>
					<div class="eks-drop-rad"><Toggle class="eks-toggle" pressed={getInnst('korteTitler', false)} title="Korte titler: salmene vises som kun nummer og tittel, uten leddets navn (som «Inngangssalme:»). Først og fremst for plass i 2-kolonne-visning." onPressedChange={(v) => setInnst('korteTitler', v)}>{@html mdi('format-title', 14)} Korte titler</Toggle></div>
					<div class="eks-drop-rad"><Toggle class="eks-toggle" pressed={getInnst('vedleggThumb', false)} title='Bilder og pdf/pptx-sider vises som små thumbnails i stedet for full bredde' onPressedChange={(v) => setInnst('vedleggThumb', v)}>{@html mdi('image-outline', 14)} Thumbnails</Toggle></div>
				</div>
				{/if}
			</div>
			{/if}
			</div>
		</details>
		<div class="eksport-kolonner">
			<div class="eksport-liste" use:lenket
				style={mobil.er ? (app.mobilArk === 'eksoversikt' ? 'transform:translateY(0)' : 'transform:translateY(105%)') : ''}>
				{#if mobil.er}
					<!-- runde 6 punkt 5: smal fast header med profilnavnet i leddoversikten -->
					<div class="eks-liste-hode">{@html mdi('eye-outline', 13)} Profil: {aktiv}</div>
				{/if}
									{#each ekstraEtter('') as ee (ee.i)}
						<div class="eksport-rad eksport-egen" role="button" tabindex="0" data-slot={'e' + ee.i}
						onkeydown={(e) => { if (e.key === 'Enter') visSlide('e' + ee.i); }}
						draggable="true"
						onclick={(e) => { if (!e.target.closest('button, input, textarea')) visSlide('e' + ee.i); }}
						oncontextmenu={(e) => menyEkstra(e, ee.i)}
						ondragstart={(e) => { dragEkstra = ee.i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(ee.i)); }}
						ondragover={(e) => { if (dragEkstra !== null && dragEkstra !== ee.i) e.preventDefault(); }}
						ondrop={(e) => { if (dragEkstra !== null && dragEkstra !== ee.i) { e.preventDefault(); flyttEkstraTil(dragEkstra, { type: 'ekstra', idx: ee.i }); dragEkstra = null; } }}
						ondragend={() => { dragEkstra = null; }}>
							<span class="eks-egen-grep" title="Dra for å flytte sliden">{@html mdi('drag-vertical')}</span>
							<span class="eks-egen-merke" title="Manuelt lagt til slide">manuell</span>
							<div class="eks-egen-felter">
								<input class="ppt-ekstra-tittel" placeholder="Sidetittel (kan stå tom)" value={ee.e.tittel}
									oninput={(e) => oppdaterPptSide(ee.i, 'tittel', e.currentTarget.value)} />
								<textarea class="ppt-ekstra-innhold" rows="2" placeholder="Innhold — tekst til siden (rolle-markering i rødt støttes)"
									value={ee.e.innhold}
									oninput={(e) => oppdaterPptSide(ee.i, 'innhold', e.currentTarget.value)}></textarea>
							</div>
							<button class="eks-egen-slett" title="Fjern sliden" onclick={() => fjernPptSide(ee.i)}>×</button>
						</div>
					{/each}
				{#each o.sections as sec, si (si)}
					<div class="sidehead eksport-seksjon" data-sec={si}>{sec.title}</div>
					{#each sec.items as it, ii (slot(si, ii))}
						<div class="eksport-rad" role="button" tabindex="0" class:med={erMed(si, ii, it)} class:deaktivert={it.enabled === false}
							onkeydown={(e) => { if (e.key === 'Enter') visSide(slot(si, ii)); }}
						data-slot={slot(si, ii)}
						onclick={(e) => { if (e.target.closest('button, input, label, textarea, select, a')) return; if (aktiv === 'Skjerm') visSlide(slot(si, ii)); else visSide(slot(si, ii)); }}
						oncontextmenu={(e) => menyLedd(e, si, ii)}
						ondragover={(e) => { if (aktiv === 'Skjerm' && dragEkstra !== null) e.preventDefault(); }}
						ondrop={(e) => { if (aktiv === 'Skjerm' && dragEkstra !== null) { e.preventDefault(); flyttEkstraTil(dragEkstra, { type: 'item', slot: slot(si, ii) }); dragEkstra = null; } }}>
							{#if it.enabled === false}
								<span class="eksport-fjernet-tag" title="Fjernet fra gudstjenesten i kontekstmenyen — kommer ikke med i eksport">fjernet</span>
							{:else}
								<label class="eksport-hovedchk" title={hovedchkTittel(si, ii, it)}>
									<input type="checkbox" checked={visningsKode(si, ii, it) !== 'borte'}
										indeterminate={visningsKode(si, ii, it) === 'hode'}
										onchange={() => sykleHoved(si, ii, it)} />
									<span class="eksport-hoved-ikon">{@html mdi('format-title')}</span>
								</label>
							{/if}
							{#if it.enabled !== false}
								<div class="eksport-rad-tekst">
									<span class="eksport-rad-nm">{it.heading || it.type}{it.type === 'salme' && (it.salmeNr || it.salmeTittel) ? ': ' + [it.salmeNr, it.salmeTittel].filter(Boolean).join(' ') : ''}{erBibel(it) && visBibel(si, ii, it) && bibelrefTxt(it) ? ' — ' + bibelrefTxt(it) : ''}</span>
									<div class="eksport-rad-knapper">
										{#if !visInnhold && !erBibel(it) && (leddTekst(it) || '').trim()}
											<button type="button" class="eksport-innhold-indi" class:av={!visTekstDel(it)}
												title={visTekstDel(it) ? 'Innholdet er med i eksporten — klikk for å ta det bort' : 'Innholdet er ikke med i eksporten — klikk for å ta det med'}
												onclick={() => settDel(it, ':t', !visTekstDel(it))}>
												{@html mdi('table-of-contents')}
												<span>{visTekstDel(it) ? 'Innhold med' : 'Innhold uten'}</span>
											</button>
										{/if}
										{#if it.introAlts?.length}
											<button type="button" class="eksport-innhold-indi" class:av={!visDel(si, ii, 'i', it)}
												title={visDel(si, ii, 'i', it) ? 'Innledningen er med i eksporten — klikk for å ta den bort' : 'Innledningen er ikke med i eksporten — klikk for å ta den med'}
												onclick={() => settDel(it, ':i', !visDel(si, ii, 'i', it))}>
												{@html mdi('format-quote-open')}
												<span>{visDel(si, ii, 'i', it) ? 'Innledning med' : 'Innledning uten'}</span>
											</button>
										{/if}
										{#if it.avslutningAlts?.length}
											<button type="button" class="eksport-innhold-indi" class:av={!visDel(si, ii, 'a', it)}
												title={visDel(si, ii, 'a', it) ? 'Avslutningen er med i eksporten — klikk for å ta den bort' : 'Avslutningen er ikke med i eksporten — klikk for å ta den med'}
												onclick={() => settDel(it, ':a', !visDel(si, ii, 'a', it))}>
												{@html mdi('account-voice')}
												<span>{visDel(si, ii, 'a', it) ? 'Avslutning med' : 'Avslutning uten'}</span>
											</button>
										{/if}
										{#if erBibel(it)}
{@const bm = bibelModus(si, ii, it)}
<button type="button" class="eksport-innhold-indi" class:av={bm !== 'full'}
	title={bm === 'full' ? 'Hele bibelteksten brukes — klikk for bare bibelreferansen, eller trykk igjen for å ta innholdet bort' : bm === 'hode' ? 'Innholdet er borte (kun overskrift) — klikk for hele bibelteksten' : 'Hele bibelteksten'}
	onclick={() => bibelKlikk(si, ii, it, false)}>
	{@html mdi('book-open-variant')}
	<span>Hele teksten</span>
	</button>
	<button type="button" class="eksport-innhold-indi" class:av={bm !== 'ref'}
	title={bm === 'ref' ? 'Bare bibelreferansen brukes — klikk for hele teksten, eller trykk igjen for å ta innholdet bort' : bm === 'hode' ? 'Innholdet er borte (kun overskrift) — klikk for bare bibelreferansen' : 'Bibelreferanse'}
	onclick={() => bibelKlikk(si, ii, it, true)}>
	{@html mdi('book-open-variant')}
	<span>Bibelref.</span>
	</button>
										{/if}
																				{#if (it.vedlegg ?? []).length}
										<button type="button" class="eksport-innhold-indi" class:av={!visVed(si, ii, it)}
											title={visVed(si, ii, it) ? 'Eksternt innhold er med i eksporten for denne profilen — klikk for å ta det bort' : 'Eksternt innhold er ikke med for dette leddet i eksporten — klikk for å ta det med'}
											onclick={() => { const ny = !visVed(si, ii, it); settDel(it, ':ved', ny); if (ny) for (const v of (it.vedlegg ?? [])) vedleggSetProfil(v, valgProfil(), true); }}>
											{@html mdi('paperclip')}
											<span>{visVed(si, ii, it) ? ('Vedlegg med' + ((it.vedlegg ?? []).length > 1 ? ' (' + it.vedlegg.length + ')' : '')) : 'Vedlegg uten'}</span>
										</button>
{/if}
									</div>
								</div>
							{/if}
						</div>
						{#if visInnhold && it.enabled !== false && erMed(si, ii, it) && ((leddTekst(it) || '').trim() || (erBibel(it) && bibelrefTxt(it)))}
										<div class="eksport-innhold-rad" class:ut={erBibel(it) ? bibelModus(si, ii, it) === 'hode' : !visTekstDel(it)}>
											{#if erBibel(it)}
{@const bm = bibelModus(si, ii, it)}
<button type="button" class="eksport-innhold-indi" class:av={bm !== 'full'}
	title={bm === 'full' ? 'Hele bibelteksten brukes — klikk for bare bibelreferansen, eller trykk igjen for å ta innholdet bort' : bm === 'hode' ? 'Innholdet er borte (kun overskrift) — klikk for hele bibelteksten' : 'Hele bibelteksten'}
	onclick={() => bibelKlikk(si, ii, it, false)}>
	{@html mdi('book-open-variant')}
	<span>Hele teksten</span>
	</button>
	<button type="button" class="eksport-innhold-indi" class:av={bm !== 'ref'}
	title={bm === 'ref' ? 'Bare bibelreferansen brukes — klikk for hele teksten, eller trykk igjen for å ta innholdet bort' : bm === 'hode' ? 'Innholdet er borte (kun overskrift) — klikk for bare bibelreferansen' : 'Bibelreferanse'}
	onclick={() => bibelKlikk(si, ii, it, true)}>
	{@html mdi('book-open-variant')}
	<span>Bibelref.</span>
	</button>
											{:else}
												<label class="eksport-del" title="Innholdet med i eksporten (overskriften styres av hovedboksen)">
													<input type="checkbox" checked={visTekstDel(it)} onchange={(e) => settDel(it, ':t', e.currentTarget.checked)} />
													{@html mdi('text')}
												</label>
											{#if it.introAlts?.length}
												<label class="eksport-del" title={visDel(si, ii, 'i', it) ? 'Innledningen er med i eksporten' : 'Innledningen er ikke med i eksporten'}>
													<input type="checkbox" checked={visDel(si, ii, 'i', it)} onchange={(e) => settDel(it, ':i', e.currentTarget.checked)} />
													{@html mdi('format-quote-open')}
												</label>
											{/if}
											{#if it.avslutningAlts?.length}
												<label class="eksport-del" title={visDel(si, ii, 'a', it) ? 'Avslutningen er med i eksporten' : 'Avslutningen er ikke med i eksporten'}>
													<input type="checkbox" checked={visDel(si, ii, 'a', it)} onchange={(e) => settDel(it, ':a', e.currentTarget.checked)} />
													{@html mdi('account-voice')}
												</label>
											{/if}
{/if}
											<div class="eksport-innhold lit-text">{@html litHtml(erBibel(it) && visBibel(si, ii, it) && bibelrefTxt(it) ? bibelrefTxt(it) : leddTekstValgt(it, si, ii))}</div>
										</div>
									{/if}
	{#if aktiv === 'Skjerm'}
						{#each ekstraEtter(slot(si, ii)) as ee (ee.i)}
							<div class="eksport-rad eksport-egen" role="button" tabindex="0" data-slot={'e' + ee.i}
						onkeydown={(e) => { if (e.key === 'Enter') visSlide('e' + ee.i); }}
						draggable="true"
							oncontextmenu={(e) => menyEkstra(e, ee.i)}
							ondragstart={(e) => { dragEkstra = ee.i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(ee.i)); }}
							ondragover={(e) => { if (dragEkstra !== null && dragEkstra !== ee.i) e.preventDefault(); }}
							ondrop={(e) => { if (dragEkstra !== null && dragEkstra !== ee.i) { e.preventDefault(); flyttEkstraTil(dragEkstra, { type: 'ekstra', idx: ee.i }); dragEkstra = null; } }}
							ondragend={() => { dragEkstra = null; }}>
									<span class="eks-egen-grep" title="Dra for å flytte sliden">{@html mdi('drag-vertical')}</span>
									<span class="eks-egen-merke" title="Manuelt lagt til slide">manuell</span>
									<div class="eks-egen-felter">
										<input class="ppt-ekstra-tittel" placeholder="Sidetittel (kan stå tom)" value={ee.e.tittel}
											oninput={(e) => oppdaterPptSide(ee.i, 'tittel', e.currentTarget.value)} />
										<textarea class="ppt-ekstra-innhold" rows="2" placeholder="Innhold — tekst til siden (rolle-markering i rødt støttes)"
											value={ee.e.innhold}
											oninput={(e) => oppdaterPptSide(ee.i, 'innhold', e.currentTarget.value)}></textarea>
									</div>
									<button class="eks-egen-slett" title="Fjern sliden" onclick={() => fjernPptSide(ee.i)}>×</button>
							</div>
						{/each}
					{/if}
					{/each}
				{/each}
			</div>

						{#if aktiv === 'Skjerm'}
			<div id="eks-ppt" use:pinnehendelse={pptZoomTil} use:lenket>
				<div class="ppt-side-liste" use:lenket>
					{#each pptSlides as slide, si (si)}
						<div class="ppt-rad">
							<div class="ppt-side" role="presentation" class:stor={slide.big} class:tom={slide.blank} class:ledd-start={slide.leddStart} class:lys={slide.lys}
								style="width: {480 * pptZoom}px"
								title={slide.leddStart ? 'Første side i leddet' + (slide.notat ? ': ' + slide.notat : '') : undefined}
								onclick={() => { if (aktiv === 'Skjerm') { const slot = slotForSlide(si); if (slot) visListeRad(slot); } }}>
								{#if !slide.blank}
								<div class="ppt-side-innhold" style="font-size: {(slide.big ? slide.tittelStorrelse : slide.tekstStorrelse) * 0.67 * pptZoom}px; text-align: {getInnst('justering', 'center')}">
									{#if slide.vedlegg}
									{#if slide.vedlegg.bildeUrl}
									<img class="ppt-vedlegg-bilde" src={slide.vedlegg.bildeUrl} alt={slide.vedlegg.navn || slide.vedlegg.fil} />
									{#if slide.vedlegg.medieIkon === 'movie-open-outline'}<span class="ppt-vedlegg-spill" title="Video — spilles av automatisk i PowerPoint">{@html mdi('play-circle-outline', 34)}</span>{/if}
									{#if slide.vedlegg.siderTotal > 1}<span class="ppt-vedlegg-side">{slide.vedlegg.side}/{slide.vedlegg.siderTotal}</span>{/if}
									{:else}
									<span class="ppt-vedlegg"><span class="ppt-vedlegg-ikon">{@html mdi(slide.vedlegg.medieIkon ?? 'paperclip', 22)}</span><span class="ppt-vedlegg-navn">{slide.vedlegg.navn || slide.vedlegg.fil}</span>{#if slide.vedlegg.notat}<span class="ppt-vedlegg-notat">{slide.vedlegg.notat}</span>{/if}</span>
									{/if}
									{:else}
									{#each slide.deler as del}
										<span class:ppt-red={del.red} class:ppt-demp={del.small} class:ppt-bold={del.bold} class:ppt-kursiv={del.italics} class:ppt-sup={del.sup}>{del.text}</span>
									{/each}
									{/if}
								</div>
								{/if}
								{#if slide.notat}
								<span class="ppt-side-notat" title={'Notat: ' + slide.notat}>{@html mdi('script-text-outline', 12)}</span>
								{/if}
								<span class="ppt-side-nr">{si + 1}</span>
							</div>
							{#if visNotater}
								<textarea class="ppt-notat-felt" placeholder={slide.notatSlot ? 'Notat …' : 'Knyttes til leddet'} readonly={!slide.notatSlot && !slide.vedleggSlot}
									value={slide.notat} oninput={(e) => settSlideNotat(slide, e.currentTarget.value)}></textarea>
							{/if}
						</div>
					{/each}
					</div>
					<div class="ppt-flyt-zoom">
					<IkonKnapp label="Zoom ut" onclick={() => pptZoomTil(pptZoom - 0.15)}>−</IkonKnapp>
					<span>{Math.round(pptZoom * 100)} %</span>
					<IkonKnapp label="Zoom inn" onclick={() => pptZoomTil(pptZoom + 0.15)}>+</IkonKnapp>
					</div>
								</div>
							{:else}
			<div id="eks-forhvisning">
				<div class="eks-forh-inner" use:pinnehendelse use:lenket>
				{#if pdfSider.length === 0}
					<p class="eks-forhvisning-lader">Rendrer forhåndsvisning …</p>
				{:else}
					{#each pdfSider as side, si}
						<div class="eks-side" role="presentation" style="width: {side.w * PX_PER_MM * zoomNivå}px"
							onclick={() => { if (aktiv !== 'Skjerm') visSideRad(si + 1); }}>
							<svg class="eks-pdf-svg" viewBox="0 0 {side.w} {side.h}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Side {si + 1}" style="width: {side.w * PX_PER_MM * zoomNivå}px; display: block; background: white">
								{#each side.ops as op}
									{#if op.type === 'text'}
									<text x={op.x} y={op.y} font-size={op.size * 0.35278} font-family={op.font === 'helvetica' ? 'Helvetica, Arial, sans-serif' : '"Times New Roman", Times, serif'} fill={op.color} font-weight={op.style === 'bold' || op.style === 'bolditalic' ? 'bold' : 'normal'} font-style={op.style === 'italic' || op.style === 'bolditalic' ? 'italic' : 'normal'} xml:space="preserve">{op.text}</text>
									{:else if op.type === 'line'}
									<line x1={op.x1} y1={op.y1} x2={op.x2} y2={op.y2} stroke={op.color} stroke-width={op.width} />
									{:else if op.type === 'bilde'}
									<image href={op.data} x={op.x} y={op.y} width={op.w} height={op.h} preserveAspectRatio="none" />
									{/if}
								{/each}
							</svg>
							<span class="eks-side-nr">{si + 1}</span>
						</div>
					{/each}
				{/if}
				</div>
{#if rendrerStatus}
					<div class="eks-status" class:oppdatert={rendrerStatus === 'oppdatert'}>
						{rendrerStatus === 'rendrer' ? '⏳ Rendrer sidene …' : '✓ Oppdatert'}
					</div>
				{/if}
				<div class="eks-flyt-zoom">
					<IkonKnapp label="Zoom ut" onclick={() => zoom(Math.max(0.5, zoomNivå - 0.15))}>−</IkonKnapp>
					<span>{Math.round(zoomNivå * 100)} %</span>
					<IkonKnapp label="Zoom inn" onclick={() => zoom(Math.min(2, zoomNivå + 0.15))}>+</IkonKnapp>
				</div>
			</div>
			{/if}
		</div>

		<aside id="eks-panel" use:portal={'#toc-side'}>
			<div class="biblio-kort">
				<div class="biblio-kort-hode"><span class="sidehead">Profiler</span></div>
				<div class="eksport-profiler">
					{#each profiler as p (p)}
						<button class="eksport-profil" class:sel={aktiv === p} class:prof-av={profilerAv[p]}
							disabled={p === 'Skjerm' && !formater.pptx}
							title={p === 'Skjerm' && !formater.pptx ? 'PowerPoint er ikke valgt under Format - velg det for å aktivere Skjerm-profilen' : profilerAv[p] ? "Deaktivert for denne gudstjenesten - høyreklikk for å aktivere på ny" : "Høyreklikk for å deaktivere profilen for denne gudstjenesten"}
							onclick={() => { if (p === 'Skjerm' && !formater.pptx) return; byttProfil(p); }}
							oncontextmenu={(e) => { e.preventDefault(); e.stopPropagation(); profilMeny(e.clientX, e.clientY, p); }}>{p}</button>
						{#if !INNBYGGET.includes(p)}
							<button class="eksport-profil-slett" title="Slett profilen" onclick={() => slettEgenProfil(p)}>×</button>
						{/if}
					{/each}
				</div>
				<button class="wide" onclick={lagEgenProfil}>+ Ny profil</button>
			</div>

			<div class="biblio-kort">
				<div class="biblio-kort-hode"><span class="sidehead">Format</span></div>
				<div class="eksport-innst-gruppe">
					<label class="eksport-chk"><input type="checkbox" checked={formater.word} onchange={(e) => settFormater('word', e.currentTarget.checked)} /> Word (.docx)</label>
					<label class="eksport-chk"><input type="checkbox" checked={formater.pdf} onchange={(e) => settFormater('pdf', e.currentTarget.checked)} /> PDF (til filsystemet)</label>
					<label class="eksport-chk"><input type="checkbox" checked={formater.pptx} onchange={(e) => settFormater('pptx', e.currentTarget.checked)} /> PowerPoint (skjerm)</label>
					{#if __DEV_MODE__}
					<label class="eksport-chk" title="myPresenter-pakke: .json + .py-runner + dobbeltklikkbare oppstartsfiler (Windows .bat / macOS .command). NB: myPresenter avviser bevisst nettleser-tilkoblinger til det lokale API-et (Origin -> 403), derfor kjøres importen via Python på kirke-PC-en"><input type="checkbox" checked={formater.mpPy} onchange={(e) => settFormater('mpPy', e.currentTarget.checked)} /> myPresenter-pakke (.json + .py + oppstart)</label>
					{/if}
					<button class="wide link-btn" title="Lagre formatvalgene som app-standard (blir med i nye gudstjenester)" onclick={lagreStandardFormater}>Sett standard format</button>
					<button class="wide link-btn" title="Lagre alle profilenes eksportinnstillinger (typografi, sideoppsett, valg) som app-standard — blir arvet av NYE gudstjenester. Manuelle slides og leddvalg følger ikke med." onclick={lagreStandardInnst}>Sett standard innstillinger</button>
				</div>
			</div>
			<div class="biblio-kort">
				<div class="eksport-handling">
					<button class="primary" onclick={eksporterAlle} disabled={eksporterer}>
						{eksporterer ? 'Eksporterer …' : 'Eksportér alle profilene'}
					</button>
					<button onclick={eksporterKunAktiv} disabled={eksporterer}>Eksportér kun «{aktiv}»</button>
					{#if __DEV_MODE__}
					<button class="wide link-btn" title="Sender gudstjenesten rett til myPresenter sitt lokale API (ws://127.0.0.1:4710) — ingen filer. Krever at myPresenter kjører på denne maskinen." onclick={sendTilMypresenter} disabled={eksporterer}>{@html mdi('upload', 14)} Send til myPresenter</button>
					{/if}
					<button class="eks-lagre" title="Lagre dokumentet (.liturgi) og mal-kopien" onclick={(e) => lagreMeny(e)}>{@html mdi('download', 14)} Lagre {@html mdi('chevron-down', 12)}</button>
				</div>
			</div>
		</aside>
	{/if}
</div>
