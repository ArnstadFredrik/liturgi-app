
<script>
	/** Cm6Tekst — CM6-basert riktekstfelt (fase 7.1): erstatter
	 *  EditableText når app.cm6Modus er på (dev-gatet A/B-bryter).
	 *  Visning = litHtml fra lit.js (samme kilde som eksporten leser);
	 *  klikk åpner CM6-redigering via LitCm (vim, badges, liturgimerker,
	 *  hybrid når app.cm6Hybrid er på). Ferdig-knapp + auto-ferdig
	 *  (kun én åpen redigering) som i gammel modul. */
	import { tick } from 'svelte';
	import { litHtml } from '$lib/lit.js';
	import { app, markDirty } from '$lib/store.svelte.js';
	import { rolleMarkering } from '$lib/lit-widgets.js';
	import LitCm from './LitCm.svelte';
	import Cm6Verktoy from './Cm6Verktoy.svelte';
	import { mdi } from './mdi.js';

	let { value = $bindable(''), kind = 'lit', plassholder = '[Klikk for å skrive]', startRedigering = false, visFerdig = true, hybrid = false } = $props();

	let rediger = $state(false);
	let cm6ref = $state(null);
	let selInfo = $state({ s: 0, e: 0 });
	const cls = $derived(kind === 'instr' ? 'instr' : kind === 'etikett' ? 'etikett' : 'lit-text');
	let api = { __cm: true, done: () => {}, __gone: false };

	$effect(() => {
		if (startRedigering && !rediger) {
			start();
		}
	});

	function taImotSel(q) {
		selInfo = q;
		try {
			const api = cm6ref && cm6ref.cmApi ? cm6ref.cmApi() : null;
			if (!api) return;
			const v = api.ver();
			const s = Math.min(q.s, q.e), ev = Math.max(q.s, q.e);
			const linjeStart = v.lastIndexOf('\n', s - 1) + 1;
			const l0 = v.indexOf('\n', ev); const linjeSlutt = l0 === -1 ? v.length : l0;
			const linje = v.slice(linjeStart, linjeSlutt);
			for (const k of knapper) {
				if (k.id === 'rolle') k.on = linje.startsWith('{{r}}') || /^(Prek|L\/ML|ML\/L|L\/M|KA\/L|ML|KA|L|K|M|A|P)\s*\|/.test(linje);
				else if (k.id === 'fett') k.on = v.slice(s - 2, s) === '**' && v.slice(ev, ev + 2) === '**';
				else if (k.id === 'kursiv') k.on = !(v.slice(s - 2, s) === '**' && v.slice(ev, ev + 2) === '**') && v.slice(s - 1, s) === '*' && v.slice(ev, ev + 1) === '*';
				else if (k.id === 'hevet') k.on = v.slice(s - 2, s) === '^{' && v.slice(ev, ev + 1) === '}';
				else if (k.id === 'liste') k.on = linje.startsWith('- ');
				else if (k.id === 'overskrift') k.on = /^#{1,2} /.test(linje);
				else if (k.id === 'bibelref') k.on = linje.startsWith('BIBELREF | ');
				else if (k.id === 'fotnote') k.on = linje.startsWith('FOTNOTE | ');
				else if (k.id === 'notat') k.on = /^@(N|n)OTAT ?/.test(linje);
				else if (k.id === 'copyright') k.on = /^@(?:COPYRIGHT|copyright|c)\b/.test(linje);
				else if (k.id === 'refreng') k.on = v.lastIndexOf('{{refreng}}', s) > -1 && v.indexOf('{{/refreng}}', s) > s;
			}
		} catch {}
	}

	function start() {
		// auto-ferdig: lukk annen åpen CM6-tekstredigering
		if (window.__cmTekstAktiv && window.__cmTekstAktiv !== api && !window.__cmTekstAktiv.__gone) {
			try { window.__cmTekstAktiv.done(); } catch {}
		}
		window.__cmTekstAktiv = api;
		rediger = true;
	}

	/** Verktøylinje (fase 9.2): setter/fjerner md-rails rundt seleksjonen
	 *  og bytter linjeprefikser — via LitCm sin cmApi. */
	function verktoy(cmd) {
		const api = cm6ref && cm6ref.cmApi ? cm6ref.cmApi() : null;
		console.log('[verktoy] cmd=' + cmd + ' api=' + !!api + ' sel=' + JSON.stringify(api ? api.sel() : null));
		if (!api) return;
		const v = api.ver();
		const q = api.sel();
		const s = Math.min(q.s, q.e), ev = Math.max(q.s, q.e);
		const linjeStart = v.lastIndexOf('\n', s - 1) + 1;
		const linjeSlutt0 = v.indexOf('\n', ev);
		const linjeSlutt = linjeSlutt0 === -1 ? v.length : linjeSlutt0;
		const linje = v.slice(linjeStart, linjeSlutt);
		let ny = v, nySel = { s, ev };
		if (cmd === 'fett' || cmd === 'kursiv') {
			const md = cmd === 'fett' ? '**' : '*';
			// lit.js støtter ikke '***' (fett+kursiv samtidig): nekt å blande
			const fettInntil = v.slice(s - 2, s) === '**' && v.slice(ev, ev + 2) === '**';
			const kursivInntil = !fettInntil && v.slice(s - 1, s) === '*' && v.slice(ev, ev + 1) === '*';
			if ((cmd === 'fett' && kursivInntil) || (cmd === 'kursiv' && fettInntil)) return;
			// fet/kursiv er enkeltslinje-syntaks i lit.js: et flertlinjes-utvalg
			// gir ødelagt syntax som verken vises eller eksporteres — nekt
			if (v.slice(s, ev).includes('\n')) return;
			if (v.slice(s - md.length, s) === md && v.slice(ev, ev + md.length) === md) {
				ny = v.slice(0, s - md.length) + v.slice(s, ev) + v.slice(ev + md.length);
				nySel = { s: s - md.length, ev: ev - md.length };
			} else {
				ny = v.slice(0, s) + md + v.slice(s, ev) + md + v.slice(ev);
				nySel = { s: s + md.length, ev: ev + md.length };
			}
		} else if (cmd === 'hevet') {
			if (v.slice(s - 2, s) === '^{' && v.slice(ev, ev + 1) === '}') {
				ny = v.slice(0, s - 2) + v.slice(s, ev) + v.slice(ev + 1);
				nySel = { s: s - 2, ev: ev - 2 };
			} else {
				ny = v.slice(0, s) + '^{' + v.slice(s, ev) + '}' + v.slice(ev);
				nySel = { s: s + 2, ev: ev + 2 };
			}
		} else if (cmd === 'liste') {
			// ny prefiks overtar gamle (editableTekst-mønsteret)
			const PREF = /^(BIBELREF \| |FOTNOTE \| |@(?:COPYRIGHT|copyright|c)\b ?\|? ?|@NOTAT ?|- |)/;
			const ren = linje.replace(PREF, '');
			ny = v.slice(0, linjeStart) + (linje.startsWith('- ') ? '' : '- ') + ren + v.slice(linjeSlutt);
			nySel = { s: linjeStart + 2, ev: linjeSlutt + 2 };
		} else if (cmd === 'fotnote') {
			const PREF = /^(BIBELREF \| |FOTNOTE \| |@(?:COPYRIGHT|copyright|c)\b ?\|? ?|@NOTAT ?|- |)/;
			if (linje.startsWith('FOTNOTE | ')) {
				ny = v.slice(0, linjeStart) + linje.replace(/^FOTNOTE \| /, '') + v.slice(linjeSlutt);
				nySel = { s: linjeStart, ev: linjeStart };
			} else {
				const ren = linje.replace(PREF, '');
				ny = v.slice(0, linjeStart) + 'FOTNOTE | ' + ren + v.slice(linjeSlutt);
				nySel = { s: linjeStart + 10, ev: linjeSlutt + 10 };
			}
		} else if (cmd === 'rolle') {
			// UTVALG: gammel rolle-formatering inne i utvalget fjernes og rollen
			// settes på ALT markert («A» er rolle, marker «A synger:» → én rolle)
			const r = rolleMarkering(v, s, ev);
			if (r) {
				ny = v.slice(0, r.fra) + r.tekst + v.slice(r.til);
				nySel = { s: r.selStart, ev: r.selSlutt };
			} else {
				// caret uten utvalg: linje-toggle (linjen er rollelinje → av, ellers på)
				const wrg = linje.match(/^\{\{r\}\}([^\n]*?)\{\{\/r\}\}/);
				if (wrg) {
					ny = v.slice(0, linjeStart) + wrg[1] + v.slice(linjeSlutt);
					nySel = { s: linjeStart, ev: linjeStart };
				} else {
					ny = v.slice(0, linjeStart) + '{{r}}' + linje + '{{/r}}' + v.slice(linjeSlutt);
					nySel = { s: linjeStart + 5, ev: linjeSlutt + 5 }; // '{{r}}' er 5 tegn
				}
			}
		} else if (cmd === 'bibelref' || cmd === 'notat' || cmd === 'copyright') {
			const pref = cmd === 'bibelref' ? 'BIBELREF | ' : cmd === 'copyright' ? '@COPYRIGHT | ' : '@NOTAT ';
			const prefNokel = cmd === 'bibelref' ? 'BIBELREF |' : cmd === 'copyright' ? '@COPYRIGHT' : '@NOTAT';
			const PREF = /^(BIBELREF \| |FOTNOTE \| |@NOTAT ?|- |)/;
			if (linje.startsWith(prefNokel)) {
				ny = v.slice(0, linjeStart) + linje.replace(/^(BIBELREF \| |FOTNOTE \| |@(?:COPYRIGHT|copyright|c)\b ?\|? ?|@NOTAT ?|- )/, '') + v.slice(linjeSlutt);
				nySel = { s: linjeStart, ev: linjeStart };
			} else {
				const ren = linje.replace(PREF, '');
				ny = v.slice(0, linjeStart) + pref + ren + v.slice(linjeSlutt);
				nySel = { s: linjeStart + pref.length, ev: linjeSlutt + pref.length };
			}
		} else if (cmd === 'overskrift') {
			// sykler ingen → '# ' (md-h) → '## ' (md-h2) → ingen
			const ren = linje.replace(/^#{1,2} /, '');
			const neste = linje.startsWith('## ') ? '' : linje.startsWith('# ') ? '## ' : '# ';
			ny = v.slice(0, linjeStart) + neste + ren + v.slice(linjeSlutt);
			nySel = { s: linjeStart + neste.length, ev: linjeSlutt + neste.length };
		} else if (cmd === 'angre' || cmd === 'gjoerIgjen') {
			// CM6-historikk via cmApi (ingen tekst-manipulasjon her)
			api[cmd]();
			return;
		} else if (cmd === 'refreng') {
			const A = v.lastIndexOf('{{refreng}}', s), B = v.indexOf('{{/refreng}}', s);
			if (A !== -1 && B !== -1 && A < s) {
				ny = v.slice(0, A) + v.slice(A + '{{refreng}}\n'.length > A + 11 ? A + 11 : A + 11, B === -1 ? v.length : B).length ? v.replace('{{refreng}}\n', '').replace('\n{{/refreng}}', '') : v;
				ny = v.replace('{{refreng}}\n', '').replace('\n{{/refreng}}', '');
				nySel = { s: A, ev: A };
			} else {
				ny = v.slice(0, linjeStart) + '{{refreng}}\n' + linje + (linje.endsWith('\n') ? '' : '\n') + '{{/refreng}}\n' + v.slice(linjeSlutt);
				nySel = { s: linjeStart, ev: linjeStart };
			}
		}
		if (ny !== v) {
			api.settVer(ny);
			api.settSel(nySel.s, nySel.ev);
			markDirty();
		}
	}

	const knapper = $state([
		{ id: 'rolle', on: false, ikon: mdi('account-voice', 15), tittel: 'Rolle (hele linjen: prefiks, ellers {{r}}-markering)', handling: () => verktoy('rolle') },
		{ id: 'fett', on: false, ikon: mdi('format-bold', 15), tittel: 'Fet (mod+B)', handling: () => verktoy('fett') },
		{ id: 'kursiv', on: false, ikon: mdi('format-italic', 15), tittel: 'Kursiv (mod+I)', handling: () => verktoy('kursiv') },
		{ id: 'hevet', on: false, ikon: mdi('format-superscript', 15), tittel: 'Hevet versnummer', handling: () => verktoy('hevet') },
		{ id: 'overskrift', on: false, ikon: mdi('format-title', 15), tittel: 'Overskrift (ingen → # → ## )', handling: () => verktoy('overskrift') },
		{ id: 'liste', on: false, ikon: mdi('format-list-bulleted', 15), tittel: 'Punktliste (- tekst)', handling: () => verktoy('liste') },
		{ id: 'refreng', on: false, ikon: mdi('repeat', 15), tittel: 'Refreng (avsnittsblokke)', handling: () => verktoy('refreng') },
		{ id: 'bibelref', on: false, ikon: mdi('book-open-variant', 15), tittel: 'Bibelreferanse (BIBELREF | )', handling: () => verktoy('bibelref') },
		{ id: 'fotnote', on: false, ikon: mdi('script-text-outline', 15), tittel: 'Liten tekstnotis (FOTNOTE | )', handling: () => verktoy('fotnote') },
		{ id: 'notat', on: false, ikon: mdi('comment-quote-outline', 15), tittel: 'Notat (@NOTAT )', handling: () => verktoy('notat') },
		{ id: 'copyright', on: false, ikon: mdi('copyright', 15), tittel: 'Salmeinfo (© @COPYRIGHT | )', handling: () => verktoy('copyright') },
		{ id: 'angre', on: false, ikon: mdi('undo', 15), tittel: 'Angre', handling: () => verktoy('angre') },
		{ id: 'gjoerIgjen', on: false, ikon: mdi('redo', 15), tittel: 'Gjør igjen', handling: () => verktoy('gjoerIgjen') },
	]);

	function done() {
		rediger = false;
		api.__gone = false;
		markDirty();
	}
	api.done = done;
</script>

{#if rediger}
	<div class="cmt-vert" class:cmt-instr={kind === 'instr'}
		onkeydown={(e) => {
			// snarveier (fase 9.3): mod+B / mod+I
			if ((e.metaKey || e.ctrlKey) && !e.shiftKey && (e.key === 'b' || e.key === 'i')) {
				e.preventDefault();
				verktoy(e.key === 'b' ? 'fett' : 'kursiv');
			}
		}}
	>
		{#if !hybrid}
			<Cm6Verktoy knapper={knapper} />
		{/if}
		<LitCm
		bind:this={cm6ref}
		bind:value={value}
		kind={kind}
		hybrid={hybrid}
		vimAktiv={app.vimModus}
		type={hybrid ? 'hybrid' : 'wysiwyg'}
		onAvslutt={done}
		onSel={taImotSel}
	/>
		{#if visFerdig}
			<div class="cmt-ferdig">
				<button class="primary" onclick={done}>Ferdig</button>
			</div>
		{/if}
	</div>
{:else}
	<div class={cls} onclick={start}>
		{#if value}
			{#if kind === 'etikett'}{@html value}{:else}{@html litHtml(value)}{/if}
		{:else}
			<span class="et-empty">{plassholder}</span>
		{/if}
	</div>
{/if}

<style>
	.cmt-vert {
		border: 1px solid var(--border);
		border-radius: 8px;
		padding: 4px 8px;
		background: transparent;
		font-family: Georgia, serif;
	}
	.cmt-instr { padding: 4px 8px; }
	.cmt-ferdig { display: flex; justify-content: flex-end; }
</style>
