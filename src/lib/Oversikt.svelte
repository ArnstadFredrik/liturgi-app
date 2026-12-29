<script>
	/** «Oversikt» — undermodul i gudstjenestemodulen: samme tabelltype som
	 *  DelerTabell (m-deler-*): rad per hoveddel med chevron og ledd i
	 *  under-rader, drag-and-drop på begge nivåer. Ingen
	 *  alternativ-/variasjonskolonner — den detaljen ligger i «Deler …». */
	import { app, markDirty, persist, uid, synkLenkedeSeksjoner } from '$lib/store.svelte.js';
	import { instantiate } from '$lib/store.svelte.js';
	import { hentDelerModal, confirmBox } from '$lib/modal.svelte.js';
	import { mdi } from '$lib/mdi.js';
	import EditableText from '$lib/EditableText.svelte';
	import SlettKnap from '$lib/SlettKnap.svelte';
	import Chevron from '$lib/Chevron.svelte';
	import DraHandel from '$lib/DraHandel.svelte';

	let apenSet = $state(new Set()); // per-hoveddel chevron
	let alleApne = $state(false);
	function erApen(si) { return alleApne || apenSet.has(si); }
	function veksleSek(si) {
		const s = new Set(apenSet);
		if (alleApne) {
			alleApne = false;
			for (let i = 0; i < app.current.sections.length; i++) if (i !== si) s.add(i);
		} else if (s.has(si)) s.delete(si);
		else s.add(si);
		apenSet = s;
	}
	function veksleAlle() {
		alleApne = !alleApne;
		apenSet = new Set();
	}

	/* ---- Valgfrie ledd (fra malen) — legg til / fjern i denne gudstjenesten ---- */
	const tpl = $derived(app.templates.find((t) => t.id === app.current?.templateId));
	const valgLeddListe = $derived(
		(tpl?.sections ?? []).flatMap((sec) =>
			(sec.items ?? [])
				.filter((it) => it.optional)
				.map((it) => ({ id: it.id, sec: sec.title, navn: it.heading || 'Ledd uten tittel' }))
		)
	);
	let valgLeddApen = $state(false);
	function leddIDok(id) {
		for (const sec of app.current?.sections ?? []) {
			for (const it of sec.items ?? []) {
				if (it.tplId === id) return it;
			}
		}
		return null;
	}
	/** mal-leddet fra gudstjenestens mal (etter id). */
	function malLedd(id) {
		for (const sec of tpl?.sections ?? []) {
			const hit = (sec.items ?? []).find((it) => it.id === id);
			if (hit) return hit;
		}
		return null;
	}
	function settValgLedd(id, paa) {
		const naverende = leddIDok(id);
		if (paa) {
			if (naverende && naverende.enabled !== false) return;
			if (naverende) {
				// leddet ligger i dokumentet men er valgt bort — hent det
				// FERSKT fra malen på den plassen det allerede ligger
				const fersk = malLedd(id) ? instantiate(malLedd(id)) : null;
				if (!fersk) return;
				const sec = app.current.sections.find((s2) => (s2.items ?? []).includes(naverende));
				const ii = sec.items.indexOf(naverende);
				sec.items.splice(ii, 1, fersk);
			} else {
				for (let si = 0; si < (tpl?.sections ?? []).length; si++) {
					const tsec = tpl.sections[si];
					const idx = (tsec.items ?? []).findIndex((it) => it.id === id);
					if (idx === -1) continue;
					const sec = app.current.sections.find((s2) => s2.title === tsec.title) ?? app.current.sections[si];
					if (!sec) return;
					// sett inn etter siste mal-ledd som kommer foer dette i malen
					let at = 0;
					(sec.items ?? []).forEach((it, i) => {
						const ti = (tsec.items ?? []).findIndex((x) => x.id === it.tplId);
						if (ti !== -1 && ti < idx) at = i + 1;
					});
					sec.items.splice(at, 0, instantiate(tsec.items[idx]));
					break;
				}
			}
		} else {
			// «fjern» for et valgfritt mal-ledd = valgt bort (enabled=false),
			// aldri hard sletting — leddet hentes ferskt fra malen ved behov
			if (naverende) naverende.enabled = false;
		}
		markDirty();
		persist?.();
	}
	function dokumentLukk(e) {
		if (valgLeddApen && !e.target.closest?.('.ovr-valgledd')) valgLeddApen = false;
		if (gjevApen && !e.target.closest?.('.ovr-gjevalg')) gjevApen = false;
	}
	let valgLeddRot = $state(null);
	function valgLedeTeller() {
		// teller leddene som er MED (ikke de som er valgt bort)
		return valgLeddListe.filter((vl) => !!leddIDok(vl.id)?.enabled).length;
	}

	/* ---- Gudstjenestevalg (22.12): de samme alternativene og variasjonene
	   som i «Ny gudstjeneste», tilgjengelig i ettertid — legg til/fjern
	   dåp og nattverd, bytt variasjon (Bakke/Gyland, Gravferd/Bisettelse). ---- */
	import { malAlternativer, secAlternativer, filterTemplateItems, byttDelGruppe } from '$lib/deler-logikk.js';
	import { samleFeltNavn } from '$lib/lit.js';
	const gjevAlternativer = $derived(tpl ? malAlternativer(tpl) : []);
	let gjevApen = $state(false);
	const storBokstav = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);

	/** mal-seksjonene som styres av alternativet t (merke eller tittelregel) */
	function malSeksjonerForAlt(t) {
		return (tpl?.sections ?? []).filter((sec) => {
			if (secAlternativer(sec).includes(t)) return true;
			if (t === 'dåp' && sec.title === 'Dåp') return true;
			if (t === 'nattverd' && /nattverd/i.test(sec.title ?? '')) return true;
			return false;
		});
	}
	/** er noen av alternativets seksjoner med i dokumentet? */
	function altMed(t) {
		return malSeksjonerForAlt(t).some((tsec) =>
			(app.current?.sections ?? []).some((sec) => sec.title === tsec.title && sec.enabled !== false));
	}
	/** sett inn en mal-seksjon på riktig plassering (etter siste mal-seksjon før) */
	function settInnSeksjon(tsec, gruppe = null) {
		const items = filterTemplateItems(tsec.items, null, gruppe).map(instantiate);
		const ny = { title: tsec.title, delGruppe: tsec.delGruppe, alternativer: secAlternativer(tsec), items };
		const ti = (tpl?.sections ?? []).indexOf(tsec);
		let at = app.current.sections.length;
		for (let i = (ti === -1 ? (tpl?.sections ?? []).length : ti) - 1; i >= 0; i--) {
			const j = app.current.sections.findIndex((sec) => sec.title === tpl.sections[i].title);
			if (j !== -1) { at = j + 1; break; }
		}
		app.current.sections.splice(Math.min(at, app.current.sections.length), 0, ny);
	}
	function settAlt(t, paa) {
		const tsecs = malSeksjonerForAlt(t);
		if (!paa) {
			confirmBox('Fjerne «' + storBokstav(t) + '»?',
				'Innholdet i hoveddelen fjernes fra gudstjenesten. Den kan legges til igjen her.',
				'Fjern', 'Avbryt',
				() => {
					app.current.sections = app.current.sections.filter((sec) => !tsecs.some((tsec) => tsec.title === sec.title));
					markDirty(); persist?.();
				});
			return;
		}
		for (const tsec of tsecs) {
			if (app.current.sections.some((sec) => sec.title === tsec.title)) continue;
			settInnSeksjon(tsec, null);
		}
		markDirty(); persist?.();
	}
	/** variasjonene: [{ tsec, grupper, valgt }] for seksjoner med del-gruppe-merker.
	 *  26.12 (brukerrapport): seksjoner som deler tittel ('Jordpåkastelse' finnes
	 *  som gravferd- OG bisettelse-variant) slås sammen til ÉN rad med ALLE
	 *  gruppe-variantene — før fikk hver rad bare sin egen gruppe, så 'Bisettelse'
	 *  var umulig å velge etter opprettelsen. */
	function gjevVarianter() {
		if (!tpl) return [];
		const ut = [];
		const grupperPrTittel = new Map(); // tittel -> { tsec, merker: Set }
		for (const tsec of tpl.sections ?? []) {
			const m = tsec.delGruppe ?? ((tsec.items ?? []).map((it) => it.delGruppe).filter(Boolean)[0] ?? null);
			if (!m) continue;
			if (!grupperPrTittel.has(tsec.title)) grupperPrTittel.set(tsec.title, { tsec, merker: new Set() });
			grupperPrTittel.get(tsec.title).merker.add(m);
		}
		for (const { tsec, merker } of grupperPrTittel.values()) {
			const grupper = (tpl.delGrupper ?? []).filter((g) => merker.has(g));
			if (!grupper.length) continue;
			// aktiv variant: delGruppen til den synlige (enabled !== false)
			// dokument-seksjonen med denne tittelen
			const aktiv = (app.current.sections ?? []).find((sc) => sc.title === tsec.title && sc.enabled !== false);
			let valgt = null;
			if (aktiv) {
				for (const it of aktiv.items ?? []) {
					const ml = (tsec.items ?? []).find((x) => x.id === it.tplId);
					if (ml?.delGruppe && grupper.includes(ml.delGruppe)) { valgt = ml.delGruppe; break; }
				}
				if (!valgt) valgt = aktiv.delGruppe ?? tsec.delGruppe ?? null;
			} else {
				valgt = tsec.delGruppe ?? grupper[0];
			}
			ut.push({ tsec, grupper, valgt });
		}
		return ut;
	}
	/** mal-seksjonene med GITT tittel (kan være flere: 'Jordpåkastelse' finnes
	 *  både som gravferd- og bisettelse-variant i gravferds-malen). */
	function malSeksjonerMedTittel(tittel) {
		return (tpl?.sections ?? []).filter((s) => s.title === tittel);
	}
	/** dokument-seksjonen som stammer fra mal-seksjonen (tplId-matching —
	 *  titler kan være dupliserte mellom varianter). */
	function seksjonForMalTsec(tsec) {
		const ids = new Set((tsec.items ?? []).map((x) => x.id));
		return app.current.sections.find((sec) => (sec.items ?? []).some((it) => it.tplId && ids.has(it.tplId)));
	}
	function settGruppe(tsecTittel, gruppe) {
		const tsecs = malSeksjonerMedTittel(tsecTittel);
		if (!tsecs.length) return;
		const tsec = tsecs.find((s) => s.delGruppe === gruppe) ?? tsecs[0];
		// andre variant-seksjoner med samme tittel: deaktiveres (blir liggende i
		// filen som deaktivert variant — ikke slettet)
		for (const annen of tsecs) {
			if (annen === tsec) continue;
			const doks = app.current.sections.find((s) => s.title === tsecTittel && s.delGruppe === annen.delGruppe);
			if (doks) doks.enabled = false;
		}
		const sec = seksjonForMalTsec(tsec) ?? app.current.sections.find((s) => s.title === tsecTittel && s.delGruppe === gruppe);
		if (sec) {
			// 22.12 (brukerrapport): KIRURGISK bytte — bare de gruppe-merkede
			// leddene byttes; bibeltekster, egne inngresser og redigeringer i
			// nøytrale ledd beholdes (før ble hele hoveddelen erstattet)
			sec.items = byttDelGruppe(sec.items, tsec.items, gruppe, instantiate);
			sec.delGruppe = tsec.delGruppe ?? sec.delGruppe;
			sec.enabled = true;
		} else {
			settInnSeksjon(tsec, gruppe);
		}
		markDirty(); persist?.();
	}

	// ---------- dynamiske felt (26.12): {{felt:navn}} i leddtekster ----------
	const dynFeltNavn = $derived(samleFeltNavn(app.current?.sections));
	let dynApen = $state(false);
	const dynFeltListe = $derived(dynFeltNavn.map((k) => ({ k, verdi: app.current?.dynamiske?.[k] ?? '' })));
	function setDynFelt(k, v) {
		if (!app.current) return;
		app.current.dynamiske = { ...(app.current.dynamiske ?? {}), [k]: v };
		markDirty(); persist?.();
	}
	// lenkede hoveddeler fornyes fra malene hver gang Oversikten besøkes
	$effect(() => {
		if (app.visning === 'oversikt' && app.kind === 'service') {
			synkLenkedeSeksjoner(app.current);
			// NB: aldri les+skriv samme felt her (notater normaliseres ved
			// dok-åpning i dokumentValg/createService) — en $effect som skriver
			// en variabel den selv leser kan gå i selvutløsende løkke.
		}
	});
	let visningForklart = $state(true);

	// drag-tilstand: seksjonsdrag vs. ledddrag
	let dragSeksjon = $state(null);
	let overSeksjon = $state(null);
	let overSeksjonFor = $state(false);
	let dragLed = $state(null); // { sec, idx }
	let overLed = $state(null); // { sec, idx }
	let overLedFor = $state(false);

	function nullstillDrag() {
		dragSeksjon = null; overSeksjon = null; overSeksjonFor = false;
		dragLed = null; overLed = null; overLedFor = false;
	}

	/** Lemma-etikett (badge): typen til leddet på norsk. */
const TYPE_ETIKETT = { salme: 'Salme', tekst: 'Tekst', bibel: 'Bibel', instr: 'Instruksjon', notat: 'Notat' };
const typeEtikett = (it) => TYPE_ETIKETT[it?.type] ?? 'Tekst';

function leddTekst(it) {
		// leddtittelen (heading) først — f.eks. «* 2 Inngangssalme» → «2 Inngangssalme»
		const h = (it?.heading ?? '').replace(/^[*=#\s]+/, '').trim();
		if (h) return h;
		if (it?.type === 'salme') {
			const salme = [it?.nr, it?.salmeTittel].filter(Boolean).join(' · ');
			if (salme) return salme;
		}
		const t = (it?.text ?? '').split('\n').map((s) => s.trim()).filter(Boolean)[0];
		if (t) return t;
		const alt = (it?.alts ?? []).map((a) => (a?.text ?? '').split('\n').map((s) => s.trim()).filter(Boolean)[0]).filter(Boolean)[0];
		return alt ?? '[tomt ledd]';
	}

	/* ---- seksjonsdrag (som i Deler-modalen) ---- */
	function startDragSeksjon(e, si) {
		dragSeksjon = si;
		const rad = e.currentTarget.closest('.ovr-seksjon');
		if (rad && e.dataTransfer.setDragImage) {
			const r = rad.getBoundingClientRect();
			e.dataTransfer.setDragImage(rad, Math.max(20, e.clientX - r.left), 18);
		}
		e.dataTransfer.effectAllowed = 'move';
	}
	function dragOverSeksjon(e, si) {
		if (dragSeksjon === null) return; // ledddrag: håndteres av droppPaaSeksjon
		if (si === dragSeksjon) return;
		e.preventDefault();
		e.dataTransfer.dropEffect = 'move';
		const r = e.currentTarget.getBoundingClientRect();
		overSeksjonFor = e.clientY < r.top + r.height / 2;
		overSeksjon = si;
	}
	function droppSeksjon(e, si) {
		e.preventDefault();
		if (dragSeksjon !== null && si !== dragSeksjon) {
			const secs = app.current.sections;
			let target = overSeksjonFor ? si : si + 1;
			if (dragSeksjon < target) target--;
			const flyttet = secs.splice(dragSeksjon, 1)[0];
			secs.splice(target, 0, flyttet);
			markDirty();
		}
		nullstillDrag();
	}

	/* ---- ledddrag: flytt/omorganiser ledd (også på tvers av hoveddeler) ---- */
	function startDragLed(e, si, ii) {
		dragLed = { sec: si, idx: ii };
		const rad = e.currentTarget.closest('.ovr-led');
		if (rad && e.dataTransfer.setDragImage) {
			const r = rad.getBoundingClientRect();
			e.dataTransfer.setDragImage(rad, Math.max(20, e.clientX - r.left), r.height / 2);
		}
		e.dataTransfer.effectAllowed = 'move';
	}
	function sammeLed(a, b) {
		return a && b && a.sec === b.sec && a.idx === b.idx;
	}
	function dragOverLed(e, si, ii) {
		if (!dragLed) return;
		e.preventDefault();
		e.dataTransfer.dropEffect = 'move';
		if (sammeLed(dragLed, { sec: si, idx: ii })) return;
		const r = e.currentTarget.getBoundingClientRect();
		overLedFor = e.clientY < r.top + r.height / 2;
		overLed = { sec: si, idx: ii };
	}
	function droppLed(e, si, ii) {
		e.preventDefault();
		if (dragLed && !sammeLed(dragLed, { sec: si, idx: ii })) {
			const secs = app.current.sections;
			const src = secs[dragLed.sec].items;
			const flyttet = src.splice(dragLed.idx, 1)[0];
			let target = overLedFor ? ii : ii + 1;
			if (dragLed.sec === si && dragLed.idx < target) target--;
			secs[si].items.splice(target, 0, flyttet);
			markDirty();
		}
		nullstillDrag();
	}
	/** ledd sluppet PÅ en seksjonsrad: legges sist i den hoveddelen */
	function dragOverSeksjonLed(e, si) {
		if (!dragLed) return;
		e.preventDefault();
		e.dataTransfer.dropEffect = 'move';
		overSeksjon = si;
	}
	function droppLedPaaSeksjon(e, si) {
		e.preventDefault();
		if (dragLed) {
			const secs = app.current.sections;
			const src = secs[dragLed.sec].items;
			const flyttet = src.splice(dragLed.idx, 1)[0];
			secs[si].items.push(flyttet);
			markDirty();
		}
		nullstillDrag();
	}

	/** Slett en hoveddel fra oversikten (bekreftelse når den har ledd). */
	function slettSeksjon(si) {
		const sec = app.current.sections[si];
		if (!sec) return;
		const ant = sec.items?.length ?? 0;
		const utfor = () => {
			app.current.sections.splice(si, 1);
			markDirty();
		};
		if (ant) {
			confirmBox('Slette hoveddelen?', `«${sec.title}» har ${ant} ledd og slettes med alt innholdet. Vil du slette den?`, utfor);
		} else utfor();
	}

	/** Innsettingspunkt: index i sections ut fra 'til' ('sist' eller tittel). */
	function innsettingsIdx(til) {
		const secs = app.current.sections;
		if (!til) return secs.length;
		const i = secs.findIndex((s) => s.title === til);
		return i === -1 ? secs.length : i + 1;
	}

	/** Lag et ledd-objekt fra en bibliotekgruppe (samme mapping som
	 *  «Hent ledd fra biblioteket» i Item.svelte). */
	function leddFraBib(gruppe) {
		const alts = gruppe.rader.map((r) => ({ label: r.alt_label || r.label || 'Variant', text: r.tekst ?? r.text ?? '' }));
		const nytt = {
			id: uid(), type: 'tekst', heading: gruppe.ledd,
			text: alts.length === 1 ? alts[0].text : '',
			instr: '', enabled: true, optional: false, salmeNr: '', salmeTittel: '',
			alts: alts.length > 1 ? alts : [],
			selAlt: alts.length > 1 ? 0 : null
		};
		const intro = gruppe.rader[0]?.intro_tekst;
		const avsl = gruppe.rader[0]?.avsl_tekst;
		if (intro) { nytt.introAlts = [{ label: 'Innledning', text: intro }]; nytt.selIntro = 0; }
		if (avsl) { nytt.avslutningAlts = [{ label: 'Avslutning', text: avsl }]; nytt.selAvsl = 0; }
		return nytt;
	}

	/** Hent-modalens ok-behandler: legger inn hoveddel/ledd i dokumentet. */
	function hentOk(p) {
		const o = app.current;
		if (!o) return;
		if (p.type === 'ledd') {
			let item = null;
			if (p.kilde === 'bibliotek') item = leddFraBib(p.gruppe);
			else {
				const mal = app.templates.find((t) => t.id === p.malId);
				const kilde = mal?.sections?.find((s) => s.title === p.tittel);
				const it = kilde?.items?.[p.leddIdx];
				item = it ? JSON.parse(JSON.stringify(it)) : null;
			}
			if (!item) return;
			const sec = o.sections.find((s) => s.title === p.til) ?? o.sections[0];
			if (!sec) { app.visning = 'editor'; markDirty(); return; }
			sec.items.push(item);
		} else {
			const mal = app.templates.find((t) => t.id === p.malId);
			const kilde = mal?.sections?.find((s) => s.title === p.tittel);
			if (!kilde) return;
			const ny = {
				title: kilde.title,
				delGruppe: kilde.delGruppe,
				alternativer: kilde.alternativer ? [...kilde.alternativer] : undefined,
				items: JSON.parse(JSON.stringify(kilde.items ?? []))
			};
			if (p.type === 'lenk') ny.__lenket = { malId: p.malId, tittel: p.tittel };
			const at = innsettingsIdx(p.til);
			o.sections.splice(at, 0, ny);
		}
		markDirty();
		persist?.();
	}

	function åpneHentModal() {
		hentDelerModal(hentOk);
	}

	/** klikk på en rad → til redigering; hoveddelen ruller til toppen
	 *  (under navnen), enkeltledd (ii satt) rulles til øvre halvdel */
	function tilRedigering(si, ii = null) {
		app.visning = 'editor';
		if (ii != null) {
			const it = app.current?.sections?.[si]?.items?.[ii];
			if (it) { window.__navMaal = it.id; setTimeout(() => { delete window.__navMaal; }, 900); }
		}
		setTimeout(() => {
			if (ii != null) {
				const it = app.current?.sections?.[si]?.items?.[ii];
				const el = it ? document.getElementById('ledd-' + it.id) : null;
				if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
			}
			document.getElementById('sec-' + si)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
		}, 120);
	}

</script>

<svelte:document onclick={dokumentLukk} />

<div id="oversikt-side">
	<div class="ovr-verktoy">
		<button class="ovr-vis-led" onclick={veksleAlle} title="Vis eller skjul leddene i alle hoveddelene">
			{@html mdi(alleApne ? 'chevron-up' : 'chevron-down', 14)}
			<span>{alleApne ? 'Skjul alle' : 'Åpne alle'}</span>
		</button>
		<span class="muted ovr-hint">Dra hoveddelene og leddene for å endre rekkefølgen. Klikk på en rad for å redigere.</span>
		{#if tpl && (gjevAlternativer.length || gjevVarianter().length)}
		<div class="ovr-valgledd ovr-gjevalg">
			<button class="ovr-vis-led" class:aktiv={gjevApen} onclick={() => (gjevApen = !gjevApen)} title="Alternativer og variasjoner fra malen — som i Ny gudstjeneste, men i ettertid">
				{@html mdi('tune', 14)}
				<span>Gudstjenestevalg</span>
				{@html mdi('chevron-down', 12)}
			</button>
			{#if gjevApen}
				<div class="ovr-valgledd-meny" role="menu">
					{#each gjevAlternativer as t (t)}
						<label class="ovr-valgledd-rad">
							<input type="checkbox" checked={altMed(t)} onchange={(e) => settAlt(t, e.currentTarget.checked)} />
							<span>{storBokstav(t)}</span>
						</label>
					{/each}
					{#each gjevVarianter() as v (v.tsec.title + '#' + (v.tsec.delGruppe ?? v.grupper[0] ?? ''))}
						<div class="ovr-valgledd-rad ovr-valg-gruppe">
							<span class="ovr-valg-navn">{v.tsec.title}</span>
							<span class="ovr-varianter">
								{#each v.grupper as gr (gr)}
									<button type="button" class="ovr-variant" class:aktiv={v.valgt === gr}
										title="Bruk «{storBokstav(gr)}»-varianten av {v.tsec.title}"
										onclick={() => settGruppe(v.tsec.title, gr)}>{storBokstav(gr)}</button>
								{/each}
							</span>
						</div>
					{/each}
				</div>
			{/if}
		</div>
		{/if}
		{#if dynFeltNavn.length}
		<div class="ovr-valgledd">
			<button class="ovr-vis-led" class:aktiv={dynApen} onclick={() => (dynApen = !dynApen)} title="Dynamiske felt i leddene (f.eks. navn på avdøde) — endres her, følger med i eksportene">
				{@html mdi('pencil', 14)}
				<span>Dynamiske felt</span>
				{@html mdi('chevron-down', 12)}
			</button>
			{#if dynApen}
				<div class="ovr-valgledd-meny" role="group">
					{#each dynFeltListe as f (f.k)}
						<label class="ovr-valgledd-rad">
							<span>{f.k}</span>
							<input value={f.verdi} oninput={(e) => setDynFelt(f.k, e.currentTarget.value)} placeholder="Verdi for «{f.k}»" />
						</label>
					{/each}
				</div>
			{/if}
		</div>
		{/if}
		{#if valgLeddListe.length}
		<div class="ovr-valgledd" bind:this={valgLeddRot}>
			<button class="ovr-vis-led" class:aktiv={valgLeddApen} onclick={() => (valgLeddApen = !valgLeddApen)} title="Valgfrie ledd fra malen — legg til eller fjern fra gudstjenesten">
				{@html mdi('format-list-checks', 14)}
				<span>Valgfrie ledd{valgLedeTeller() ? ' (' + valgLedeTeller() + ')' : ''}</span>
				{@html mdi('chevron-down', 12)}
			</button>
			{#if valgLeddApen}
				<div class="ovr-valgledd-meny" role="menu">
					{#each valgLeddListe as vl (vl.id)}
						<label class="ovr-valgledd-rad">
							<input type="checkbox" checked={!!leddIDok(vl.id)?.enabled} onchange={(e) => settValgLedd(vl.id, e.currentTarget.checked)} />
							<span>{vl.sec} · {vl.navn}</span>
						</label>
					{/each}
				</div>
			{/if}
		</div>
		{/if}
		<button class="ovr-vis-led" onclick={åpneHentModal} title="Hent hoveddeler og ledd fra biblioteket eller en mal">{@html mdi('download', 14)}<span>Hent …</span></button>
	</div>

	{#if app.current?.sections?.length}
		<div class="m-deler-tabell ovr-deler-tabell">
			<div class="m-deler-rad m-deler-head"><span></span><span>Hoveddel</span><span>Ledd</span><span>Type</span><span></span><span></span></div>
			{#each app.current.sections as sec, si (si)}
				<div class="m-deler-rad ovr-sec-rad" role="presentation" class:borte={sec.enabled === false} class:deler-dragging={dragSeksjon === si}
					class:drag-target={overSeksjon === si && overSeksjonFor && dragSeksjon !== null}
					class:drag-target-etter={overSeksjon === si && !overSeksjonFor && dragSeksjon !== null}
					ondragover={(e) => { if (dragLed) dragOverSeksjonLed(e, si); else dragOverSeksjon(e, si); }}
					ondrop={(e) => { if (dragLed) droppLedPaaSeksjon(e, si); else droppSeksjon(e, si); }}>
					<DraHandel onstart={(e) => startDragSeksjon(e, si)} onend={nullstillDrag} aktiv={dragSeksjon !== null}
						klasse="m-deler-drag ovr-drag" title="Dra for å endre rekkefølge på hoveddelen" />
					<span class="m-deler-navn">
					<Chevron apen={erApen(si)} onclick={() => veksleSek(si)} title={erApen(si) ? 'Skjul leddene' : 'Vis leddene'} />
						<span class="m-deler-navn-tekst ovr-navn" onclick={() => tilRedigering(si)} role="button" tabindex="0"
							onkeydown={(e) => { if (e.key === 'Enter') tilRedigering(si); }}>{sec.title}</span>
						{#if sec.__lenket}<span class="ovr-lenket" title="Koblet til malen — innholdet fornyes ved åpning">{@html mdi('link-variant', 11)} lenket</span>{/if}
						{#if sec.enabled === false}<span class="ovr-lenket" title="Deaktivert variant — ligger i filen og kan hentes frem fra Gudstjenestevalg">deaktivert</span>{/if}
					</span>
					<span class="ovr-antall">{sec.items?.length ?? 0} ledd</span>
					<span></span>
					<span></span>
					<span class="m-deler-bryter-celle">
						<SlettKnap klasse="ovr-slett" onclick={() => slettSeksjon(si)} />
					</span>
				</div>
				{#if erApen(si)}
					{#each sec.items ?? [] as it, ii (ii)}
						<div class="m-deler-rad m-deler-ledd ovr-led" role="presentation" class:borte={it.enabled === false}
							class:deler-dragging={dragLed && dragLed.sec === si && dragLed.idx === ii}
							class:drag-target={overLed && overLed.sec === si && overLed.idx === ii && overLedFor}
							class:drag-target-etter={overLed && overLed.sec === si && overLed.idx === ii && !overLedFor}
							ondragover={(e) => dragOverLed(e, si, ii)}
							ondrop={(e) => droppLed(e, si, ii)}>
							<DraHandel onstart={(e) => startDragLed(e, si, ii)} onend={nullstillDrag} aktiv={!!dragLed}
								klasse="m-deler-drag ovr-drag ovr-ledd-drag" storrelse={13} title="Dra for å flytte leddet" />
							<span class="m-deler-navn m-deler-ledd-navn">
								<span class="m-deler-navn-tekst ovr-led-tekst" onclick={() => tilRedigering(si, ii)} role="button" tabindex="0"
									onkeydown={(e) => { if (e.key === 'Enter') tilRedigering(si, ii); }}>{leddTekst(it)}</span>
							</span>
							<span></span>
							<span class="ovr-type-badge">{typeEtikett(it)}</span>
							<span class="m-deler-bryter-celle">
								{#if it.enabled === false}<span class="ovr-led-ikke" title="Ledd er ikke tatt med">ikke med</span>{:else if it.sideskift}<span class="ovr-led-ikke ss" title="Ny side i eksporten før dette leddet">sideskift</span>{/if}
							</span>
							<span></span>
						</div>
					{/each}
				{/if}
			{/each}
		</div>
	{:else}
		<p class="muted">Gudstjenesten har ingen hoveddeler ennå.</p>
	{/if}

	{#if app.kind === 'service' && app.current}
		<div class="ovr-notater">
			<span class="ovr-notater-tittel">
				<!-- runde 6 punkt 9: skrivebok med penn (notebook+penn overlagret) -->
				<span class="ovr-notat-ikon">
					<span class="ovr-notat-bok">{@html mdi('notebook', 14)}</span>
					<span class="ovr-notat-penn">{@html mdi('pencil', 9)}</span>
				</span>
				Notater
			</span>
			<EditableText bind:value={app.current.notater}
				plassholder="Klikk for å skrive notater om gudstjenesten — info, linker, huskeliste …" />
		</div>
	{/if}
</div>
