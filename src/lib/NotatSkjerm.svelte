<script>
	import { onMount } from 'svelte';
	/** NotatSkjerm — rendereren for notatvinduet (?notat=1): en enkel tekst-
	 *  boks som mottar innholdet fra hovedvinduet og sender tastetrykk tilbake
	 *  over IPC («notat:tekst»). Hovedvinduet er eier av o.notater. */
	let tekst = $state('');
	let tittel = $state('');
	let sist = $state(null); // siste innhold notatvinduet har sett/sendt (echo-vakt)
	let taEl = $state(null);
	let tid = null;

	try {
		window.liturgi?.onNotatInnhold?.((p) => {
			if (p?.navn) tittel = p.navn;
			const t = p?.tekst ?? '';
			const ta = taEl;
			// ikke overskriv feltet midt i aktiv skriving med usendte endringer
			if (ta && document.activeElement === ta && tekst !== sist) return;
			tekst = t;
			sist = t;
		});
	} catch { /* ikke Electron */ }

	onMount(() => {
		// be om innholdet når lytteren er registrert (ready-to-show kan fyre først)
		try { window.liturgi?.notatKlar?.(); } catch { }
	});

	function send() {
		if (tid) { clearTimeout(tid); tid = null; }
		if (tekst === sist) return;
		sist = tekst;
		try { window.liturgi?.notatSend?.(tekst); } catch { }
	}
	function oninput() {
		if (tid) clearTimeout(tid);
		tid = setTimeout(send, 250);
	}
</script>

<svelte:window onblur={() => send()} />

<div class="notat-skjerm">
	<div class="notat-hode" title="Notater til gudstjenesten">{tittel || 'Notater'}</div>
	<textarea
		bind:this={taEl}
		bind:value={tekst}
		oninput={oninput}
		onblur={send}
		placeholder="Klikk for å skrive notater om gudstjenesten — info, linker, huskeliste …"
		spellcheck="false"
	></textarea>
	<div class="notat-fot">Notatene lagres automatisk i gudstjenesten</div>
</div>

<style>
	.notat-skjerm {
		position: fixed;
		inset: 0;
		display: flex;
		flex-direction: column;
		background: var(--panel2);
		color: var(--text);
	}
	.notat-hode {
		flex: none;
		padding: 7px 12px 5px;
		font-size: 12px;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--muted);
		border-bottom: 1px solid var(--border);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		-webkit-app-region: drag;
		user-select: none;
	}
	textarea {
		flex: 1;
		border: 0;
		outline: none;
		resize: none;
		background: var(--panel2);
		color: var(--text);
		font-family: inherit;
		font-size: 14px;
		line-height: 1.5;
		padding: 10px 12px;
	}
	.notat-fot {
		flex: none;
		padding: 5px 12px;
		font-size: 11.5px;
		color: var(--muted);
		border-top: 1px solid var(--border);
	}
</style>
