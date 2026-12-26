<script>
	/** ⌘K-kommandopalett (kommandosenteret): søk i alle menylinje-alternativene
	 *  pluss underutvalg (nivå-stack), dynamiske lister (sist brukte, maler,
	 *  ledd-navigasjon, eksport-profiler og eksport-kjøring). */
	import { app, veksleSidebar, veksleToc, toggleTheme, hentBibelteksterPåNytt, hentBønnPåNytt, markDirty, createService, opprettFraService } from './store.svelte.js';
	import { toast } from 'svelte-sonner';
	import { kjorMenyId, erOriginalMal, openServiceFile, refreshRecentServices, fjernFraRecent } from './fileio.svelte.js';
	import { showModal, kopiServiceModal } from './modal.svelte.js';
	import { BUILTIN_TEMPLATES } from './data.js';
	import { sokMedPos, sistEtikett, sistKategori, gaTilNeste, gaTilbake } from './kommandosenter.js';
	import { fade, fly } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';

	let aapen = $state(false);
	/** Fase 5 (animasjoner-planen): stagger KUN i et kort vindu etter åpning
	 *  av paletten — aldri ved filtrering (oninput dreper den straks) eller
	 *  gaaInn. */
	let staggerNaa = $state(false);
	let staggerKlokke;
	const staggerFly = (i) => staggerNaa
		? { y: 6, delay: Math.min(i, 12) * 35, duration: 150, easing: cubicOut }
		: { duration: 0 };
	function skruStagger() {
		staggerNaa = true;
		clearTimeout(staggerKlokke);
		staggerKlokke = setTimeout(() => (staggerNaa = false), 600);
	}
	let q = $state('');
	let valgt = $state(0);
	let inputEl = $state(null);
	let stak = $state([]); // underutvalg-stack: [{navn, items}]

	const erE = () => typeof window !== 'undefined' && !!window.liturgi?.isElectron;

	// ------------- dynamiske underlister -------------
	async function sistBrukteItems() {
		if (erE()) {
			const l = await refreshRecentServices();
			return l.map((f) => ({
				id: 'sist-' + f.path,
				navn: sistEtikett(f),
				kategori: sistKategori(f) || 'Fil',
				enabled: () => true,
				kjor: () => openServiceFile(f.path),
			}));
		}
		return (app.åpneTjenester ?? []).filter((x) => x.path).map((x) => ({
			id: 'stt-' + x.path,
			navn: x.name || String(x.path).split('/').pop(),
			kategori: 'denne økten',
			enabled: () => true,
			kjor: () => openServiceFile(x.path),
		}));
	}

	async function fjernSistItems() {
		const l = await refreshRecentServices();
		return l.map((f) => ({
			id: 'rm-' + f.path,
			navn: sistEtikett(f),
			kategori: 'fjern fra lista',
			fare: true,
			enabled: () => true,
			kjor: async () => { await fjernFraRecent(f.path); toast.success('Fjernet fra sist brukte'); },
		}));
	}

	function malLabel(t) {
		return (app.malFavoritter?.includes(t.name) ? '★ ' : '') + (t.name ?? 'Mal');
	}

	function malItems() {
		const alle = app.templates?.length ? app.templates : (BUILTIN_TEMPLATES ?? []);
		const favoritter = (app.malFavoritter ?? []);
		const sorterte = [...alle].sort((a, b) => {
			const fa = favoritter.includes(a.name) ? 0 : 1;
			const fb = favoritter.includes(b.name) ? 0 : 1;
			return fa - fb || String(a.name ?? '').localeCompare(String(b.name ?? ''), 'nb');
		});
		return sorterte.map((t) => ({
			id: 'mal-' + (t.id ?? t.name),
			navn: malLabel(t),
			kategori: 'ny gudstjeneste fra mal',
			enabled: () => true,
			kjor: () => {
				lukk();
				showModal({ type: 'newService', title: 'Ny gudstjeneste', forhåndsvalgtType: 'gudstjeneste', preserve: { tplId: t.id }, ok: (name, date, tplId, include, kirkeaar, tekster, valgLedd, valgtGruppe) => createService(name, date, tplId, include, kirkeaar, tekster, valgLedd, valgtGruppe) });
			},
		}));
	}

	function eksInnstItems() {
		const t = app.eksMenyTilstand ?? {};
		const ut = [];
		if (t.skjerm) {
			ut.push(
				{ id: 'eks-leddtitler', navn: (t.leddtitler ? '✓ ' : '') + 'Leddtitler', kjor: () => window.__eksMeny?.('eks:leddtitler') },
				{ id: 'eks-blank', navn: (t.blank ? '✓ ' : '') + 'Blank side mellom ledd', kjor: () => window.__eksMeny?.('eks:blank') },
				{ id: 'eks-tittelslide', navn: (t.tittelslide ? '✓ ' : '') + 'Tittelslide', kjor: () => window.__eksMeny?.('eks:tittelslide') },
				{ id: 'eks-instr', navn: (t.instr ? '✓ ' : '') + 'Instruksjoner', kjor: () => window.__eksMeny?.('eks:instr') },
				{ id: 'eks-kortrefreng', navn: (t.kortRefreng ? '✓ ' : '') + 'Kort refreng', kjor: () => window.__eksMeny?.('eks:kortRefreng') },
				{ id: 'eks-salmeinfo', navn: (t.salmeinfo ? '✓ ' : '') + 'Salmeinfo', kjor: () => window.__eksMeny?.('eks:salmeinfo') },
				{ id: 'eks-lys', navn: (t.lys ? '✓ ' : '') + 'Lys bakgrunn', kjor: () => window.__eksMeny?.('eks:lys') },
				{ id: 'eks-justering-left', navn: (t.justering === 'left' ? '● ' : '') + 'Venstrejustert', kjor: () => window.__eksMeny?.('eks:justering:left') },
				{ id: 'eks-justering-center', navn: (t.justering !== 'left' && t.justering !== 'right' ? '● ' : '') + 'Sentrert', kjor: () => window.__eksMeny?.('eks:justering:center') },
				{ id: 'eks-justering-right', navn: (t.justering === 'right' ? '● ' : '') + 'Høyrejustert', kjor: () => window.__eksMeny?.('eks:justering:right') },
			);
		} else {
			ut.push(
				{ id: 'eks-tittel', navn: (t.tittel !== false ? '✓ ' : '') + 'Vis navn', kjor: () => window.__eksMeny?.('eks:tittel') },
				{ id: 'eks-avsnitt', navn: (t.avsnitt !== false ? '✓ ' : '') + 'Hovedtitler', kjor: () => window.__eksMeny?.('eks:avsnitt') },
				{ id: 'eks-korteTitler', navn: (t.korteTitler ? '✓ ' : '') + 'Korte titler', kjor: () => window.__eksMeny?.('eks:korteTitler') },
				{ id: 'eks-instr', navn: (t.instr ? '✓ ' : '') + 'Instruksjoner', kjor: () => window.__eksMeny?.('eks:instr') },
				{ id: 'eks-kortrefreng', navn: (t.kortRefreng ? '✓ ' : '') + 'Kort refreng', kjor: () => window.__eksMeny?.('eks:kortRefreng') },
				{ id: 'eks-salmeinfo', navn: (t.salmeinfo ? '✓ ' : '') + 'Salmeinfo', kjor: () => window.__eksMeny?.('eks:salmeinfo') },
				{ id: 'eks-format-A4', navn: (t.format === 'A4' ? '● ' : '') + 'Format A4', kjor: () => window.__eksMeny?.('eks:format:A4') },
				{ id: 'eks-format-A5', navn: (t.format !== 'A4' ? '● ' : '') + 'Format A5', kjor: () => window.__eksMeny?.('eks:format:A5') },
				{ id: 'eks-kol-1', navn: (t.kolonner !== 2 ? '● ' : '') + '1 kolonne', kjor: () => window.__eksMeny?.('eks:kolonner:1') },
				{ id: 'eks-kol-2', navn: (t.kolonner === 2 ? '● ' : '') + '2 kolonner', kjor: () => window.__eksMeny?.('eks:kolonner:2') },
				{ id: 'eks-marg-bred', navn: (t.marger === 'bred' ? '● ' : '') + 'Bred marg', kjor: () => window.__eksMeny?.('eks:marger:bred') },
				{ id: 'eks-marg-normal', navn: (t.marger !== 'bred' && t.marger !== 'smal' ? '● ' : '') + 'Normal marg', kjor: () => window.__eksMeny?.('eks:marger:normal') },
				{ id: 'eks-marg-smal', navn: (t.marger === 'smal' ? '● ' : '') + 'Smal marg', kjor: () => window.__eksMeny?.('eks:marger:smal') },
				{ id: 'eks-avstand-tett', navn: (t.avstand === 'tett' ? '● ' : '') + 'Tett avstand', kjor: () => window.__eksMeny?.('eks:avstand:tett') },
				{ id: 'eks-avstand-normal', navn: (t.avstand !== 'tett' && t.avstand !== 'luft' ? '● ' : '') + 'Normal avstand', kjor: () => window.__eksMeny?.('eks:avstand:normal') },
				{ id: 'eks-avstand-luft', navn: (t.avstand === 'luft' ? '● ' : '') + 'Luftig avstand', kjor: () => window.__eksMeny?.('eks:avstand:luft') },
			);
		}
		return ut.map((k) => ({ kategori: 'Eksport', enabled: () => app.visning === 'eksport', ...k }));
	}

	function eksProfilItems() {
		const info = window.__eksProfilInfo?.() ?? { aktiv: null, profiler: [] };
		return info.profiler.map((p) => ({
			id: 'prof-' + p,
			navn: (p === info.aktiv ? '● ' : '') + p,
			kategori: 'eksport-profil',
			enabled: () => app.visning === 'eksport',
			kjor: () => window.__eksByttProfil?.(p),
		}));
	}

	function eksKjorItems() {
		const info = window.__eksProfilInfo?.() ?? { profiler: [] };
		const ut = info.profiler.map((p) => ({
			id: 'kjor-' + p,
			navn: (p === 'Skjerm' ? 'PowerPoint (Skjerm)' : p),
			kategori: 'eksporter',
			enabled: () => app.visning === 'eksport' && !app.current?.eksProfilerAv?.[p],
			kjor: () => window.__eksKjor?.(p),
		}));
		ut.push({
			id: 'kjor-alle',
			navn: 'Alle profiler',
			kategori: 'eksporter',
			enabled: () => app.visning === 'eksport',
			kjor: () => window.__eksKjor?.('alle'),
		});
		return ut;
	}

	const VISNINGER = [
		{ id: 'v-editor', navn: 'Redigering', visning: 'hjem', dok: false },
		{ id: 'v-oversikt', navn: 'Oversikt', visning: 'oversikt', dok: true },
		{ id: 'v-salmer', navn: 'Salmeoversikt', visning: 'salmer', dok: true },
		{ id: 'v-eksport', navn: 'Eksport', visning: 'eksport', dok: true },
		{ id: 'v-eksoversikt', navn: 'Eksportoversikt', visning: 'eksoversikt', dok: true },
		{ id: 'v-maldeler', navn: 'Maldeler', visning: 'maldeler', dok: false },
		{ id: 'v-maler', navn: 'Maler', visning: 'maler', dok: false },
		{ id: 'v-bibliotek', navn: 'Bibliotek', visning: 'bibliotek', dok: false },
		{ id: 'v-kirkeaar', navn: 'Kirkeåret', visning: 'kirkeaar', dok: false },
		{ id: 'v-innstillinger', navn: 'Innstillinger', visning: 'innstillinger', dok: false },
		{ id: 'v-handbok', navn: 'Brukerhåndbok', visning: 'handbok', dok: false },
	];

	function visningerItems() {
		return VISNINGER.map((v) => ({
			id: v.id,
			navn: v.navn,
			kategori: 'gå til visning',
			enabled: () => (v.dok ? !!app.current && app.kind === 'service' : true),
			kjor: () => {
				if (v.id === 'v-editor') { app.visning = 'hjem'; return; }
				if (v.id === 'v-eksport') { kjorMenyId('eksport'); return; }
				if (v.id === 'v-handbok') { kjorMenyId('handbok'); return; }
				app.current = null; app.kind = null; app.visning = v.visning;
			},
		}));
	}

	const INN_FANER = [
		{ id: 'innf-generelt', navn: 'Generelt', fane: 'generelt' },
		{ id: 'innf-preken', navn: 'Prekenforberedelse', fane: 'prekenforberedelse' },
	];

	function innstillingFaneItems() {
		return INN_FANER.map((f) => ({
			id: f.id,
			navn: f.navn,
			kategori: 'innstillinger',
			enabled: () => true,
			kjor: () => { app.current = null; app.kind = null; app.visning = 'innstillinger'; app.innFane = f.fane; },
		}));
	}

	function leddLabel(it) {
		if (!it) return 'Ledd';
		if (it.type === 'salme') {
			const st = [it.salmeNr, it.salmeTittel].filter(Boolean).join(' ');
			return (it.heading ? it.heading + ': ' : '') + (st || 'Salme');
		}
		return it.heading || it.type;
	}

	function gaaTilLeddRoot() {
		// 22.12 (brukerrapport): søket i 'Gå til ledd' traff bare hoveddelene —
		// leddene ligger nå FLATT med hoveddelen i kategorien, så fuzzy-søket
		// treffer leddene direkte (sekvensen vises i kategorien)
		const sec = app.current?.sections ?? [];
		return sec.flatMap((s, si) =>
			(s.items ?? []).map((it, ii) => ({
				id: 'ledd-' + it.id,
				navn: leddLabel(it),
				kategori: (s.title ?? 'Hoveddel') + ' · gå til ledd' + (it.enabled === false ? ' (valgt bort)' : ''),
				enabled: () => true,
				kjor: () => window.__gaaTilLedd?.(si, ii),
			})));
	}

	// ------------- rotnivået (samme handlinger som mac-menylinjen) -------------
	function rotItems() {
		return [
			{ id: 'ny-gudstjeneste', navn: 'Ny gudstjeneste …', kategori: 'Fil', taster: '⌘N', enabled: () => true, kjor: () => kjorMenyId('ny-gudstjeneste') },
			{ id: 'ny-gravferd', navn: 'Ny gravferd …', kategori: 'Fil', taster: '⇧⌘G', enabled: () => true, kjor: () => kjorMenyId('ny-gravferd') },
			{ id: 'ny-fra-mal', navn: 'Nytt dokument fra mal …', kategori: 'Fil', taster: '', enabled: () => (app.templates?.length ?? BUILTIN_TEMPLATES?.length ?? 0) > 0, under: () => malItems() },
			{ id: 'apne-fil', navn: 'Åpne fil …', kategori: 'Fil', taster: '⌘O', enabled: () => true, kjor: () => kjorMenyId('apne-fil') },
			{ id: 'apne-sist', navn: 'Åpne sist brukte …', kategori: 'Fil', taster: '⇧⌘O', enabled: () => true, under: async () => sistBrukteItems() },
			{ id: 'fjern-sist', navn: 'Sist brukte: fjern fra lista …', kategori: 'Fil', taster: '', enabled: () => erE(), under: async () => fjernSistItems() },
			{ id: 'lagre', navn: 'Lagre', kategori: 'Fil', taster: '⌘S', enabled: () => !!app.current && !(app.kind === 'template' && erOriginalMal(app.current)), kjor: () => kjorMenyId('lagre') },
			{ id: 'lagre-som-kopi', navn: 'Lagre som kopi', kategori: 'Fil', taster: '⌘S', enabled: () => app.kind === 'template' && !!app.current && erOriginalMal(app.current), kjor: () => kjorMenyId('lagre-som-kopi') },
			{ id: 'lagre-som', navn: 'Lagre som …', kategori: 'Fil', taster: '⇧⌘S', enabled: () => !!app.current, kjor: () => kjorMenyId('lagre-som') },
			{ id: 'lagre-som-mal', navn: 'Lagre som mal', kategori: 'Fil', taster: '', enabled: () => !!app.current, kjor: () => kjorMenyId('lagre-som-mal') },
			{ id: 'apne-mappe', navn: 'Åpne mappe (vis filen i Finder)', kategori: 'Fil', taster: '⌘M', enabled: () => !!app.current?.filePath, kjor: () => kjorMenyId('apne-mappe') },
			{ id: 'lukk-dok', navn: 'Lukk dokument', kategori: 'Fil', taster: '⌘W', enabled: () => !!app.current, kjor: () => kjorMenyId('lukk-dok') },
			{ id: 'hjem', navn: 'Hjem', kategori: 'Gå til', taster: '⌘1', enabled: () => true, kjor: () => kjorMenyId('hjem') },
			{ id: 'maler', navn: 'Maler', kategori: 'Gå til', taster: '⌘2', enabled: () => true, kjor: () => kjorMenyId('maler') },
			{ id: 'bibliotek', navn: 'Bibliotek', kategori: 'Gå til', taster: '⌘3', enabled: () => true, kjor: () => kjorMenyId('bibliotek') },
			{ id: 'kirkeaar', navn: 'Kirkeåret', kategori: 'Gå til', taster: '⌘4', enabled: () => true, kjor: () => kjorMenyId('kirkeaar') },
			{ id: 'innstillinger', navn: 'Innstillinger', kategori: 'Gå til', taster: '⌘,', enabled: () => true, kjor: () => kjorMenyId('innstillinger') },
			{ id: 'gaa-visning', navn: 'Gå til visning …', kategori: 'Gå til', taster: '', enabled: () => true, under: () => visningerItems() },
			{ id: 'innf-fane', navn: 'Innstillinger: åpne fanen …', kategori: 'Gå til', taster: '', enabled: () => true, under: () => innstillingFaneItems() },
			{ id: 'forb-modul', navn: 'Prekenforberedelse', kategori: 'Gå til', taster: '', enabled: () => true, kjor: () => kjorMenyId('forb-modul') },
			{ id: 'salmeoversikt', navn: 'Salmeoversikt', kategori: 'Gudstjeneste', taster: '', enabled: () => !!app.current && app.kind === 'service', kjor: () => kjorMenyId('salmeoversikt') },
			{ id: 'eksport', navn: 'Eksport', kategori: 'Gudstjeneste', taster: '⌘E', enabled: () => !!app.current && app.kind === 'service', kjor: () => kjorMenyId('eksport') },
			{ id: 'gaa-ledd', navn: 'Gå til ledd …', kategori: 'Gudstjeneste', taster: '', enabled: () => !!app.current, under: () => gaaTilLeddRoot() },
			{ id: 'vis-leddinnhold', navn: 'Vis leddinnhold (eksport)', kategori: 'Gudstjeneste', taster: '', enabled: () => !!app.current && app.kind === 'service', kjor: () => kjorMenyId('vis-leddinnhold') },
			{ id: 'koblet-visning', navn: 'Koblet visning (eksport)', kategori: 'Gudstjeneste', taster: '', enabled: () => !!app.current && app.kind === 'service', kjor: () => kjorMenyId('koblet-visning') },
			{ id: 'flytt-gudstjeneste', navn: 'Flytt gudstjenesten (fil + vedleggsmappe)', kategori: 'Gudstjeneste', taster: '', enabled: () => !!app.current && app.kind === 'service' && !!app.current.filePath && !!window.liturgi?.filFlytt, kjor: async () => { try { const r = await window.liturgi.filFlytt(app.current.filePath); if (r?.ok && r.nySti) { app.current.filePath = r.nySti; toast.success('Gudstjenesten og vedleggene er flyttet'); } else if (r && !r.avbrutt && r.error) toast.error('Klarte ikke flytte: ' + r.error); } catch (e) { toast.error('Klarte ikke flytte: ' + (e?.message ?? e)); } } },
			{ id: 'opprett-kopi', navn: 'Opprett fra gudstjeneste (kopi)', kategori: 'Gudstjeneste', taster: '', enabled: () => !!app.current && app.kind === 'service', kjor: () => kopiServiceModal(app.current, async (dato, navn) => { try { await opprettFraService(app.current, { dato, navn }); toast.success('Kopien er opprettet'); } catch (e) { toast.error('Klarte ikke kopiere: ' + (e?.message ?? e)); } }) },
			{ id: 'hent-bibeltekster', navn: 'Hent bibeltekster på nytt', kategori: 'Gudstjeneste', taster: '', enabled: () => !!app.current && app.kind === 'service', kjor: async () => { try { const n = await hentBibelteksterPåNytt(app.current); markDirty(); toast.success(n ? 'Hentet ' + n + ' bibeltekster på nytt' : 'Fant ingen lesningsledd å fylle'); } catch (e) { toast.error('Klarte ikke hente bibeltekster: ' + (e?.message ?? e)); } } },
			{ id: 'hent-bønner', navn: 'Hent dagens bønn på nytt', kategori: 'Gudstjeneste', taster: '', enabled: () => !!app.current && app.kind === 'service', kjor: async () => { try { const n = await hentBønnPåNytt(app.current); markDirty(); toast.success(n ? 'Oppdaterte dagens bønn i ' + n + ' ledd' : 'Fant ingen ledd å fylle (koble i malens Bibeltekster-innstillinger eller kall leddet «Dagens bønn …»)'); } catch (e) { toast.error('Klarte ikke hente dagens bønn: ' + (e?.message ?? e)); } } },
			{ id: 'notat-aapne', navn: 'Notater: åpne i eget vindu', kategori: 'Gudstjeneste', taster: '⇧⌘N', enabled: () => !!window.liturgi && !!app.current && app.kind === 'service', kjor: async () => { try { await window.liturgi?.notatAapne?.({ navn: app.current?.name ?? '', tekst: app.current?.notater ?? '' }); } catch (e) { toast.error('Klarte ikke åpne notatvinduet: ' + (e?.message ?? e)); } } },
			{ id: 'eks-innst', navn: 'Eksport: innstillinger …', kategori: 'Eksport', taster: '', enabled: () => app.visning === 'eksport', under: () => eksInnstItems() },
			{ id: 'eks-profil', navn: 'Eksport: bytt profil …', kategori: 'Eksport', taster: '', enabled: () => app.visning === 'eksport', under: () => eksProfilItems() },
			{ id: 'eks-kjor', navn: 'Eksporter til …', kategori: 'Eksport', taster: '', enabled: () => app.visning === 'eksport', under: () => eksKjorItems() },
			{ id: 'veksle-sidebar', navn: 'Vis/skjul sidemenyen', kategori: 'Visning', taster: '⌘\\', enabled: () => true, kjor: () => veksleSidebar() },
			{ id: 'veksle-toc', navn: 'Vis/skjul dokumentpanelet', kategori: 'Visning', taster: '⌥⌘@', enabled: () => true, kjor: () => veksleToc() },
			{ id: 'tema', navn: app.theme === 'dark' ? 'Bytt til lyst utseende' : 'Bytt til mørkt utseende', kategori: 'Visning', taster: '', enabled: () => true, kjor: () => toggleTheme() },
			{ id: 'brukerhandbok', navn: 'Åpne brukerhåndbok', kategori: 'Hjelp', taster: '', enabled: () => true, kjor: () => { app.tilbakeVisning = app.visning; app.visning = 'handbok'; } },
		];
	}

	// det aktive nivået: stak-topp hvis et underutvalg er åpent, ellers rota
	let nivaa = $derived.by(() => {
		if (!stak.length) {
			const rot = rotItems();
			// 22.12: med søketekst flates ALLE leddene inn i rot-søket, så
			// fuzzy-treff på lednavn går direkte uten å navigere gjennom
			// 'Gå til ledd'-hoveddelene (hoveddelene er fortsatt i rota)
			if (q.trim() && app.current && app.kind === 'service') return rot.concat(gaaTilLeddFlat());
			return rot;
		}
		return stak[stak.length - 1].items ?? [];
	});
	/** alle ledd flatt (rot-søk) — samme kjor som undermenyen 'Gå til ledd' */
	function gaaTilLeddFlat() {
		return (app.current?.sections ?? []).flatMap((s, si) =>
			(s.items ?? []).map((it, ii) => ({
				id: 'ledd-flat-' + it.id,
				navn: leddLabel(it),
				kategori: 'gå til ledd · ' + (s.title ?? 'Hoveddel') + (it.enabled === false ? ' (valgt bort)' : ''),
				enabled: () => true,
				kjor: () => window.__gaaTilLedd?.(si, ii),
			})));
	}
	let filtrert = $derived.by(() => sokMedPos(nivaa, q)); // [{item, pos}] pos = tegnindekser i navnet (utheving)

	// hvis lista krymper under valgt-indeksen: valgtClamp gjøres ved nivåbytte
	// og i oninput (UNKLEBART $effect med les+skriv av valgt fryser reaktiviteten)

	/** Fokus på søkefeltet — med retry: ved tung modul (f.eks. Eksport) kan
	 *  mount/overgripping stjele fokus etter første forsøk (brukerrapport
	 *  12.2026: cmd+K åpnet uten at feltet ble markert). */
	function fokuserPalett() {
		let forsok = 0;
		const prv = () => {
			if (!aapen || forsok++ > 12) return;
			inputEl?.focus();
			if (document.activeElement !== inputEl) setTimeout(prv, 120);
		};
		setTimeout(prv, 30);
	}
	function aapne() {
		aapen = true;
		q = '';
		stak = [];
		valgt = 0;
		skruStagger();
		fokuserPalett();
	}
	function lukk() { aapen = false; stak = []; }

	/** Gå inn i et underutvalg (under() kan være synkron eller async). */
	async function gaaInn(item) {
		try {
			const items = await item.under();
			if (!items?.length) { toast.info('Ingen oppføringer'); return; }
			q = '';
			valgt = 0;
			stak = gaTilNeste(stak, item, items);
		} catch (e) {
			toast.error('Klarte ikke åpne lista: ' + (e?.message ?? e));
		}
	}

	/** apenMed: åpne paletten forhåndsfylt ({forhand}) eller direkte inn i et
	 *  underutvalg ({under: id}) — vim-modusens «:» og meny-snarveier bruker dette. */
	function apenMed(det = '') {
		if (aapen) return;
		if (det && typeof det === 'object') {
			if (det.under) {
				const item = rotItems().find((k) => k.id === det.under);
				aapen = true;
				q = '';
				stak = [];
				valgt = 0;
				fokuserPalett();
				if (item?.under) gaaInn(item);
				return;
			}
			det = det.forhand ?? '';
		}
		aapen = true;
		q = typeof det === 'string' ? det : '';
		stak = [];
		valgt = 0;
		skruStagger();
		fokuserPalett();
	}

	function tast(e) {
		if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
			e.preventDefault();
			aapen ? lukk() : aapne();
			return;
		}
		// ⇧⌘O: direkte inn i «Åpne sist brukte»
		if (!aapen && (e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'o' && !e.altKey) {
			e.preventDefault();
			apenMed({ under: 'apne-sist' });
			return;
		}
		if (!aapen) return;
		if (e.key === 'Escape') {
			e.preventDefault();
			if (stak.length) { stak = gaTilbake(stak); q = ''; valgt = 0; }
			else lukk();
			return;
		}
		if (e.key === 'ArrowDown') { e.preventDefault(); valgt = Math.min(filtrert.length - 1, valgt + 1); }
		else if (e.key === 'ArrowUp') { e.preventDefault(); valgt = Math.max(0, valgt - 1); }
		else if (e.key === 'Enter') {
			e.preventDefault();
			const k = filtrert[valgt]?.item;
			if (!k || !k.enabled()) return;
			if (k.under) { gaaInn(k); return; }
			lukk();
			k.kjor();
		}
	}
</script>

<svelte:window onkeydown={tast} onapen-palett={(e) => apenMed(e.detail ?? '')} />

{#if aapen}
	<div class="kp-bakgrunn" role="presentation" tabindex="-1" onclick={lukk}
		in:fade={{ duration: 120 }} out:fade={{ duration: 100 }}>
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
		<div class="kp-boks" role="dialog" tabindex="-1" onclick={(e) => e.stopPropagation()}
			in:fly={{ y: -8, duration: 150, easing: cubicOut }} out:fly={{ y: -8, duration: 100, easing: cubicOut }}>
			{#if stak.length}
				<div class="kp-brod">
					{#each stak as s, i (i)}
						{#if i > 0}<span class="kp-brod-skille">·</span>{/if}
						{#if i < stak.length - 1}
							<button class="kp-brod-lenke" onclick={() => { stak = stak.slice(0, i + 1); q = ''; valgt = 0; }}>{s.navn}</button>
						{:else}
							<span>{s.navn}</span>
						{/if}
					{/each}
				</div>
			{/if}
			<input
				bind:this={inputEl}
				bind:value={q}
				class="kp-sok"
				placeholder={stak.length ? 'Søk i «' + stak[stak.length - 1].navn.replace(/ …$/, '') + '» …' : 'Søk i menyene …'}
				oninput={() => { valgt = 0; staggerNaa = false; clearTimeout(staggerKlokke); }}
			/>
			<div class="kp-liste">
				{#if filtrert.length === 0}
					<div class="kp-tom">Ingen treff</div>
				{:else}
								<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions, a11y_no_interactive_element_to_noninteractive_role -->
					{#each filtrert as f, i (f.item.id)}
						{@const k = f.item}
						{@const ok = k.enabled()}
						<div
							role="button" tabindex="-1"
							class="kp-rad" class:sel={i === valgt} class:av={!ok} class:fare={k.fare} class:underm={!!k.under}
							in:fly={staggerFly(i)}
							onclick={() => { if (!ok) return; if (k.under) { gaaInn(k); return; } lukk(); k.kjor(); }}
							onmousemove={() => (valgt = i)}
						>
							<span class="kp-navn">{#each String(k.navn ?? '') as ch, ci (ci)}{#if f.pos?.includes(ci)}<span class="kp-treff">{ch}</span>{:else}{ch}{/if}{/each}</span>
							<span class="kp-kategori">{k.kategori}</span>
							{#if k.under}<span class="kp-taster">›</span>{:else if k.taster}<span class="kp-taster">{k.taster}</span>{/if}
						</div>
					{/each}
				{/if}
			</div>
			<div class="kp-bunn">{stak.length ? 'esc tilbake · ' : ''}↑↓ velg · ⏎ {stak.length ? 'velg' : 'kjør/åpne'} · esc lukk</div>
		</div>
	</div>
{/if}
