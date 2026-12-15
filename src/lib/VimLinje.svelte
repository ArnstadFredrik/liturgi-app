
<script>
	/** VimLinje — sammenrullet vim-statuslinje: modus-badge [N]/[I]/[V]
	 *  og Ex-kommandolinje på EN rad. ':' åpner inntastingslinjen her
	 *  (replit sitt dialogpanel er byttet ut); Enter kjører via onKjor,
	 *  Esc stenger. Feil (ukjent kommando) blinker i hint-teksten. */
	let { modus = 'N', type = 'riktekst', melding = '', apen = $bindable(false), onKjor = () => true, onLukket = () => {} } = $props();

	let exTekst = $state('');
	let inp = $state(null);
	// KRAV 13.12: vim-bar spenner over HOVEDVISNINGEN (#main) — aldri over
	// sidemenyene — og følger dem dynamisk når de åpnes/lukkes
	// (ResizeObserver på #main + vinduets størrelse). Info/modus holdes
	// midt i den tilgjengelige bredden.
	let barStil = $state('');
	$effect(() => {
		const main = document.getElementById('main');
		if (!main) return;
		const oppdater = () => {
			const r = main.getBoundingClientRect();
			barStil = `left:${Math.round(r.left)}px; width:${Math.round(r.width)}px;`;
		};
		oppdater();
		const ro = new ResizeObserver(oppdater);
		ro.observe(main);
		window.addEventListener('resize', oppdater);
		return () => { ro.disconnect(); window.removeEventListener('resize', oppdater); };
	});
	let feil = $state('');
	let feilKlokke = null;
	// replit-meldinger ('4 lines yanked') rendres som .cm-vim-message i
	// CM-panelen — hentes inn her (prop melding dekker bare vim.status)
	let domMelding = $state('');
	$effect(() => {
		const k = setInterval(() => {
			try {
			const el = document.querySelector('.cm-vim-message');
			const burn = window.__cmVimMelding;
			const opptak = window.__cmVimOpptak;
			// KRAV 20.12: 'recording @e' står vedvarende mens opptaket pågår
			// (__cmVimOpptak slettes når vims lukker kalles)
			domMelding = opptak ? opptak.tekst : (burn && (Date.now() - burn.tid) < 2600 ? burn.tekst : (el ? el.textContent : ''));
		} catch { domMelding = ''; }
		}, 160);
		return () => clearInterval(k);
	});

	$effect(() => {
		if (apen && inp) inp.focus();
		if (!apen) exTekst = '';
	});

	function steng() {
		apen = false;
		feil = '';
		onLukket();
	}

	function nokkel(e) {
		if (e.key === 'Enter') {
			e.preventDefault();
			const cmd = exTekst.trim();
			if (!cmd) return;
			const ok = onKjor(cmd);
			// onKjor kan returnere 'ok'/'ukjent' (kjorEx) eller sant/usant
			const vellykket = ok === true || ok === 'ok';
			if (!vellykket) {
				feil = 'Ukjent kommando: ' + cmd;
				clearTimeout(feilKlokke);
				feilKlokke = setTimeout(() => (feil = ''), 2400);
			} else {
				steng();
			}
			return;
		}
		if (e.key === 'Escape') { e.preventDefault(); steng(); }
	}
</script>

<div class="vim-linje" style={barStil}>
	<span class="vim-badge" class:ins={modus === 'I'} class:vis={modus === 'V'}>[{modus}]</span>
	<span class="vim-type">{type}</span>
	{#if apen}
		<input class="vim-ex" bind:this={inp} bind:value={exTekst} onkeydown={nokkel} spellcheck="false" placeholder=":" />
		{#if feil}<span class="vim-feil">{feil}</span>{/if}
	{:else if melding || domMelding}
		<span class="vim-melding">{melding || domMelding}</span>
	{:else}
		<span class="vim-hint">Esc normal · :w lagre · :wq lagre og lukk · :q lukk · :rolle :fet :kursiv :hevet :liste :instruks …{#if feil} — {feil}{/if}</span>
	{/if}
</div>

<style>
	.vim-ex {
		flex: 1;
		min-width: 0;
		font: inherit;
		font-family: ui-monospace, monospace;
		font-size: 12px;
		background: transparent;
		border: none;
		outline: none;
		color: var(--text);
		padding: 0;
	}
	.vim-ex::placeholder { color: var(--muted); }
	.vim-feil { color: #c0392b; font-weight: 600; }
	.vim-type {
		font-size: 10.5px;
		letter-spacing: 0.5px;
		text-transform: uppercase;
		color: var(--muted);
		border: 1px solid var(--border);
		border-radius: 5px;
		padding: 0 5px;
	}
	.vim-melding { color: #3f7d3f; }
</style>
