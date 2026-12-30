<script>
	import Sidebar from '$lib/Sidebar.svelte';
	import Modulfaner from '$lib/Modulfaner.svelte';
	import ModulTopp from '$lib/ModulTopp.svelte';
	import { onMount, untrack } from 'svelte';
	import { openServiceFile, refreshRecentServices } from '$lib/fileio.svelte.js';
	import MobilArk from '$lib/MobilArk.svelte';
	import { haptikk } from '$lib/haptikk.js';
	import { portal } from '$lib/portal.js';
	import { toast } from 'svelte-sonner';
	import { app, veksleSidebar, veksleToc, loadStore, huskFane, dokNoekkel, markDirty, openService, toggleTheme, angreTjeneste } from '$lib/store.svelte.js';
	import { closeModal } from '$lib/modal.svelte.js';
	import NotatSkjerm from '$lib/NotatSkjerm.svelte';
	import { mdi } from '$lib/mdi.js';
	import Editor from '$lib/Editor.svelte';
	import Welcome from '$lib/Welcome.svelte';
	import Maler from '$lib/Maler.svelte';
	import Bibliotek from '$lib/Bibliotek.svelte';
	// Eksport-modulen (største bibliotekene) lastes dynamisk for å dele chunk'en
	let EksportKomp = $state(null);
	$effect(() => {
		if (app.visning === 'eksport' || app.visning === 'eksoversikt' || app.visning === '') {
			import('$lib/Eksport.svelte').then((m) => { EksportKomp = m.default; });
		}
	});
	import EksOversikt from '../lib/EksOversikt.svelte';
	import Salmer from '$lib/Salmer.svelte';
	import Oversikt from '$lib/Oversikt.svelte';
	import MalAlternativer from '$lib/MalAlternativer.svelte';
	import Innstillinger from '$lib/Innstillinger.svelte';
	import Handbok from '$lib/Handbok.svelte';
	import { startTekstCacheBakgrunn } from '$lib/tekstcache.js';

	/** ⌥⌘@ veksler dokumentpanelet (høyremenyen). e.code === 'Backslash' er den
	 *  FYSISKE @-tasten på norsk tastatur (layout-uavhengig) — Electron-menyens
	 *  accelerator '\\\\' traff ikke @-tasten på norsk layout, så bindingen
	 *  ligger her i stedet (menyen har bare klikkbart punkt, ingen accelerator,
	 *  for å unngå dobbeltveksling). */
	function globalTaster(e) {
		const key = e.key;
		if ((e.metaKey || e.ctrlKey) && e.altKey && e.code === 'Backslash') {
			e.preventDefault();
			veksleToc();
			return;
		}
		// 22.12: vim-bindinger i gudstjenestevisningen (kun når vim-modus er
		// aktiv og ingen editor/input har fokus) — j/k flytter mellom leddene,
		// l/enter går inn i leddet, '/' åpner leddsøket, ':' åpner
		// kommandosenteret.
		// 26.12: angre siste endring i den åpne gudstjenesten (⌘Z/Ctrl+Z) —
		// historikk-snapshots lagres ved markDirty (historikk.svelte.js).
		// Virker uavhengig av vim-modus, men ikke under aktiv redigering/modal
		// (CM6 og Dialogene har sine egne undo-håndteringar).
		if ((e.metaKey || e.ctrlKey) && key === 'z' && !document.querySelector('.cmt-boks.redigerer') && !app.modal) {
			e.preventDefault();
			angreTjeneste();
			return;
		}
		if (!app.vimAktiv || app.visning !== 'editor') return;
		// 26.12: chooseOne-modalen (alternativvalg) — vim flytter inn i
		// modalen: j/k flytter markeringen, enter/l velger, esc/h lukker
		if (app.modal?.type === 'chooseOne') {
			const bro = window.__vimChooseOne;
			if (key === 'j' || key === 'k') { e.preventDefault(); bro?.flytt?.(key === 'j' ? 1 : -1); return; }
			if (key === 'Enter' || key === 'l') { e.preventDefault(); bro?.bekreft?.(); return; }
			if (key === 'Escape' || key === 'h') { e.preventDefault(); closeModal(); return; }
			return; // andre taster skal ikke treffe vinduet under
		}
		const m = e.target?.closest?.('.cm-editor, input, textarea, select, [contenteditable]');
		// 22.12: aktiv cm6-redigering — ':' og '/' skal IKKE åpne
		// kommandosenteret før redigeringen er avsluttet (Ferdig); ':' er
		// vim-ex-gården i CM6-selve og j/k/l skal ikke styre visningen
		if (document.querySelector('.cmt-boks.redigerer')) return;
		if (m) return;
		if (e.metaKey || e.ctrlKey || e.altKey) return;
		// flat liste over synlige ledd (si, ii)
		const ledd = (app.current?.sections ?? []).flatMap((sec, s2) => (sec.items ?? []).map((it, i2) => ({ si: s2, ii: i2, it })).filter((x) => !x.it.skjul));
		if (!ledd.length) return;
		if ((key === 'Escape' || key === 'h') && vimNivaa === 'del') {
			// 26.12: Esc fra underdel-nivå tilbake til ledd-markeringen
			e.preventDefault();
			vimNivaa = 'ledd';
			vimDelEl = null;
			const x = ledd[vimLeddIdx >= 0 ? vimLeddIdx : 0];
			if (x) setTimeout(() => vimFremhev(document.getElementById('ledd-' + x.it.id)), 60);
			return;
		}
		if (key === 'j' || key === 'k') {
			e.preventDefault();
			if (vimNivaa === 'del') {
				// 26.12 nivå 2: j/k går mellom leddets underdeler (innledning,
				// hoveddel, avslutning, instruks — bare de som finnes, i den
				// rekkefølgen), med dashed outline på underdelen
				const x = ledd[vimLeddIdx >= 0 ? vimLeddIdx : 0];
				const el = x && document.getElementById('ledd-' + x.it.id);
				const deler = el ? vimDelerFor(el) : [];
				if (!deler.length) { vimNivaa = 'ledd'; return; }
				vimDelIdx = vimDelIdx < 0 ? 0 : (vimDelIdx + (key === 'j' ? 1 : -1) + deler.length) % deler.length;
				const del = deler[vimDelIdx];
				vimFremhev(del);
				vimDelEl = del;
				return;
			}
			// nærmeste ledd fra nåværende scrollpos: behold vim-markøret (vimLedd)
			let idx = vimLeddIdx;
			if (idx < 0) {
				// 26.12: etter manuell rulling er markeringen nullstilt — vim starter
				// fra leddet nærmest der brukeren står (ca. 30 % ned i vinduet)
				const viewY = window.innerHeight * 0.3;
				let best = 0, bestD = Infinity;
				ledd.forEach((x, i) => {
					const el = document.getElementById('ledd-' + x.it.id);
					if (!el) return;
					const d = Math.abs(el.getBoundingClientRect().top - viewY);
					if (d < bestD) { bestD = d; best = i; }
				});
				idx = best;
			} else idx = Math.max(0, Math.min(ledd.length - 1, idx + (key === 'j' ? 1 : -1)));
			vimLeddIdx = idx;
			const x = ledd[idx];
			window.__gaaTilLedd(x.si, x.ii);
			// 22.12: markør-leddet outline'es så det er tydelig hvilket ledd
			// som behandles (j/k går ledd for ledd igjennom hele gudstjenesten)
			setTimeout(() => vimFremhev(document.getElementById('ledd-' + x.it.id)), 60);
		} else if (key === ' ' && vimNivaa === 'del' && vimDelEl) {
			// 26.12: space på markert underdel åpner alternativmodalen (Bytt
			// alternativ) — vim-navigasjonen flytter inn i modalen (se
			// chooseOne-greinen over)
			e.preventDefault();
			vimDelEl.querySelector('.alt-btn')?.click();
			return;
		} else if (key === 'l' || key === 'Enter') {
			e.preventDefault();
			const x = ledd[vimLeddIdx >= 0 ? vimLeddIdx : 0];
			if (!x) return;
			window.__gaaTilLedd(x.si, x.ii);
			if (vimNivaa === 'del') {
				// 26.12 nivå 2: l/enter STARTER redigering av markert underdel
				vimFremhev(null);
				setTimeout(() => vimDelEl?.querySelector('.cmt-boks')?.dispatchEvent(new MouseEvent('click', { bubbles: true })), 60);
				return;
			}
			// 26.12 nivå 1 → 2: leddet har underdeler (innledning/hoveddel/
			// avslutning/instruks)? da går l/enter INN i leddet og markøren
			// står på hoveddelen; ellers redigeres leddet direkte som før
			const el = document.getElementById('ledd-' + x.it.id);
			const deler = el ? vimDelerFor(el) : [];
			if (deler.length > 1) {
				vimNivaa = 'del';
				vimDelIdx = Math.max(0, deler.findIndex((d) => d.dataset.vimDel === 'hoveddel'));
				const del = deler[vimDelIdx];
				vimFremhev(del);
				vimDelEl = del;
				return;
			}
			vimFremhev(null); // redigering tar over — fjern markør-outlinen
			setTimeout(() => {
				const el2 = document.getElementById('ledd-' + x.it.id);
				const boks = el2?.querySelector('.cmt-boks');
				boks?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
			}, 60);
		} else if (key === '/') {
			e.preventDefault();
			window.dispatchEvent(new CustomEvent('apen-palett', { detail: { forhand: '' } }));
		} else if (key === ':') {
			e.preventDefault();
			window.dispatchEvent(new CustomEvent('apen-palett', { detail: { forhand: '' } }));
		}
	}
	/** vim-navigasjon i visningen: siste ledd j/k landet på (-1 = ingen) */
	let vimLeddIdx = $state(-1);
	// 26.12: to nivåer — 'ledd' (j/k ledd for ledd) og 'del' (leddet inn:
	// j/k mellom innledning/hoveddel/avslutning/instruks, l/enter redigerer,
	// esc tilbake til ledd-nivået)
	let vimNivaa = $state('ledd');
	let vimDelIdx = $state(0);
	let vimDelEl = null; // DOM-noden for markert underdel
	/** Underdelene til et ledd i DOM-en, i brukerens rekkefølge:
	 *  innledning → hoveddel → avslutning → instruks (kun de som finnes). */
	function vimDelerFor(leddEl) {
		const rekke = ['innledning', 'hoveddel', 'avslutning', 'instruks'];
		const funnet = [...leddEl.querySelectorAll('[data-vim-del]')];
		return funnet
			.map((el, i) => ({ el, r: rekke.indexOf(el.dataset.vimDel), i }))
			.filter((x) => x.r >= 0)
			.sort((x, y) => x.r - y.r || x.i - y.i)
			.map((x) => x.el);
	}
	let vimMarkEl = null; // DOM-noden med markør-outlinen (ureaktiv)
	/** Fremhev vim-markør-leddet med outline; null fjerner det. */
	function vimFremhev(el) {
		if (vimMarkEl) vimMarkEl.classList.remove('vim-mark');
		vimMarkEl = el ?? null;
		el?.classList.add('vim-mark');
	}
	// bytte visning/tjeneste rydder markøren (og underdel-nivået)
	$effect(() => {
		if (app.visning !== 'editor' || !app.current) { vimFremhev(null); vimNivaa = 'ledd'; vimDelEl = null; }
	});

	// 26.12: manuell rulling fjerner vim-markeringen — neste j/k/l starter
	// fra leddet nærmest der brukeren står. Programmatisk rull (gotoLedd,
	// via __gaaTilLedd/kommandosenteret) setter __navMaal i 900 ms og
	// ignoreres, ellers ville j/k-rullet fjernet sin egen markering.
	function vimScrollRydd(e) {
		if (e.target?.id !== 'main' || app.visning !== 'editor' || window.__navMaal) return;
		vimFremhev(null);
		vimLeddIdx = -1;
		vimNivaa = 'ledd';
		vimDelEl = null;
	}
	document.addEventListener('scroll', vimScrollRydd, { capture: true, passive: true });
	import Kirkeaar from '$lib/Kirkeaar.svelte';

	/** P5/840: i små vinduer går sidemenyen til uttrekk og starter lukket;
	 *  brukeren kan åpne den samme knappen (veksleSidebar). NB: app.sidebarSkjult
	 *  leses i untrack — var den en effekt-avhengighet, re-kjørte effekten ved
	 *  hvert knappeklikk og tvang sidebarSkjult tilbake til true (knappen virket
	 *  aldri i smalt vindu — feilrapport 21.12). */
	let smalVindu = $state(false);
	$effect(() => {
		const mq = window.matchMedia('(max-width: 840px)');
		const synk = () => {
			smalVindu = mq.matches;
			if (mq.matches) untrack(() => {
				if (app.sidebarSkjult !== true) app.sidebarSkjult = true;
				// punkt 12/21.12-runde 5: gå inn i mobil med ALLE menyer lukket —
				// ellers starter siden med dokumentpanelet åpent (tocSkjult er usann
				// på skrivebordet, der panelet ligger fast i siden).
				if (app.tocSkjult !== true) app.tocSkjult = true;
				app.mobilArk = null;
			});
		};
		synk();
		mq.addEventListener('change', synk);
		return () => mq.removeEventListener('change', synk);
	});
	import KirkeaarCache from '$lib/KirkeaarCache.svelte';
	import DokInsp from '$lib/DokInsp.svelte';
	import Modal from '$lib/Modal.svelte';
	import Kommandopalett from '$lib/Kommandopalett.svelte';
	import { saveCurrent, erOriginalMal } from '$lib/fileio.svelte.js';
	import { mobil } from '$lib/mobil.svelte.js';

	loadStore();

	/** Notatvinduet (Electron, alwaysOnTop) laster samme app med ?notat=1:
	 * da vises BARE NotatSkjerm-en, uten sidebar/store-start. */
	const notatModus = typeof window !== 'undefined' && window.location.search.includes('notat=1');

	// mac-menylinjen: dokumenthandlinger av/på etter tilstand
	// NB: sendes KUN når nyttelasten faktisk endrer seg — menyen bygges på nytt
	// i main for hver melding, og hyppige rebuilds gjør snarveiene trege (macOS)
	let sistMenyNyttelast = '';
	$effect(() => {
		if (notatModus) return;
		const nyttelast = { dokumentÅpen: !!app.current, kind: app.kind, tema: app.theme, visning: app.visning, visInnhold: !!app.eksVisInnhold, koblet: app.eksKoblet !== false, harFil: !!app.current?.filePath, forbModul: app.forbModul, forbRediger: app.forbRediger, malKilde: app.kind === 'template' ? (app.current?.__devMal ? 'dev' : (erOriginalMal(app.current) ? 'original' : 'bruker')) : undefined, eks: app.eksMenyTilstand ? JSON.parse(JSON.stringify(app.eksMenyTilstand)) : undefined };
		const json = JSON.stringify(nyttelast);
		if (json === sistMenyNyttelast) return;
		sistMenyNyttelast = json;
		window.liturgi?.sendMenyTilstand?.(nyttelast);
	});

	// DEV: hent dev-tilstand fra main (isPackaged) — styrer dev-verktøyene (Malverktøy)
	let Malverktoy = $state(null); // lastes bare inn i dev-bygg (__DEV_MODE__)
	let Forberedelse = $state(null); // dev-modul: prekenforberedelse-redigering (med Cm6Kilde/CM6)
	let Diff = $state(null); // sammenlign .limal-filer side om side (les-kun modul)
	if (__DEV_MODE__ && typeof window !== 'undefined') {
		if (window.liturgi?.devTilstand) {
			window.liturgi.devTilstand().then((t) => { app.devModus = !!t?.devModus; });
		}
		// Forberedelse er også dev-modul
		import('$lib/Forberedelse.svelte').then((m) => { Forberedelse = m.default; });
		import('$lib/Malverktoy.svelte').then((m) => { Malverktoy = m.default; });
		import('$lib/Diff.svelte').then((m) => { Diff = m.default; });
	}

	// hovedprosessen ber oss lagre og lukke (avsluttingsbekreftelse)
	if (typeof window !== 'undefined' && window.liturgi?.onSaveThenClose) {
		window.liturgi.onSaveThenClose(async () => {
			await saveCurrent();
			window.close();
		});
	}

	/** TOC-chevrons: seksjonene er lukket som standard; chevronen pner ledd-listen
	 *  og ledd-klikket navigerer direkte (redigering: scroll til leddet, eksport:
	 *  rull leddoversikten/forhåndsvisningen). */
	let tocAapen = $state({});
	// punkt 12 (21.12): kun ETT menyvalg åpent — åpning av ett lukker de andre
	function lukkMenyer() {
		app.mobilArk = null;
		app.tocSkjult = true;
	}
	// punkt 3 (21.12): «sist brukt» skal være fersk når dokumentarket åpnes
	$effect(() => {
		if (mobil.er && app.mobilArk === 'dokumenter') untrack(() => { refreshRecentServices(); });
	});
	// punkt 3 (21.12, runde 5b): dokumentlisten per plattform —
	//  Electron: aktiv gudstjeneste + åpne + sist brukte filer;
	//  web: gudstjenestene i localStorage-store (app.services).
	const dokumenter = $derived.by(() => {
		if (typeof window !== 'undefined' && !window.liturgi?.isElectron) {
			return app.services.map((obj) => ({ obj, name: obj.name, path: null, åpenId: 'svc-' + obj.id, dirty: false }));
		}
		const liste = [...app.åpneTjenester];
		if (app.current && !liste.some((x) => x.obj === app.current)) {
			liste.unshift({ obj: app.current, name: app.current.name, path: null, åpenId: app.current.__åpenId, dirty: app.dirty });
		}
		return [...liste, ...app.recentServices.slice(0, 8)];
	});
	// Runde 6 punkt 4 + oppfølging (21.12): touch-følgende swipe mellom
	// modulens undersider. Horisontal intent avgjøres tidlig (|dx| > 14 og
	// |dx| > |dy|); da følger innholdet fingeren (rubber band i endene),
	// vertikal scroll vinner aldri midt i en horisontal drag. Ved slipp:
	// bytt underside ved > 22 % av bredden (eller rask fling), ellers snapp
	// hjem fra der fingeren slapp. Aldri når fingeren starter i
	// redigeringsfelt/skjemafelt eller i drawer/pill-navigasjon.
	let swipeStart = null;
	let foelger = $state(false);
	let swipeFulg = $state(0);
	let snapFra = $state(null);
	let glideRetning = $state('');
	function mainTouchStart(e) {
		const t = e.touches[0];
		swipeStart = {
			x: t.clientX, y: t.clientY, tid: Date.now(),
			felt: !!e.target.closest('input, textarea, select, .cm-editor, [contenteditable], .mobil-ark, #toc-side, .pill-nav')
		};
		snapFra = null;
	}
	// glide-animasjon også ved pill-velg (retning = faneindeks-forskjell)
	function fanerMedGlide(faner) {
		return faner.map((f, i) => ({
			...f,
			velg: () => {
				const aktivIdx = faner.findIndex((x) => x.id === modul.aktiv);
				if (aktivIdx >= 0 && i !== aktivIdx) {
					glideRetning = i > aktivIdx ? 'neste' : 'forrige';
					setTimeout(() => (glideRetning = ''), 260);
				}
				f.velg();
			}
		}));
	}
	function mainTouchMove(e) {
		const st = swipeStart;
		if (!st || st.felt || !mobil.er || !modul?.faner?.length) return;
		const t = e.touches[0];
		const dx = t.clientX - st.x, dy = t.clientY - st.y;
		const idx = modul.faner.findIndex((f) => f.id === modul.aktiv);
		if (idx < 0) return;
		if (!foelger) {
			// vertikal scroll har forrang så lenge den er tydeligst
			if (Math.abs(dy) > 14 && Math.abs(dy) >= Math.abs(dx)) { swipeStart = null; return; }
			// horisontal intent: følg fingeren (kun hvis det finnes en nabo)
			if (Math.abs(dx) < 14 || Math.abs(dx) <= Math.abs(dy)) return;
			if ((idx === 0 && dx > 0) || (idx === modul.faner.length - 1 && dx < 0)) { swipeStart = null; return; }
			foelger = true;
			haptikk('light');
		}
		e.preventDefault(); // lås scroll mens innholdet følger fingeren
		const maks = Math.min(96, window.innerWidth * 0.3);
		let d = dx;
		if (d > maks) d = maks + (d - maks) * 0.25;
		if (d < -maks) d = -maks + (d + maks) * 0.25;
		swipeFulg = d;
	}
	function mainTouchEnd() {
		const st = swipeStart;
		swipeStart = null;
		if (!foelger) return;
		foelger = false;
		const dx = swipeFulg;
		swipeFulg = 0;
		if (!modul?.faner?.length) return;
		const idx = modul.faner.findIndex((f) => f.id === modul.aktiv);
		if (idx < 0) return;
		const w = window.innerWidth;
		const dt = Math.max(1, Date.now() - st.tid);
		const fling = Math.abs(dx) / dt > 0.45 && Math.abs(dx) > 24;
		const bytt = Math.abs(dx) > w * 0.22 || fling;
		if (bytt && dx < 0 && idx < modul.faner.length - 1) {
			haptikk('medium');
			modul.faner[idx + 1].velg();
		} else if (bytt && dx > 0 && idx > 0) {
			haptikk('medium');
			modul.faner[idx - 1].velg();
		} else if (Math.abs(dx) > 2) {
			// snapp hjem fra der fingeren slapp
			snapFra = dx;
			setTimeout(() => (snapFra = null), 300);
		}
	}

	// Touchpad: to-finger swipe horisontalt bytter underside — samme navigasjon
	// som touch-swipe over, drevet av wheel-hendelsene en trackpad sender.
	// Deltene akkumuleres per gest og forbrukes én gang; låsen slipper når
	// gesten er over (ingen wheel-hendelser på et halvt sekund). Vertikal
	// scrolling, pinch (ctrl/meta) og horisontalt rullbare elementer
	// (pill-nav, tabeller) hijackes aldri.
	let wSaml = 0;
	let wLest = false;
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let wTimer;
	/** @param {WheelEvent} e */
	function mainWheel(e) {
		clearTimeout(wTimer);
		wTimer = setTimeout(() => { wSaml = 0; wLest = false; }, 250);
		if (wLest) return;
		if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) { wSaml = 0; return; }
		if (Math.abs(e.deltaY) >= Math.abs(e.deltaX)) { wSaml = 0; return; }
		for (let el = /** @type {HTMLElement} */ (e.target); el && el !== document.body; el = el.parentElement) {
			if (el.scrollWidth > el.clientWidth + 1) {
				const overflowX = getComputedStyle(el).overflowX;
				if (overflowX !== 'visible' && overflowX !== 'hidden') { wSaml = 0; return; }
			}
		}
		// samme felt-unntak som touch-swipeen (editor/skjema/drawers/pill-nav)
		if (/** @type {HTMLElement} */ (e.target).closest?.('input, textarea, select, .cm-editor, [contenteditable], .mobil-ark, #toc-side, #sidebar, .pill-nav')) { wSaml = 0; return; }
		wSaml += e.deltaX;
		if (Math.abs(wSaml) < 60) return;
		const dir = wSaml > 0 ? 1 : -1; // swipe venstre = neste, høyre = forrige
		wSaml = 0;
		wLest = true;
		if (!modul?.faner?.length) return;
		const idx = modul.faner.findIndex((f) => f.id === modul.aktiv);
		if (idx < 0) return;
		const neste = modul.faner[idx + dir];
		if (!neste) return; // ingen wrap på endene
		glideRetning = dir > 0 ? 'neste' : 'forrige';
		setTimeout(() => (glideRetning = ''), 260);
		neste.velg();
	}

	// punkt 2 (21.12): dra-ned-for-å-lukke dokumentpanelet på mobil
	let tocDragY = $state(0);
	let tocDragStart = null;
	function tocNed(e) { tocDragStart = (e.touches?.[0] ?? e).clientY; }
	function tocFlytt(e) {
		if (tocDragStart == null) return;
		tocDragY = Math.max(0, (e.touches?.[0] ?? e).clientY - tocDragStart);
	}
	function tocOpp() {
		if (tocDragY > 80) veksleToc();
		tocDragY = 0;
		tocDragStart = null;
	}
	function leddNavn(it) {
		const TYPE_LABEL = { tekst: 'Tekst', salme: 'Salme', instruks: 'Instruks', lesning: 'Lesning', bonn: 'Bnn' };
		if (it.type === 'salme') {
			const st = [it.salmeNr, it.salmeTittel].filter(Boolean).join(' ');
			return (it.heading ? it.heading + ': ' : '') + (st || 'Salme');
		}
		return it.heading || TYPE_LABEL[it.type] || 'Ledd';
	}
	function gotoLedd(si, it) {
		// eksportmodulen: rull leddoversikten til raden (og forhvisningen ved Skjerm)
		if (document.querySelector('#eksport-side')) {
			window.__eksTilLedd?.(si + ':' + (app.current?.sections?.[si]?.items ?? []).indexOf(it));
			return;
		}
		const el = document.getElementById('ledd-' + it.id);
		// vakt: LitCms caret-cenen (scrollIntoView center) må ikke overrule
		// navigasjons-rullet det neste sekundet
		window.__navMaal = it.id;
		// 26.12: 1500 ms — smooth-rullen kan slippe slutt-scroll-events etter
		// 900 ms, og da ville vimScrollRydd fjerne markeringen vim nettopp satte
		setTimeout(() => { delete window.__navMaal; }, 1500);
		const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (el) el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
		else gotoSec(si);
	}
	// kommandosenter: gå til ledd/seksjon fra ⌥K-paletten
	window.__gaaTilLedd = (si, ii) => gotoLedd(si, app.current?.sections?.[si]?.items?.[ii]);
	window.__gaaTilSec = (i) => gotoSec(i);
	function gotoSec(i) {
		// i eksportmodulen ruller Avsnitt-listen forhåndsvisningen til seksjonens side
		// (manuell scrollTop — scrollIntoView ville også forskjøvet foreldre-containerne)
		if (document.querySelector('#eksport-side')) {
			// glidende rull i forhåndsvisningen (Eksport.svelte) + rull i venstre oversikt
			const liste = document.querySelector('.eksport-liste');
			const hode = liste?.querySelector(`.eksport-seksjon[data-sec="${i}"]`);
			if (liste && hode) liste.scrollTo({ top: Math.max(0, hode.offsetTop - liste.offsetTop - 6), behavior: 'smooth' });
			window.__eksTilSec?.(i);
			return;
		}
		const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		document.getElementById('sec-' + i)?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
	}
	/** Modul-navigasjon: tittel + fane-stripe i SAMME posisjon for alle
	 *  moduler med undermoduler (Gudstjeneste, Bibliotek, Innstillinger). */
	/** Kompakt modul-heading ved rulling: fanestripen forblir synlig (sticky),
	 *  og tittelen krymper når innholdet ruller under den. */
	let mainEl = $state(null);
	// touchmove må være ikke-passiv for at preventDefault skal stoppe scroll
	// midt i en horisontal swipe (Svelte 5 registrerer touchmove passivt)
	$effect(() => {
		const el = mainEl;
		if (!el) return;
		el.addEventListener('touchmove', mainTouchMove, { passive: false });
		return () => el.removeEventListener('touchmove', mainTouchMove);
	});

	/* Rullminne per dokument + fane: hver fane husker sin egen rulleposisjon,
	   så bytte frem og tilbake ikke flytter stedet mellom fanene. */
	let rullMinne = {};
	let aktivRull = '';
	// 'hjem' med åpent dokument = redigeringsvisningen (fallback) — samme rullslot
	const rullNoekkel = $derived(dokNoekkel(app.current, app.kind) + ':' + ((app.current && app.visning === 'hjem') ? 'editor' : app.visning));
	$effect.pre(() => {
		// foer fane-swap: lagre naavaerende rulleposisjon under GAMMEL noekkel
		if (aktivRull && aktivRull !== rullNoekkel && mainEl) rullMinne[aktivRull] = mainEl.scrollTop;
		aktivRull = rullNoekkel;
	});
	$effect(() => {
		const el = mainEl;
		if (!el) return;
		const lagret = rullMinne[rullNoekkel] ?? 0;
		// gjenopprett etter at den nye fanen er montert (dobbel rAF = layout ferdig)
		requestAnimationFrame(() => requestAnimationFrame(() => { el.scrollTop = lagret; }));
	});
	$effect(() => {
		const el = mainEl;
		if (!el) return;
		const onScroll = () => {
			// hysteresis mot kant-hakking: på ved >8px, av først ved <4px —
			// ellers veksler klassen frem/tilbake ved terskelen og flippen
			// spilles på nytt for hvert piksel-opphold
			const t = el.scrollTop;
			if (t > 8) el.classList.add('main-scrollt');
			else if (t < 4) el.classList.remove('main-scrollt');
			// lopende lagring: rulleposisjonen til AKTIV fane
			if (aktivRull) rullMinne[aktivRull] = el.scrollTop;
		};
		el.addEventListener('scroll', onScroll, { passive: true });
		onScroll();
		return () => el.removeEventListener('scroll', onScroll);
	});
	/* husk siste aktive fane per dokument (persistert i db/localStorage) */
	$effect(() => {
		if (notatModus) return;
		const v = app.visning;
		const ok = ['editor', 'oversikt', 'salmer', 'eksport', 'maldeler'];
		if (app.current && ok.includes(v)) huskFane(dokNoekkel(app.current, app.kind), v);
	});

	/* ---------- notatvindu (hovedvindus-siden) ---------- */
	if (!notatModus && typeof window !== 'undefined' && window.liturgi?.onNotatOppdater) {
		// tekst skrevet i notatvinduet → inn i dokumentet (hovedvinduet eier sannheten)
		window.liturgi.onNotatOppdater((t) => {
			if (!app.current || app.kind !== 'service') return;
			if ((app.current.notater ?? '') === (t ?? '')) return;
			app.current.notater = t ?? '';
			markDirty();
		});
	}
	$effect(() => {
		// innhold/navn endret i hovedvinduet (redigering på Oversikt, ny fil, …)
		// → speil til notatvinduet (sist-verdi-vakten der svelger ekoet)
		if (notatModus || !window.liturgi?.notatTil) return;
		window.liturgi.notatTil({ navn: app.current?.name ?? '', tekst: app.current?.notater ?? '' });
	});

	const modul = $derived.by(() => {
		const andre = ['kirkeaar', 'forberedelse', 'bibliotek', 'maler', 'innstillinger', 'malverktoy', 'diff'];
		// en åpen gudstjeneste: redigering/salmer/eksport (visning kan stå på
		// 'hjem' mens dokumentet er åpent — fallback-renderer da editoren)
		if (app.current && app.kind === 'service' && !andre.includes(app.visning)) {
			return {
				// navnet i fanelinjen: synlig oversikt også når sidemenyene er skjult
				tittel: app.current?.name || 'Gudstjeneste',
				aktiv: app.visning === 'salmer' ? 'salmer' : app.visning === 'eksport' ? 'eksport' : app.visning === 'eksoversikt' ? 'eksoversikt' : app.visning === 'oversikt' ? 'oversikt' : 'redigering',
				faner: [
					{ id: 'redigering', navn: 'Redigering', velg: () => { app.visning = 'editor'; } },
					{ id: 'oversikt', navn: 'Oversikt', velg: () => { app.visning = 'oversikt'; } },
					{ id: 'salmer', navn: 'Salmer', velg: () => { app.visning = 'salmer'; } },
					{ id: 'eksport', navn: 'Eksport', velg: () => { app.visning = 'eksport'; } },
					{ id: 'eksoversikt', navn: 'Eksportoversikt', velg: () => { app.visning = 'eksoversikt'; } }
				]
			};
		}
		// isolert eksport (fra Eksportér-knappen i mal-listen): kun eksport-siden
		if (app.current && app.kind === 'template' && app.isolertEksport) {
			return { tittel: (app.current?.name || 'Mal') + ' — eksport', faner: [] };
		}
		// åpen mal: egne undermoduler (Mal/Alternativer/Oversikt/Eksport) —
		// bibliotek-navigasjonen er ikke gyldig i mal-redigeringen
		if (app.current && app.kind === 'template' && !andre.includes(app.visning)) {
			return {
				tittel: app.current?.name || 'Mal',
				aktiv: app.visning === 'maldeler' ? 'alternativer' : app.visning === 'eksport' ? 'eksport' : app.visning === 'eksoversikt' ? 'eksoversikt' : app.visning === 'oversikt' ? 'oversikt' : 'mal',
				faner: [
					{ id: 'mal', navn: 'Mal', velg: () => { app.visning = 'editor'; } },
					{ id: 'alternativer', navn: 'Innstillinger', velg: () => { app.visning = 'maldeler'; } },
					{ id: 'oversikt', navn: 'Oversikt', velg: () => { app.visning = 'oversikt'; } },
					{ id: 'eksport', navn: 'Eksport', velg: () => { app.visning = 'eksport'; } },
					{ id: 'eksoversikt', navn: 'Eksportoversikt', velg: () => { app.visning = 'eksoversikt'; } }
				]
			};
		}
		if (app.visning === 'bibliotek' || app.visning === 'maler') {
			return {
				tittel: 'Bibliotek',
				aktiv: app.visning,
				faner: [
					{ id: 'bibliotek', navn: 'Bibliotek', velg: () => { app.visning = 'bibliotek'; } },
					{ id: 'maler', navn: 'Maler', velg: () => { app.visning = 'maler'; } }
				]
			};
		}
		if (app.visning === 'innstillinger') {
			return {
				tittel: 'Innstillinger',
				aktiv: app.innFane ?? 'generelt',
				faner: [
					{ id: 'generelt', navn: 'Generelt', velg: () => { app.innFane = 'generelt'; } },
					{ id: 'redigering', navn: 'Redigering', velg: () => { app.innFane = 'redigering'; } },
					{ id: 'prekenforberedelse', navn: 'Prekenforberedelse', velg: () => { app.innFane = 'prekenforberedelse'; } }
				]
			};
		}
		return null;
	});

	onMount(() => {
		if (!window.liturgi?.isElectron || notatModus) return;
		startTekstCacheBakgrunn();
		// salmeregistreringer gjort offline kjres nr appen kommer online;
		// markeringen 'Ikke registrert' p salmeleddene tmmes nr ken er utfrt
		const tmmSalmeMarkeringer = () => {
			for (const sec of app.current?.sections ?? []) {
				for (const it of sec.items ?? []) {
					if (it.salmeIkkeRegistrert) it.salmeIkkeRegistrert = false;
				}
			}
		};
		const flush = async () => {
			const r = await window.liturgi.salmeFlushKo?.();
			if (r?.ok && r.registrert > 0) {
				tmmSalmeMarkeringer();
				toast.success(r.registrert === 1 ? 'Salmen er registrert mot gudstjeneste.no' : r.registrert + ' salmer er registrert mot gudstjeneste.no');
			}
		};
		window.addEventListener('online', flush);
		window.liturgi.onSalmeKoFlushet?.((data) => {
			if (!data?.registrert) return;
			tmmSalmeMarkeringer();
			toast.success(data.registrert === 1 ? 'Salmen er registrert mot gudstjeneste.no' : data.registrert + ' salmer er registrert mot gudstjeneste.no');
		});
	});
</script>


{#if notatModus}
	<NotatSkjerm />
{:else}
<div id="app" class:sidebar-skjult={app.sidebarSkjult} class:toc-skjult={app.tocSkjult} class:toc-aktiv={!!app.current || app.portalToc} class:mobil-eks-oversikt={mobil.er && app.mobilArk === 'eksoversikt'} class:mobil-eks-profil={mobil.er && app.mobilArk === 'eksprofil'}>
	<button class="ikon-btn sidebar-toggle" onclick={veksleSidebar}
		title={app.sidebarSkjult ? 'Vis sidemenyen' : 'Skjul sidemenyen'}>
		{@html mdi(app.sidebarSkjult ? 'menu-open' : 'page-layout-sidebar-left', 18)}
	</button>
	<Sidebar />
	{#if !app.sidebarSkjult || !app.tocSkjult}
		<!-- Responsiv fase B: på små skjermer er panelene uttrekk over
			 innholdet; skrimen dekker og lukker ved tap utenfor (stylesheet
			 viser den bare <= 840 px). -->
		<button class="drawer-skrim" tabindex="-1" aria-label="Lukk panelene"
			onclick={() => { app.sidebarSkjult = true; app.tocSkjult = true; }}></button>
	{/if}
	<main id="main" bind:this={mainEl}
			class:main-glide-neste={glideRetning === "neste"} class:main-glide-forrige={glideRetning === "forrige"}
			class:main-foelger={foelger} class:main-snap={snapFra !== null}
			style={`--fulg: ${swipeFulg}px; --snap-fra: ${snapFra ?? 0}px`}
			onwheel={mainWheel}
			ontouchstart={mainTouchStart} ontouchmove={mainTouchMove} ontouchend={mainTouchEnd} ontouchcancel={mainTouchEnd}>
		{#if modul && app.visning !== 'eksoversikt'}
			<!-- eksoversikt har eget hode (EksOversikt) med pillene inne -->
			<ModulTopp tittel={modul.tittel} faner={fanerMedGlide(modul.faner)} aktiv={modul.aktiv} />
		{/if}
		{#if app.visning === 'eksport' && app.current}
			{#if EksportKomp}<EksportKomp />{:else}<p class="muted">Laster eksportmodulen …</p>{/if}
		{:else if app.visning === 'eksoversikt' && app.current}
			<EksOversikt faner={fanerMedGlide(modul.faner)} aktiv={modul.aktiv} />
		{:else if app.visning === 'maldeler' && app.current && app.kind === 'template'}
			<MalAlternativer />
		{:else if app.visning === 'oversikt' && app.current}
			<Oversikt />
		{:else if app.visning === 'salmer' && app.current}
			<Salmer />
		{:else if app.visning === 'malverktoy' && app.devModus && Malverktoy}
			<Malverktoy />
		{:else if app.visning === 'diff' && app.devModus && Diff}
			<Diff />
		{:else if app.visning === 'handbok'}
			<Handbok />
		{:else if app.current}
			<Editor />
		{:else if app.visning === 'maler'}
			<Maler />
		{:else if app.visning === 'bibliotek'}
			<Bibliotek />
		{:else if app.visning === 'eksport'}
			{#if EksportKomp}<EksportKomp />{:else}<p class="muted">Laster eksportmodulen …</p>{/if}
		{:else if app.visning === 'kirkeaar'}
			<Kirkeaar />
		{:else if app.visning === 'forberedelse' && app.devModus && Forberedelse}
			<Forberedelse />
		{:else if app.visning === 'innstillinger'}
			<Innstillinger />
	{:else}
			<Welcome />
		{/if}
	</main>
	{#if app.current || app.portalToc}
		<button class="ikon-btn toc-toggle" class:aaapen={!app.tocSkjult} onclick={veksleToc}
			title={app.tocSkjult ? 'Vis dokumentpanelet' : 'Skjul dokumentpanelet'}>
			{@html mdi(app.tocSkjult ? 'menu-open' : 'page-layout-sidebar-right', 18)}
		</button>
	{/if}
	<aside id="toc-side"
		style={mobil.er ? (tocDragY ? `transform: translateY(${tocDragY}px); transition: none;` : (app.tocSkjult ? 'transform: translateY(105%);' : 'transform: translateY(0);')) : (tocDragY ? `transform: translateY(${tocDragY}px); transition: none;` : '')}>
		{#if mobil.er}
			<!-- punkt 2 (21.12): dra ned for å lukke dokumentpanelet på mobil -->
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div class="toc-drag" ontouchstart={tocNed} ontouchmove={tocFlytt} ontouchend={tocOpp} ontouchcancel={tocOpp} role="separator" aria-label="Dra ned for å lukke">
				<i></i>
			</div>
		{/if}
		{#if app.current?.sections && app.current.sections.length >= 1}
			<div class="toc-avsnitt">
			<div class="sidehead">Avsnitt</div>
			<ul class="list">
				{#each app.current.sections as sec, i (i)}
					{@const aapen = !!tocAapen[i]}
					<li class="toc-sec" class:aapen>
						<button class="toc-chev" title={aapen ? 'Skjul leddene' : 'Vis leddene i avsnittet'}
							onclick={(e) => {
								e.stopPropagation();
								// 22.12: trekkspill — åpne en hoveddel lukker de andre
								const ny = !tocAapen[i];
								if (ny) for (const k of Object.keys(tocAapen)) delete tocAapen[k];
								tocAapen[i] = ny;
							}}>
							{@html mdi(aapen ? 'chevron-down' : 'chevron-right', 14)}
						</button>
						<span class="nm" onclick={() => gotoSec(i)} role="button" tabindex="0"
							onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') gotoSec(i); }}>{sec.title}</span>
						{#if aapen}
							<ul class="toc-ledd">
								{#each (sec.items ?? []).filter((it) => it.enabled !== false) as it (it.id)}
									<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
																		<li onclick={() => gotoLedd(i, it)} title="Gå til leddet">
										<span class="nm">{leddNavn(it)}</span>
									</li>
								{/each}
								{#if !(sec.items ?? []).some((it) => it.enabled !== false)}
									<li class="toc-tom">(ingen ledd)</li>
								{/if}
							</ul>
						{/if}
					</li>
				{/each}
			</ul>
			</div>
			<hr class="side-skiller" />
		{/if}
		{#if app.current}
			<DokInsp />
		{/if}
	</aside>
</div>
{/if}

{#key (app.modal?.type ?? '') + ':' + (app.modal?.id ?? '')}
	<Modal />
{/key}

{#if !notatModus}
	<Kommandopalett />
	<KirkeaarCache />
{/if}

{#if !notatModus && mobil.er && !app.fullskjermRedigering}
	<!-- Mobil-plan M1: flytende handlingsknapp (FAB) — kommandopaletten er
		mobil-hovedkontrollen for sjeldne handlinger (profilvalg, dupliser,
		mal-henting osv.). Skjules mens fullscreen-redigeringen (M4) er åpen. -->
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<button class="fab-palett" title="Alle handlinger (kommandopaletten)"
		onclick={() => window.dispatchEvent(new CustomEvent('apen-palett'))}>
		{@html mdi('dots-horizontal', 22)}
	</button>
{/if}

{#if !notatModus && mobil.er && !app.fullskjermRedigering}
	<!-- Mobil-plan runde 4: bunndokkens knapper følger konteksten — Hjem står
		ALLTID først (punkt 2), Innst. bare på hjem (punkt 1), dokumentlisten
		bare på hjem (punkt 4). Kun ETT menyvalg åpent av gangen (punkt 12):
		åpning lukker de andre. Bunnark lukkes ved klikk utenfor (punkt 6). -->
	<nav class="mobil-bunn" aria-label="Hovedmeny">
		{#if app.current && modul.faner.length}
			<button class:aktiv={app.visning === 'hjem'}
				onclick={() => { haptikk('light'); app.mobilArk = null; app.tocSkjult = true; app.current = null; app.kind = null; app.visning = 'hjem'; }}>
				{@html mdi('home', 20)}<span>Hjem</span>
			</button>
			<button onclick={() => { haptikk('light'); app.mobilArk = 'visninger'; app.tocSkjult = true; }} title="Modulens undersider">
				{@html mdi('tune', 20)}<span>Visninger</span>
			</button>
			<button onclick={() => { haptikk('light'); lukkMenyer(); veksleToc(); }} title="Dokumentpanelet (avsnitt og ledd)">
				{@html mdi('table-of-contents', 20)}<span>Innhold</span>
			</button>
			{#if app.visning === 'eksport'}
				<!-- punkt 7 (21.12): eksportens leddoversikt som bunnark (forhåndsvisningen
					er hovedinnholdet); profilvalgene ligger i dokumentpanelet -->
				<button onclick={() => { haptikk('light'); lukkMenyer(); app.mobilArk = 'eksoversikt'; }}>
					{@html mdi('format-list-numbered', 20)}<span>Ledd</span>
				</button>
			{/if}
		{:else if app.visning === 'hjem'}
			<button class:aktiv={app.visning === 'hjem'}
				onclick={() => { haptikk('light'); lukkMenyer(); app.current = null; app.kind = null; app.visning = 'hjem'; }}>
				{@html mdi('home', 20)}<span>Hjem</span>
			</button>
			<button class:aktiv={app.visning === 'kirkeaar'}
				onclick={() => { haptikk('light'); lukkMenyer(); app.visning = 'kirkeaar'; }}>
				{@html mdi('church', 20)}<span>Kirkeåret</span>
			</button>
			<button class:aktiv={app.visning === 'bibliotek' || (!window.liturgi?.isElectron && app.visning === 'maler')}
				onclick={() => { haptikk('light'); lukkMenyer(); app.visning = window.liturgi?.isElectron ? 'bibliotek' : 'maler'; }}>
				{@html mdi('book-open-variant', 20)}<span>Bibliotek</span>
			</button>
			<button onclick={() => { haptikk('light'); lukkMenyer(); app.mobilArk = 'dokumenter'; }} title="Ny, åpne og siste gudstjenester">
				{@html mdi('church', 20)}<span>Dokumenter</span>
			</button>
			<button class:aktiv={app.visning === 'innstillinger'}
				onclick={() => { haptikk('light'); lukkMenyer(); app.visning = 'innstillinger'; }}>
				{@html mdi('cog-outline', 20)}<span>Innst.</span>
			</button>
			<!-- runde 6-oppfolging: temaveksleren bodde bare i side menyen
				(skjult på mobil og ikke i web-appen) — egen knapp her -->
			<button onclick={() => { haptikk('light'); toggleTheme(); }}
				title={app.theme === 'dark' ? 'Lyst utseende' : 'Mørkt utseende'}>
				{@html mdi('theme-light-dark', 20)}<span>{app.theme === 'dark' ? 'Lyst' : 'Mørkt'}</span>
			</button>
		{:else}
			<button class:aktiv={app.visning === 'hjem'}
				onclick={() => { haptikk('light'); lukkMenyer(); app.current = null; app.kind = null; app.visning = 'hjem'; }}>
				{@html mdi('home', 20)}<span>Hjem</span>
			</button>
			<button class:aktiv={app.visning === 'kirkeaar'}
				onclick={() => { haptikk('light'); lukkMenyer(); app.visning = 'kirkeaar'; }}>
				{@html mdi('church', 20)}<span>Kirkeåret</span>
			</button>
			<button class:aktiv={app.visning === 'bibliotek' || (!window.liturgi?.isElectron && app.visning === 'maler')}
				onclick={() => { haptikk('light'); lukkMenyer(); app.visning = window.liturgi?.isElectron ? 'bibliotek' : 'maler'; }}>
				{@html mdi('book-open-variant', 20)}<span>Bibliotek</span>
			</button>
		{/if}
	</nav>
{/if}

{#if mobil.er && app.mobilArk === 'dokumenter'}
	<!-- punkt 3+4 (21.12): dokumentlisten — Ny + åpne + sist brukte — som
		bunnark, kun tilgjengelig fra Hjem. refreshRecentServices sikrer at
		«sist brukt» er fersk (punkt 3). -->
	<MobilArk tittel="Gudstjenester" onclose={() => { app.mobilArk = null; }}>
		<div class="mobil-ark-velger">
			<button onclick={() => { haptikk('medium'); app.mobilArk = null; window.dispatchEvent(new CustomEvent('sidebar-ny-gudstjeneste')); }}>
				{@html mdi('plus', 16)}&nbsp;Ny gudstjeneste
			</button>
			{#each dokumenter as s (s.åpenId ?? s.path ?? s.name)}
				<button onclick={() => { haptikk('medium'); app.mobilArk = null; if (s.path) openServiceFile(s.path); else openService(s.obj.id); }} title={s.path || s.name}>
					{@html mdi('file-document-outline', 16)}&nbsp;{s.name}
				</button>
			{/each}
		</div>
	</MobilArk>
{/if}

{#if mobil.er && app.mobilArk === 'visninger'}
	<!-- punkt 12 (21.12): Visninger som bunnark (samme lukkeatferd som de
		andre menyene — klikk utenfor lukker) -->
	<MobilArk tittel="Visninger" onclose={() => { app.mobilArk = null; }}>
		<div class="mobil-ark-velger">
			{#each modul.faner as f (f.id)}
				<button class:aktiv={modul.aktiv === f.id}
					onclick={() => { haptikk('medium'); app.mobilArk = null; f.velg(); }}>
					{f.navn}
				</button>
			{/each}
		</div>
	</MobilArk>
{/if}

{#if mobil.er && app.mobilArk === 'eksoversikt'}
	<!-- skrim + lukking for eksportens leddoversikt-ark (punkt 6: klikk
		utenfor lukker) — portalert til body slik at den alltid dekker skjermen -->
	<button class="mobil-ark-bak" aria-label="Lukk" onclick={() => { app.mobilArk = null; }} use:portal={'body'}></button>
{/if}

{#if mobil.er && !app.tocSkjult}
	<!-- punkt 6 (21.12): klikk utenfor dokumentpanelet lukker det — skrimen
		gjelder når arket kan være åpent (ikke bare med gudstjenester åpen;
		feilrapport 21.12: tomt ark uten skrim lot seg ikke lukke) -->
	<button class="mobil-ark-bak" aria-label="Lukk" onclick={() => { app.tocSkjult = true; }} use:portal={'body'}></button>
{/if}

<svelte:window onbeforeunload={(e) => { if (app.dirty && !notatModus) e.preventDefault(); }} onkeydown={globalTaster} />
