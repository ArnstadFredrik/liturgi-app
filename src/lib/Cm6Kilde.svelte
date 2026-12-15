
<script>
	/** Cm6Kilde — CodeMirror 6 som kilde-redigeringsfelt.
	 *  - vim-støtte via @replit/codemirror-vim (motions, operators, Ex)
	 *  - liturgi-merker som dekorasjoner: @NOTAT/@n (rød kursiv),
	 *    rollemerker "L |"/"ML |" (rød fet), BIBELREF `...` (blå)
	 *  - kompakt modus-badge ([N]/[I]/[V]) via delt cm6-ex.js
	 */
	import { onMount, onDestroy } from 'svelte';
	import { EditorView, keymap, lineNumbers, Decoration, ViewPlugin, drawSelection } from '@codemirror/view';
	import { Compartment, RangeSetBuilder, Prec } from '@codemirror/state';
	import { vim } from '@replit/codemirror-vim';
	import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
	import { litDekorasjoner } from './lit-widgets.js';
	import { registrerEx, vimTilstand, kjorEx, fangMeldinger } from './cm6-ex.js';
	import VimLinje from './VimLinje.svelte';

	let { value = $bindable(''), vimAktiv = false, type = 'kilde', onAvslutt = null, onSel = null, lagreHandler = () => {}, endret = () => {} } = $props();

	let vert = $state(null);
	let view = null;
	let modus = $state('');
	let melding = $state('');
	const vimRom = new Compartment();
	const merkePlugin = ViewPlugin.fromClass(
		class {
			constructor(v2) { this.sett = byggDekor(v2.state.doc.toString()); }
			update(u) { if (u.docChanged || u.viewportChanged) this.sett = byggDekor(u.state.doc.toString()); }
		},
		{ decorations: (v2) => v2.sett }
	);

	function byggDekor(text) {
		const b = new RangeSetBuilder();
		for (const m of litDekorasjoner(text)) {
			try { b.add(m.from, m.to, Decoration.mark({ class: m.klasse })); } catch {}
		}
		return b.finish();
	}

	function lag() {
		if (view) value = view.state.doc.toString();
		lagreHandler();
	}

	// replit-vim fanger keydown i ViewPlugin-handlere (ikke CM-keymap),
	// så ':' må fanges i capture-fasen på containeren — før CM ser den.
	let exApen = $state(false);
	const fangKolon = (e) => {
		if (e.key !== ':') return;
		if (e.target && e.target.closest && e.target.closest('.vim-ex')) return;
		try { if (vimTilstand(view).modus === 'I') return; } catch {}
		e.preventDefault();
		e.stopImmediatePropagation();
		exApen = true;
	};

	onMount(() => {
		vert && vert.addEventListener('keydown', fangKolon, true);
		const oppdater = EditorView.updateListener.of((u) => {
			if (u.docChanged) { value = u.state.doc.toString(); endret(); }
			if (vimAktiv) { const v = vimTilstand(u.view); if (v.modus && v.modus !== modus) modus = v.modus; if (v.melding !== melding) melding = v.melding; }
			try { onSel && onSel({ s: u.state.selection.main.from, e: u.state.selection.main.to }); } catch {}
		});
		view = new EditorView({
			doc: value,
			parent: vert,
			extensions: [
				// vim() må inn før andre keymaps (se README @replit/codemirror-vim)
				vimRom.of(vimAktiv ? vim() : []),
				lineNumbers(),
				history(),
				keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
				drawSelection(),
				EditorView.lineWrapping,
				merkePlugin,
				EditorView.theme({
					'&': { height: '100%', fontSize: '13.5px' },
					'.cm-content': { fontFamily: 'inherit', padding: '8px 0' },
					'.lit-notat': { color: '#c0392b', fontStyle: 'italic' },
					'.lit-rolle': { color: '#c0392b', fontWeight: '700' },
					'.lit-bibel': { color: '#2563eb' },
					'.cm-gutters': { background: 'transparent', border: 'none' },
				}),
				oppdater,
			],
		});
		fangMeldinger(view);
		registrerEx(view, { lagre: () => lag(), avslutt: () => onAvslutt && onAvslutt() });
		requestAnimationFrame(() => { try { view && !view.isDestroyed && view.focus(); } catch {} });
		// vektklokke for badge (mode-endring uten doc/selection-endring)
		const klokke = setInterval(() => {
			if (!view || view.isDestroyed) return;
			const v = vimAktiv ? vimTilstand(view) : { modus: '', melding: '' };
			const m = v.modus;
			if (m !== modus) modus = m;
			// replit-meldinger ('4 lines yanked') fanges fra .cm-vim-message
			let domMsg = '';
			try { const el = vert && vert.querySelector('.cm-vim-message') || document.querySelector('.cm-vim-message'); const opptak = window.__cmVimOpptak; domMsg = opptak ? opptak.tekst : (el ? el.textContent : ''); } catch {}
			melding = v.melding || domMsg;
		}, 200);
		return () => clearInterval(klokke);
	});

	/** Adapter for EditableText-kildeverktøyet: lese/skrive CM6-tilstanden
	 *  gjennom samme grensesnitt som den gamle textarea-en. */
	export function cmApi() {
		if (!view || view.isDestroyed) return null;
		return {
			ver: () => view.state.doc.toString(),
			sel: () => ({ s: view.state.selection.main.from, e: view.state.selection.main.to }),
			settVer: (v) => {
				const l = view.state.doc.length;
				view.dispatch({ changes: { from: 0, to: l, insert: v ?? '' } });
			},
			settSel: (s2, e2) => {
				const at = Math.min(s2 ?? 0, view.state.doc.length);
				view.dispatch({ selection: { anchor: at, head: Math.min(e2 ?? s2 ?? 0, view.state.doc.length) } });
				view.focus();
			},
		};
	}

	onDestroy(() => { try { vert && vert.removeEventListener('keydown', fangKolon, true); } catch {} try { view?.isDestroyed || view?.destroy(); } catch {} view = null; });

	// ekstern verdiendring (lagre/ny fil): synk inn i CM6
	$effect(() => {
		if (!view || view.isDestroyed) return;
		const naverende = view.state.doc.toString();
		if ((value ?? '') !== naverende) view.dispatch({ changes: { from: 0, to: naverende.length, insert: value ?? '' } });
	});
	// vim-bryter i sanntid
	$effect(() => {
		if (view && !view.isDestroyed) view.dispatch({ effects: vimRom.reconfigure(vimAktiv ? vim() : []) });
	});
</script>

<div class="cm6-vert" bind:this={vert}></div>
{#if vimAktiv && modus}
	<VimLinje modus={modus} type={type} melding={melding} bind:apen={exApen} onKjor={(cmd) => kjorEx(view, cmd)} onLukket={() => { try { view && !view.isDestroyed && view.focus(); } catch {} }} />
{/if}

<style>
	.cm6-vert {
		flex: 1 1 auto;
		min-height: 0;
		overflow: auto;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--panel2);
	}
	.cm6-vert :global(.cm-editor) { height: 100%; background: transparent; }
	.cm6-vert :global(.cm-scroller) { font-family: inherit; line-height: 1.55; }
</style>
