<script>
	import { onMount } from 'svelte';
	import { regenererBibliotek } from '$lib/fileio.svelte.js';
	import { valgModal, confirmBox } from '$lib/modal.svelte.js';
	import { app } from '$lib/store.svelte.js';
	import { mdi } from '$lib/mdi.js';
	import { APP_VERSJON, sjekkOppdatering } from '$lib/oppdatering.js';
	import { lesForbFiler, normaliserForbFiler } from '$lib/forb-filer.js';
	import { FORB_STANDARD_MALER, FORB_KONTEKST_SAMPLE, byggForbKontekst, renderForbMal, migrerForbMal, forbEkstern } from '$lib/forb-maler.js';
	import { kirkeaarDager, lesTeksterCache, hentTekster, forbRekkeForDag } from '$lib/kirkeaar.js';
	import { uthev } from '$lib/highlight.js';
	import { malsprakHtml } from '$lib/handbok.js';
	import { mdHtml } from '$lib/md.js';
	import { toast } from 'svelte-sonner';

	const isElectron = typeof window !== 'undefined' && !!window.liturgi?.isElectron;
	import { mobil } from '$lib/mobil.svelte.js';

	let datamappe = $state('');

	/** Vis baner relative til hjemmekatalogen (~) — db-en lagrer absolutt bane. */
	const kortSti = (sti) => (sti || '').replace(/^\/Users\/[^/]+(?=\/|$)/, '~');
	let jobber = $state(false);
	// aktiv undermodul: app.innFane ('generelt' | 'prekenforberedelse') — styres fra modul-topp
	let forbModul = $state(false); // Kirkeårets generering + prekenforberedelse-knappen
	let forbRediger = $state(false); // modulen i sidemenyen (redigeringsmodulen)
	let versjon = $state(''); // $state: onMount-oppdateringen må trigge re-render (runes-modus)
	let bygg = $state('');
	// runde 6-oppfølging: oppdateringssjekk mot GitHub-releasene
	let oppSjekk = $state(null); // { ok, feil, sisteVersjon, nyVersjon, url }
	let oppSjekker = $state(false);

	onMount(async () => {
		if (!isElectron) return;
		try {
const fm = await window.liturgi.dbGet('forbModul');
			forbModul = (fm?.value ?? '0') === '1';
			app.forbModul = forbModul;
			const fr = await window.liturgi.dbGet('forbRediger');
			forbRediger = (fr?.value ?? '0') === '1';
			app.forbRediger = forbRediger;
		} catch { /* db utilgjengelig */ }
		const list = await window.liturgi.listTemplates();
		if (list.ok) {
			datamappe = list.dirs.originaler.split('/maler/originaler')[0] || list.dirs.originaler;
		}
		const info = await window.liturgi.appInfo?.();
		if (info) { versjon = info.versjon; bygg = info.bygg; }
	});
	// web: ingen appInfo-IPC — versjonen injiseres av vite (__APP_VERSJON__)
	if (!isElectron) versjon = APP_VERSJON;
	oppsjekkOppdatering();

	async function oppsjekkOppdatering(makt = false) {
		oppSjekker = true;
		oppSjekk = await sjekkOppdatering(makt);
		oppSjekker = false;
	}

	async function byggPåNytt() {
		jobber = true;
		await regenererBibliotek();
		jobber = false;
	}

	// salmedatabasen (gudstjeneste.no): innlogging lagres kryptert i databasen
	let salmeKonfigurert = $state(false);
	let salmeUser = $state('');
	let salmePass = $state('');
	let salmeJobber = $state(false);
	let salmeStatusTekst = $state('');

	onMount(async () => {
		if (!isElectron || !window.liturgi?.salmeStatus) return;
		const s = await window.liturgi.salmeStatus();
		if (s?.ok) {
			salmeKonfigurert = !!s.konfigurert;
			salmeUser = s.bruker ?? '';
		}
	});

	async function lagreSalmeLogin() {
		if (!salmeUser.trim() || !salmePass) {
			salmeStatusTekst = 'Fyll inn både brukernavn og passord.';
			return;
		}
		salmeJobber = true;
		salmeStatusTekst = '';
		const r = await window.liturgi.salmeLagreLogin(salmeUser.trim(), salmePass);
		if (!r?.ok) {
			salmeJobber = false;
			salmeStatusTekst = 'Klarte ikke lagre: ' + (r?.error ?? 'ukjent feil');
			return;
		}
		// verifiser mot gudstjeneste.no med én gang — ekte sjekk av brukernavn/passord
		salmeStatusTekst = 'Logger inn mot gudstjeneste.no …';
		const t = await window.liturgi.salmeTestLogin?.();
		salmeJobber = false;
		if (!t?.ok) {
			// oppgitt innlogging virket ikke — bli på skjemaet så brukeren kan rette
			salmeStatusTekst = 'Innlogging feilet: ' + (t?.error ?? 'ukjent feil') + '. Sjekk brukernavn og passord.';
			return;
		}
		salmeKonfigurert = true;
		salmePass = '';
		salmeStatusTekst = '';;
	}

	// prekenforberedelser: mappe (db-nøkkel 'prekenforberedelseMappe') + migrering
	let forbMappe = $state('');
	let forbJobber = $state(false);

	onMount(async () => {
		if (!isElectron) {
			// web (runde 6-oppfolging): redigeringsinnstillingene styres i
			// Innstillinger og lagres i localStorage (CM6 PÅ som standard)
			try {
				const c6 = localStorage.getItem('liturgi-cm6-modus');
				cm6Modus = app.cm6Modus = c6 == null ? true : c6 === '1';
				const c6h = localStorage.getItem('liturgi-cm6-hybrid');
				cm6Hybrid = app.cm6Hybrid = c6h === '1';
				const vm = localStorage.getItem('liturgi-vim-modus');
				vimModus = app.vimModus = vm == null ? true : vm === '1';
				const vft = localStorage.getItem('liturgi-cm6-flytende');
				// touch-enheter: flytende verktøylinje automatisk AV
				cm6VerktoyFlytende = app.cm6VerktoyFlytende = vft === '1' && !mobil.pekerGrovt;
			} catch { /* uten localStorage: app-standarder gjelder */ }
			return;
		}
		const r = await window.liturgi.dbGet('prekenforberedelseMappe');
		forbMappe = r?.ok ? (r.value ?? '') : '';
				const vm = await window.liturgi.dbGet('vimModus');
			vimModus = app.vimModus = (vm?.value ?? '1') === '1';
			const c6 = await window.liturgi.dbGet('cm6Modus');
			cm6Modus = app.cm6Modus = (c6?.value ?? '1') === '1';
			const c6h = await window.liturgi.dbGet('cm6Hybrid');
			cm6Hybrid = app.cm6Hybrid = (c6h?.value ?? '1') === '1';
			const vft = await window.liturgi.dbGet('cm6VerktoyFlytende');
			// touch-enheter: flytende verktøylinje automatisk AV
			cm6VerktoyFlytende = app.cm6VerktoyFlytende = (vft?.value ?? '0') === '1' && !mobil.pekerGrovt;
	});


let cm6Modus = $state(true);
let cm6Hybrid = $state(false);
let vimModus = $state(true);
let cm6VerktoyFlytende = $state(false);

	/** Innstillinger lagres i db (Mac-appen) eller localStorage (web). */
	function lagre(webNoekkel, dbNoekkel, verdi) {
		if (isElectron) window.liturgi?.dbSet?.(dbNoekkel, verdi)?.catch?.(() => {});
		else { try { localStorage.setItem(webNoekkel, verdi); } catch {} }
	}

	function settVim(v) {
		vimModus = v;
		app.vimModus = v;
		// 26.12: vimAktiv må følge bryteren LIVE — før ble den bare satt ved
		// oppstart (dbGet), så vim-bar + bindings ble vist til restart selv med
		// vim-modus av
		app.vimAktiv = v && !mobil.pekerGrovt;
		lagre('liturgi-vim-modus', 'vimModus', v ? '1' : '0');
	}

	function settCm6Modus(v) {
		cm6Modus = v;
		app.cm6Modus = v;
		lagre('liturgi-cm6-modus', 'cm6Modus', v ? '1' : '0');
		if (!v && cm6Hybrid) settCm6Hybrid(false);
	}

	function settCm6Hybrid(v) {
		cm6Hybrid = v;
		app.cm6Hybrid = v;
		lagre('liturgi-cm6-hybrid', 'cm6Hybrid', v ? '1' : '0');
	}

	function settCm6VerktoyFlytende(v) {
		cm6VerktoyFlytende = v;
		app.cm6VerktoyFlytende = v;
		lagre('liturgi-cm6-flytende', 'cm6VerktoyFlytende', v ? '1' : '0');
	}

	function settForbModul(v) {
		forbModul = v;
		app.forbModul = v;
		window.liturgi.dbSet('forbModul', v ? '1' : '0').catch(() => {});
		// modulen av → redigeringsmodulen kan ikke være på
		if (!v && forbRediger) settForbRediger(false);
	}

	function settForbRediger(v) {
		forbRediger = v;
		app.forbRediger = v;
		window.liturgi.dbSet('forbRediger', v ? '1' : '0').catch(() => {});
	}

	async function velgForbMappe() {
		const r = await window.liturgi.forbVelgMappe();
		if (!r?.ok || !r.sti || r.sti === forbMappe) return;
		const gammel = forbMappe;
		forbJobber = true;
		const lagreNy = async () => {
			await window.liturgi.dbSet('prekenforberedelseMappe', r.sti);
			forbMappe = r.sti;
			forbJobber = false;
		};
		if (gammel) {
			// gammel mappe finnes — spør om innholdet skal flyttes til den nye plassen
			valgModal(
				'Flytte innholdet?',
				`Vil du flytte innholdet i «${gammel}» til «${r.sti}»? Den gamle mappen fjernes hvis den blir tom.`,
				'Flytt innholdet',
				'Behold gamle filer',
				async () => {
					try {
						const m = await window.liturgi.forbMigrer(gammel, r.sti);
						if (m?.ok) await lagreNy();
					} finally {
						forbJobber = false; // spinneren skal aldri henge, uansett feil
					}
				},
				async () => {
					try { await lagreNy(); } finally { forbJobber = false; }
				}
			);
		} else {
			try { await lagreNy(); } catch (err) { console.error('Kunne ikke lagre mappevalg:', err); } finally { forbJobber = false; }
		}
	}

	async function salmeLoggUt() {
		salmeJobber = true;
		const r = await window.liturgi.salmeLoggUt();
		salmeJobber = false;
		if (r?.ok) {
			salmeKonfigurert = false;
			salmeUser = '';
			salmePass = '';
			salmeStatusTekst = '';
		} else {
			salmeStatusTekst = 'Klarte ikke logge ut: ' + (r?.error ?? 'ukjent feil');
		}
	}
	// fil-listen for prekenforberedelses-prosjekter (db 'forbFiler')
	let forbFilListe = $state([]); // navn p filene som genereres
	let forbFilRedigerer = $state(-1); // indeks som endres (inline omdping)
	let forbFilNyttNavn = $state('');
	let forbFilNy = $state(''); // nytt filnavn i Legg til-feltet
	let forbFmt = $state('md'); // 'md' | 'docx'
	let forbMalRedigerer = $state(''); // filnavn med malen pen
	let forbMalTekst = $state('');
	let forbMalBredde = $state(0);
	let forbMalVisHtml = $state('');
	let forbEksempel = $state(null); // ekte kontekst: nårmeste såndag + cachete bibeltekster (faller tilbake til examplekonteksten) // live HTML av malens utdata (md-motoren) // bind:clientWidth p kolonnebeholderen
	let forbMalVisOn = $state(false); // bryteren for forhåndsvisning (vis/skjul) // smal skjerm: vis forhandsvisning i stedet for redigeringsfelten
	const forbMalSmal = $derived(forbMalBredde > 0 && forbMalBredde < 700);
	const forbMalUthevet = $derived(uthev(forbMalTekst, 'ejs'));
	// visningsnavnet i kolonne-tittelen: dagen forhåndsvisningen faktisk viser
	const forbVisDagNavn = $derived(forbEksempel?.dag?.navn || '');
	let forbMalEditEl = $state(null);
	function syUthevScroll() {
		const lag = forbMalEditEl?.querySelector('.forb-mal-lag');
		const ta = forbMalEditEl?.querySelector('textarea');
		if (lag && ta) { lag.scrollTop = ta.scrollTop; lag.scrollLeft = ta.scrollLeft; }
	}

	// live: visningen oppdateresforløpende fr det skrives
	$effect(() => {
		void forbMalTekst;
		void forbEksempel;
		try {
			forbMalVisHtml = mdHtml(renderForbMal(forbMalTekst, forbEksempel ?? FORB_KONTEKST_SAMPLE));
		} catch (e) {
			forbMalVisHtml = '<p><em><strong>Feil i malen:</strong> ' + (e?.message ?? e) + '</em></p>';
		}
	});

	onMount(async () => {
		if (!isElectron) return;
		const r = await window.liturgi.dbGet('forbFiler');
		forbFilListe = lesForbFiler(r?.value);
		const rf = await window.liturgi.dbGet('forbFmt');
		forbFmt = rf?.value === 'docx' ? 'docx' : 'md';
		const rm = await window.liturgi.dbGet('forbMaler');
		try { app.forbMaler = JSON.parse(rm?.value || '{}'); } catch { app.forbMaler = {}; }
		// Konverter eventuelle gamle mustache-maler til ekte EJS (lagres tilbake
		// etter frste endring - malene vises da direkte i EJS-syntaks).
		const gamle = { ...app.forbMaler };
		let endret = false;
		for (const k of Object.keys(gamle)) {
			const ny = migrerForbMal(gamle[k]);
			if (ny !== gamle[k]) { gamle[k] = ny; endret = true; }
		}
		if (endret) {
			app.forbMaler = gamle;
			await window.liturgi.dbSet('forbMaler', JSON.stringify(gamle)).catch(() => {});
		}
	});

	/** Ekte verdier i forhåndsvisningen: neste søndag fra kirkeåret +
	 *  bibeltekster fra tekstcachen. Faller tilbake til eksempelkonteksten
	 *  (Julaften) hvis kirkeåret ikke kan leses. */
	async function byggForbEksempel() {
		const pad = (n) => String(n).padStart(2, '0');
		const d = new Date();
		d.setDate(d.getDate() + (7 - d.getDay()) % 7);
		const iso = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
		try {
			const dager = kirkeaarDager(iso);
			const dag = dager.find((x) => x.date === iso) ?? dager[0] ?? null;
			if (!dag?.day) return;
			const rekke = forbRekkeForDag(dag, dager);
			const [start, slutt] = (dag.day?.years ?? '').split('-');
			const tekster = await hentTekster(dag.day, await lesTeksterCache(), dag.series);
			const c = byggForbKontekst(dag, tekster, { start: start ?? '', slutt: slutt ?? '', rekke });
			if (c?.dag?.navn) forbEksempel = c;
		} catch { /* behold eksempelkonteksten */ }
	}
	byggForbEksempel();

		async function settForbFmt(v) {
		forbFmt = v;
		app.forbFmt = v;
		await window.liturgi.dbSet('forbFmt', v).catch(() => {});
	}

	// innholdsmaler (punkt 3): en tekst per fil, ekte EJS
	function apneForbMal(navn) {
		if (forbMalRedigerer === navn) { lukkForbMal(); return; }
		forbMalRedigerer = navn;
		forbMalTekst = app.forbMaler?.[navn] ?? FORB_STANDARD_MALER[navn] ?? '';
		forhandsvisForbMal(); // visningsskolonnen fyres med en gang
	}

	let malDokVis = $state(false);
	function aapneMalDok() {
		malDokVis = true;
	}

	function lukkForbMal() {
		forbMalRedigerer = '';
		forbMalTekst = '';
		forbMalVisHtml = '';
	}

	async function lagreForbMal() {
		const maler = { ...(app.forbMaler ?? {}), [forbMalRedigerer]: forbMalTekst };
		app.forbMaler = maler;
		await window.liturgi.dbSet('forbMaler', JSON.stringify(maler)).catch(() => {});
		toast.info('Malen er lagret for ' + forbMalRedigerer);
	}

	function forhandsvisForbMal() {
		try {
			forbMalVisHtml = mdHtml(renderForbMal(forbMalTekst, forbEksempel ?? FORB_KONTEKST_SAMPLE));
		} catch (e) {
			forbMalVisHtml = '<p><em><strong>Feil i malen:</strong> ' + (e?.message ?? e) + '</em></p>';
		}
	}

	// live: forhandsvisningen oppdateres fortlpende mens det skrives
	$effect(() => {
		if (!forbMalRedigerer) return;
		void forbMalTekst;
		void forbEksempel;
		forhandsvisForbMal();
	});

	async function tilbakestillForbMal(navn) {
		const maler = { ...(app.forbMaler ?? {}) };
		const fikk = navn in maler;
		delete maler[navn];
		app.forbMaler = maler;
		await window.liturgi.dbSet('forbMaler', JSON.stringify(maler)).catch(() => {});
		if (forbMalRedigerer === navn) forbMalTekst = FORB_STANDARD_MALER[navn] ?? '';
		toast.info(fikk ? 'Malen er tilbakestilt til standard for ' + navn : navn + ' bruker allerede standardmalen');
	}

	async function lagreForbFiler(liste) {
		forbFilListe = liste;
		app.forbFiler = liste;
		await window.liturgi.dbSet('forbFiler', JSON.stringify(liste)).catch(() => {});
	}

	function leggTilForbFil() {
		const base = forbFilNy.replace(/\.(md|docx)$/i, '');
		const n = normaliserForbFiler([...forbFilListe, base ? base + '.md' : forbFilNy], { standardHvisTom: false });
		forbFilNy = '';
		if (n.length > forbFilListe.length) lagreForbFiler(n);
	}

	/** Kanonisk lager-nøkkel: alltid .md (maler er nøklet på dette navnet). */
	function forbKanonNavn(n) {
		const s = String(n || '').replace(/\.(md|docx)$/i, '').trim();
		return s ? s + '.md' : '';
	}

	function slettForbFil(i2) {
		lagreForbFiler(forbFilListe.filter((_, ix) => ix !== i2));
	}

	function ferdigForbFilRediger() {
		if (forbFilRedigerer < 0) return;
		const i2 = forbFilRedigerer;
		const gammel = forbFilListe[i2];
		const nytt = forbKanonNavn(forbFilNyttNavn);
		forbFilRedigerer = -1;
		forbFilNyttNavn = '';
		if (!nytt || nytt === gammel) return; // tomt eller uendret
		if (forbFilListe.includes(nytt)) { toast.info(nytt + ' finnes allerede i listen'); return; }
		// malen følger filen (nøkkelen bytter navn) — ellers bytter malene «rundt»
		if (gammel in (app.forbMaler ?? {})) {
			const maler = { ...app.forbMaler };
			maler[nytt] = maler[gammel];
			delete maler[gammel];
			app.forbMaler = maler;
			window.liturgi.dbSet('forbMaler', JSON.stringify(maler)).catch(() => {});
		}
		lagreForbFiler(forbFilListe.map((n, ix) => (ix === i2 ? nytt : n)));
	}

	function startForbFilRediger(i2) {
		forbFilRedigerer = i2;
		// endelsen er valgt i innstillingen (filformatet) - brukeren redigerer bare basenavnet
		forbFilNyttNavn = forbEkstern(forbFilListe[i2], forbFmt).replace(/\.md$|\.docx$/i, '');
		setTimeout(() => document.querySelector('.forb-fil-input-rediger')?.focus(), 0);
	}
</script>

<div id="innstillinger" class:inn-mal-side={app.innFane === 'prekenforberedelse' && !!forbMalRedigerer}>
	{#if versjon}
		<p class="inn-versjon">Versjon {versjon}{bygg ? ` · bygg ${bygg}` : ''}</p>
	{/if}
	{#if oppSjekk}
		<!-- runde 6-oppfølging: oppdateringssjekk mot GitHub-releasene -->
		<p class="inn-oppdatering">
			{#if oppSjekk.ok}
				{#if oppSjekk.nyVersjon}
					<span class="inn-opp-ny">Ny versjon tilgjengelig: v{oppSjekk.nyVersjon}</span>
					<a class="inn-opp-lenke" href={oppSjekk.url} target="_blank" rel="noopener noreferrer">Åpne utgivelsen {@html mdi('link-variant', 13)}</a>
				{:else}
					<span class="inn-opp-ok">Appen er oppdatert</span>
				{/if}
			{:else}
				<span class="inn-opp-feil">{oppSjekk.feil ?? 'Klarte ikke sjekke'}</span>
			{/if}
			<button type="button" class="inn-opp-sjekk" disabled={oppSjekker} onclick={() => oppsjekkOppdatering(true)}>
				{@html mdi(oppSjekker ? 'loading' : 'refresh', 13)} {oppSjekker ? 'Sjekker …' : 'Sjekk igjen'}
			</button>
		</p>
	{/if}

	{#if app.innFane === 'generelt'}
	<div class="inn-seksjon">
		<div class="inn-seksjon-tittel">Generelt</div>
		<div class="inn-kort">
			<div class="inn-rad" style="display:flex; align-items:center; justify-content:space-between; gap:12px;">
				<div>
					<div>Brukerhåndbok</div>
					<div style="opacity:0.6; font-size:12px;">Slik fungerer appen: maler, bibliotek, redigering, eksport og profiler.</div>
				</div>
				<button class="inn-knapp" onclick={() => { app.visning = 'handbok'; }}>Åpne håndbok</button>
			</div>
		</div>
		<div class="inn-kort">
			{#if isElectron}

				<div class="inn-rad">
					<div class="inn-rad-tekst">
						<div class="inn-rad-tittel">Datamappe</div>
						<div class="inn-rad-beskriv">
							Appens data ligger i <code>{datamappe ? kortSti(datamappe) : '~/.config/Liturgi'}</code> og
							overlever appoppdateringer. Gudstjenestene lagres som
							<code>.liturgi</code>-filer der du velger (standard
							<code>~/Documents/Liturgi/</code>).
						</div>
						<div class="inn-stier">
							<span><code>{kortSti(datamappe)}/maler/originaler/</code> — originalmalene (følger med appen)</span>
							<span><code>{kortSti(datamappe)}/maler/brukermaler/</code> — dine lokale maler (<code>.limal</code>)</span>
							<span><code>{kortSti(datamappe)}/liturgi.db</code> — innstillinger, siste gudstjenester og biblioteket</span>
						</div>
					</div>
				</div>
				<div class="inn-rad">
					<div class="inn-rad-tekst">
						<div class="inn-rad-tittel">Biblioteket</div>
						<div class="inn-rad-beskriv">
							Oppslagsregister over originalmalene, brukes av «Hent innhold» og
							«Hent ledd». Det bygges automatisk — regenerer om noe ikke virker.
						</div>
					</div>
					<button class="inn-handling inn-fare" onclick={() => confirmBox('Regenerer biblioteket', 'Bygger opp bibliotekindeksen på nytt fra originalmalene. Ditt eget innhold berøres ikke.', () => byggPåNytt())} disabled={jobber}>{jobber ? 'Bygger …' : 'Regenerer'}</button>
				</div>
			{:else}
				<div class="inn-rad">
					<div class="inn-rad-tekst">
						<div class="inn-rad-tittel">Lagring</div>
						<div class="inn-rad-beskriv">
							I nettleser-versjonen lagres data i nettleserens localStorage
							(nøkkel <code>liturgi-store-v1</code>). Datamappe, bibliotek og
							siste gudstjenester gjelder kun Mac-appen.
						</div>
					</div>
				</div>
			{/if}
		</div>
	</div>


	<div class="inn-seksjon">
		<div class="inn-seksjon-tittel">Salmedatabasen (gudstjeneste.no)</div>
		<div class="inn-kort">
			{#if !isElectron}
				<div class="inn-rad">
					<div class="inn-rad-tekst">
						<div class="inn-rad-tittel">Ikke tilgjengelig</div>
						<div class="inn-rad-beskriv">Salmedatabasen er kun tilgjengelig i Mac-appen.</div>
					</div>
				</div>
			{:else if salmeKonfigurert}
				<div class="inn-rad">
					<div class="inn-rad-tekst">
						<div class="inn-rad-tittel inn-logget-inn">{@html mdi('check-circle', 16)} Innlogget som <strong>{salmeUser}</strong></div>
						<div class="inn-rad-beskriv">
							Kontoen brukes når salmetekster hentes inn i salmeledd. Passordet
							lagres kryptert i appens database.
						</div>
						{#if salmeStatusTekst}<div class="inn-rad-beskriv">{salmeStatusTekst}</div>{/if}
					</div>
					<button class="inn-handling inn-fare" onclick={() => confirmBox('Logg ut', 'Logger deg ut av ' + salmeUser + ' på gudstjeneste.no? Du må logge inn igjen for å hente nye salmetekster.', () => salmeLoggUt())} disabled={salmeJobber}>
						{salmeJobber ? 'Logger ut …' : 'Logg ut'}
					</button>
				</div>
			{:else}
				<div class="inn-rad">
					<div class="inn-rad-tekst">
						<div class="inn-rad-tittel">Innlogging</div>
						<div class="inn-rad-beskriv">
							Bruker og passord for din konto på gudstjeneste.no, brukes når
							salmetekster hentes inn i salmeledd. Passordet lagres kryptert i
							appens database.
						</div>
					</div>
				</div>
				<div class="inn-rad inn-rad-felt">
					<div class="salme-login">
						<label for="salmeUser">Brukernavn</label>
						<input id="salmeUser" bind:value={salmeUser} spellcheck="false" autocomplete="off" />
						<label for="salmePass">Passord</label>
						<input id="salmePass" type="password" bind:value={salmePass} autocomplete="new-password" />
						{#if salmeStatusTekst}<p class="salme-status">{salmeStatusTekst}</p>{/if}
					</div>
					<div class="salme-handling">
						{#if salmeJobber}<span class="salme-spinner" aria-hidden="true"></span>{/if}
						<button class="inn-handling" onclick={lagreSalmeLogin} disabled={salmeJobber}>
							{salmeJobber ? 'Logger inn …' : 'Logg inn'}
						</button>
					</div>
				</div>
			{/if}
		</div>
	</div>

	{/if}

	{#if app.innFane === 'redigering'}
	<div class="inn-seksjon">
		<div class="inn-seksjon-tittel">Redigering <span class="inn-eks-merke">CM6-eksperiment</span></div>
		<div class="inn-kort">
			{#if isElectron || true}
				<!-- runde 6-oppfolging: også på web (CM6 er På som standard der,
					ilkoblingen lagres i localStorage) -->
				<div class="inn-rad">
					<div class="inn-rad-tekst">
						<div class="inn-rad-tittel">CM6 (ny redigeringsmotor) <span class="inn-eks-merke">Eksperimentell</span></div>
						<div class="inn-rad-beskriv">Ny redigeringsmotor for alle tekstfelter, med vim-støtte. Eksperimentell: du må aktivere den manuelt her — av = gammel redigeringsmodul, uansett vim/hybrid.</div>
					</div>
					<button class="inn-bryter" role="switch" aria-checked={cm6Modus} onclick={() => settCm6Modus(!cm6Modus)} aria-label={cm6Modus ? 'CM6 er på' : 'CM6 er av'}>
						<span class="inn-bryter-spore"><span class="inn-bryter-klump"></span></span>
					</button>
				</div>
				<div class="inn-rad" class:dimmet={!cm6Modus}>
					<div class="inn-rad-tekst">
						<div class="inn-rad-tittel">Vim-modus</div>
						<div class="inn-rad-beskriv">Vim-bindinger (hjkl, :w/:q/...) i CM6-editorene.</div>
					</div>
					<button class="inn-bryter" role="switch" aria-checked={vimModus} disabled={!cm6Modus} onclick={() => settVim(!vimModus)} aria-label={vimModus ? 'Vim er på' : 'Vim er av'}>
						<span class="inn-bryter-spore"><span class="inn-bryter-klump"></span></span>
					</button>
				</div>
				<div class="inn-rad" class:dimmet={!cm6Modus}>
					<div class="inn-rad-tekst">
						<div class="inn-rad-tittel">Hybrid (Obsidian-modell)</div>
						<div class="inn-rad-beskriv">Rendret visning, men markørlinjen viser markdown-kilden (Obsidian). Av = WYSIWYG: syntaksen er alltid skjult og teksten redigeres med verktøylinjen.</div>
					</div>
					<button class="inn-bryter" role="switch" aria-checked={cm6Hybrid} disabled={!cm6Modus} onclick={() => settCm6Hybrid(!cm6Hybrid)} aria-label={cm6Hybrid ? 'Hybrid er på' : 'Hybrid er av'}>
						<span class="inn-bryter-spore"><span class="inn-bryter-klump"></span></span>
					</button>
				</div>
				<div class="inn-rad" class:dimmet={!cm6Modus}>
					<div class="inn-rad-tekst">
						<div class="inn-rad-tittel">Flytende verktøylinje</div>
						<div class="inn-rad-beskriv">Av: verktøylinjen ligger i toppen av redigeringsboksen og kleber der (forsvinner aldri ut av vinduet). På: ingen verktøylinje i toppen — den dukker opp ved siden av markert tekst.</div>
					</div>
					<button class="inn-bryter" role="switch" aria-checked={cm6VerktoyFlytende} disabled={!cm6Modus} onclick={() => settCm6VerktoyFlytende(!cm6VerktoyFlytende)} aria-label={cm6VerktoyFlytende ? 'Verktøylinjen er flytende' : 'Verktøylinjen er fast i toppen'}>
						<span class="inn-bryter-spore"><span class="inn-bryter-klump"></span></span>
					</button>
				</div>
			{:else}
				<div class="inn-rad">
					<div class="inn-rad-tekst">
						<div class="inn-rad-tittel">Kun i Mac-appen</div>
						<div class="inn-rad-beskriv">Redigeringsmotor-alternativene (CM6-eksperimentet) er tilgjengelige i Mac-appen.</div>
					</div>
				</div>
			{/if}
		</div>
	</div>
	{/if}

	{#if app.innFane === 'prekenforberedelse'}
			{#if forbMalRedigerer}
				<div class="inn-seksjon">
					<div class="inn-seksjon-topp">
						<button class="inn-handling" onclick={lukkForbMal}>{@html mdi('chevron-left', 15)} Tilbake</button>
						<button class="inn-handling" title="Åpner Malspråket-siden i Brukerhåndboken" onclick={aapneMalDok}>{@html mdi('book-open-variant', 15)} Malvariabler</button>
						<div class="inn-seksjon-tittel">Mal for {forbMalRedigerer}</div>
						<div class="forb-mal-handlinger">
							<button class="inn-handling" class:av={forbMalVisOn} onclick={() => (forbMalVisOn = !forbMalVisOn)}>
								{#if forbMalVisOn}{@html mdi('pencil', 14)} Redigeringsmal{:else}{@html mdi('file-document-outline', 15)} Forhåndsvisning{/if}
							</button>
							<button class="inn-handling primary" onclick={lagreForbMal}>Lagre mal</button>
							<button class="inn-handling" onclick={() => tilbakestillForbMal(forbMalRedigerer)}>Tilbakestill</button>
						</div>
					</div>
					<div class="inn-kort">
						<div class="forb-mal-kolonner" bind:clientWidth={forbMalBredde}>
							{#if forbMalSmal ? !forbMalVisOn : true}
								<div class="forb-mal-kol">
									<div class="forb-mal-kol-tittel">Redigering</div>
									<div class="forb-mal-edit" bind:this={forbMalEditEl}>
										<pre class="forb-mal-lag" aria-hidden="true">{@html forbMalUthevet}\n</pre>
										<textarea class="forb-mal-tekst forb-mal-tekst-gjennomsiktig" bind:value={forbMalTekst} spellcheck="false" onscroll={syUthevScroll}></textarea>
									</div>
								</div>
							{/if}
							{#if forbMalSmal ? forbMalVisOn : !forbMalVisOn}
								<div class="forb-mal-kol">
									<div class="forb-mal-kol-tittel">Forhåndsvisning{forbVisDagNavn ? ' · ' + forbVisDagNavn : ''}</div>
									{#if forbMalVisHtml}
										<div class="forb-mal-vis hb-md">{@html forbMalVisHtml}</div>
									{:else}
										<div class="forb-mal-tom">Klikk «Forhåndsvisning» for å se utdata.</div>
									{/if}
								</div>
							{/if}
						</div>
					</div>
				</div>
			{:else}
	<div class="inn-seksjon">
		<div class="inn-seksjon-tittel">Prekenforberedelse</div>
		<div class="inn-kort">
			<div class="inn-rad">
				<div class="inn-rad-tekst">
					<div class="inn-rad-tittel">Prekenforberedelse-modulen</div>
					<div class="inn-rad-beskriv">
						Gjør modulen tilgjengelig: knappen «Prekenforberedelse» i
						Kirkeårsoversikten kan generere mapper og filer til
						kirkeårsdagen. Filene dine røres ikke.
					</div>
				</div>
				<button class="inn-bryter" role="switch" aria-checked={forbModul} onclick={() => settForbModul(!forbModul)} aria-label={forbModul ? 'Prekenforberedelse er på' : 'Prekenforberedelse er av'}>
					<span class="inn-bryter-spore"><span class="inn-bryter-klump"></span></span>
				</button>
			</div>
			<div class="inn-rad" class:dimmet={!forbModul} class:skjult={!app.devModus}>
				<div class="inn-rad-tekst">
					<div class="inn-rad-tittel">Redigeringsmodulen <span class="inn-eks-merke">Eksperimentell</span></div>
					<div class="inn-rad-beskriv">
						Viser «Prekenforberedelse» i sidemenyen, med redigering av
						notat, preken og tekster.
					</div>
				</div>
				<button class="inn-bryter" role="switch" aria-checked={forbRediger} disabled={!forbModul} onclick={() => settForbRediger(!forbRediger)} aria-label={forbRediger ? 'Redigeringsmodulen er på' : 'Redigeringsmodulen er av'}>
					<span class="inn-bryter-spore"><span class="inn-bryter-klump"></span></span>
				</button>
			</div>
		</div>

		<div class="inn-seksjon-tittel">Filer og lagring</div>
		<div class="inn-kort">
			{#if !isElectron}
				<div class="inn-rad">
					<div class="inn-rad-tekst">
						<div class="inn-rad-tittel">Ikke tilgjengelig</div>
						<div class="inn-rad-beskriv">Prekenforberedelser er kun tilgjengelig i Mac-appen.</div>
					</div>
				</div>
			{:else}
				<div class="inn-rad">
					<div class="inn-rad-tekst">
						<div class="inn-rad-tittel">Mappe for prekenforberedelser</div>
						<div class="inn-rad-beskriv">
							{#if forbMappe}
								Prosjektene dine ligger i <code>{kortSti(forbMappe) || 'ikke valgt'}</code>.
							{:else}
								Ikke valgt ennå — standardmappen (<code>~/Documents/Liturgi/forberedelse</code>)
								foreslås første gang du starter en prekenforberedelse fra Kirkeåret.
							{/if}
							Endrer du mappen spørres du om innholdet skal flyttes til den nye plassen.
						</div>
					</div>
					<button class="inn-handling" onclick={velgForbMappe} disabled={forbJobber}>{forbJobber ? 'Lagrer …' : 'Velg mappe …'}</button>
				</div>

				<div class="inn-rad">
					<div class="inn-rad-tekst">
						<div class="inn-rad-tittel">Filformat</div>
						<div class="inn-rad-beskriv">Word-filene kan ikke redigeres i modulen (kun generering); markdown-filene redigeres som vanlig.</div>
					</div>
					<div class="inn-format">
						<button class="inn-handling" class:av={forbFmt !== 'md'} onclick={() => settForbFmt('md')}>Markdown (.md)</button>
						<button class="inn-handling" class:av={forbFmt !== 'docx'} onclick={() => settForbFmt('docx')}>Word (.docx)</button>
					</div>
				</div>

				<div class="inn-rad inn-rad-kolonne forb-maler-rad">
					<div class="inn-rad-tekst">
						<div class="inn-rad-tittel">Filer som genereres</div>
						<div class="inn-rad-beskriv">Liste over filene som opprettes i dagens mappe. Endelsen følger filformatet du velger over (.md/.docx). Nye egendefinerte filer startes tomme.</div>
					</div>
					<div class="forb-filer">
						{#each forbFilListe as navn, ix}
							<div class="forb-fil-rad">
								{#if forbFilRedigerer === ix}
									<input class="forb-fil-input forb-fil-input-rediger" bind:value={forbFilNyttNavn}
										onkeydown={(e) => { if (e.key === 'Enter') ferdigForbFilRediger(); if (e.key === 'Escape') { forbFilRedigerer = -1; forbFilNyttNavn = ''; } }} />
								{:else}
									<span class="forb-fil-navn">{forbEkstern(navn, forbFmt)}</span>
								{/if}
								<button class="inn-liten inn-liten-hall" title="Endre malen for denne filen" onclick={() => apneForbMal(navn)}>Endre</button>
								<button class="inn-liten" title="Endre filnavn" onclick={() => (forbFilRedigerer === ix ? ferdigForbFilRediger() : startForbFilRediger(ix))}>{forbFilRedigerer === ix ? 'Lagre' : 'Navn'}</button>
								<button class="inn-liten inn-liten-fare" title="Slett filen fra listen" onclick={() => slettForbFil(ix)}>Slett</button>
							</div>
						{/each}
						<div class="forb-fil-rad">
							<input class="forb-fil-input" placeholder="ny-fil" bind:value={forbFilNy}
								onkeydown={(e) => { if (e.key === 'Enter') leggTilForbFil(); }} />
							<button class="inn-liten" onclick={leggTilForbFil}>Legg til</button>
						</div>
					</div>
				</div>
			{/if}
		</div>
	</div>
			{/if}
	{/if}

	{#if malDokVis}
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
		<div class="skjerm-lag" role="presentation" onclick={() => (malDokVis = false)}>
			<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
			<div class="forb-dok-modal" role="dialog" aria-modal="true" aria-label="Malspråket" tabindex="-1" onclick={(e) => e.stopPropagation()}>
				<div class="forb-dok-topp">
					<div class="forb-dok-tittel">Malspråket for prekenforberedelse</div>
					<button class="inn-handling" onclick={() => (malDokVis = false)}>Lukk</button>
				</div>
				<div class="forb-dok-innhold handbok-innhold">{@html malsprakHtml}</div>
			</div>
		</div>
	{/if}
	</div>
