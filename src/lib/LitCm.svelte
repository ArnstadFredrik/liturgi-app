
<script>
	/** LitCm — CM6 som liturgi-editor (migreringsplan fase 3, PROTOTYP).
	 *  Parallell-modul til EditableText: brukes kun når app.litCmInstr er
	 *  på (dev-modus), første felt er it.instr i Item.svelte. Redigering
	 *  skjer kun for det aktive feltet (click-to-edit); kompakt vim-badge
	 *  ([N]/[I]/[V]) via delt cm6-ex.js; :w markerer dokumentet dirty,
	 *  :q/:wq avslutter felten (onAvslutt). */
	import { onMount, onDestroy } from 'svelte';
	import { EditorView, keymap, lineNumbers, Decoration, ViewPlugin, drawSelection } from '@codemirror/view';
	import { Compartment, RangeSetBuilder, Prec } from '@codemirror/state';
	import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
	import { litDekorasjoner, litHybridMerker } from './lit-widgets.js';
	import { vim } from '@replit/codemirror-vim';
	import { registrerEx, vimModus, kjorEx } from './cm6-ex.js';
	import VimLinje from './VimLinje.svelte';

	let { value = $bindable(''), kind = 'lit', plassholder = '', hybrid = false, onAvslutt = null, markDirty = () => {} } = $props();

	let vert = $state(null);
	let view = null;
	let modus = $state('');

	/** Dekorasjons-plugin med hybrid-støtte (fase 7.3): hybrid=true →
	 *  md-syntaksen skjules utenfor markørlinjen (Decoration.replace). */
	function lagMerkePlugin(hybridModus) {
		return ViewPlugin.fromClass(
			class {
				constructor(v2) { this.aktiv = v2.state.selection.main.head; this.sett = bygg(v2.state, hybridModus); }
				update(u) {
					if (u.docChanged || u.viewportChanged || u.selectionSet) this.sett = bygg(u.state, hybridModus);
				}
			},
			{ decorations: (v2) => v2.sett }
		);
	}
	const merkePlugin = lagMerkePlugin(hybrid);
	const hybridRom = new Compartment();

	function bygg(state, hybridModus) {
		const b = new RangeSetBuilder();
		const linje = state.selection.main.head;
		const aktivLinje = hybridModus ? state.doc.lineAt(linje).number - 1 : -1;
		const tekst = state.doc.toString();
		const nm = hybridModus ? litHybridMerker(tekst, aktivLinje) : litDekorasjoner(tekst);
		if (hybridModus) console.log('[hybrid] aktivLinje=' + aktivLinje + ' antall=' + nm.length + ' skjul=' + nm.filter((x) => x.skjul).length + ' fim=');
			for (const m of nm) {
			try {
				if (m.klasse) b.add(m.from, m.to, Decoration.mark({ class: m.klasse }));
			} catch {}
		}
		return b.finish();
	}

	// ':' fanges i capture-fasen på containeren — replit-vim fanger
	// keydown i ViewPlugin-handlere, CM-keymap kommer for sent.
	let exApen = $state(false);
	const fangKolon = (e) => {
		if (e.key !== ':') return;
		if (e.target && e.target.closest && e.target.closest('.vim-ex')) return;
		try { if (vimModus(view) === 'I') return; } catch {}
		e.preventDefault();
		e.stopImmediatePropagation();
		exApen = true;
	};

	onMount(() => {
		vert && vert.addEventListener('keydown', fangKolon, true);
		const oppdater = EditorView.updateListener.of((u) => {
			if (u.docChanged) value = u.state.doc.toString();
			const m = vimModus(u.view);
			if (m && m !== modus) modus = m;
		});
		view = new EditorView({
			doc: value,
			parent: vert,
			extensions: [
				// vim() må inn før andre keymaps (README @replit/codemirror-vim)
				vim(),
				EditorView.editorAttributes.of({ class: kind === 'instr' ? 'lit-cm-instr' : '' }),
				lineNumbers(),
				history(),
				keymap.of([...defaultKeymap, ...historyKeymap]),
				drawSelection(),
				EditorView.lineWrapping,
				hybridRom.of(lagMerkePlugin(hybrid)),
				EditorView.theme({
					'&': { fontSize: '13.5px', background: 'transparent' },
					'&.lit-cm-instr .cm-content': { color: '#c0392b', fontStyle: 'italic' },
					'.cm-content': { fontFamily: 'inherit', padding: '6px 0' },
					'.lit-notat': { color: '#c0392b', fontStyle: 'italic' },
					'.lit-rolle': { color: '#c0392b', fontWeight: '700' },
					'.lit-bibel': { color: '#2563eb' },
					'.lit-fotnote': { color: '#7a6a58', fontStyle: 'italic' },
					'.lit-overskrift': { fontWeight: '700', fontSize: '1.08em' },
					'.lit-fet': { fontWeight: '700' },
					'.lit-kursiv': { fontStyle: 'italic' },
					'.lit-sup': { fontSize: '0.78em', verticalAlign: 'super' },
					'.lit-refreng': { fontStyle: 'italic' },
					'.cm-gutters': { background: 'transparent', border: 'none' },
				}),
				oppdater,
			],
		});
		registrerEx(view, { lagre: () => markDirty(), avslutt: () => onAvslutt && onAvslutt() });
		const klokke = setInterval(() => {
			if (!view || view.isDestroyed) return;
			const m = vimModus(view);
			if (m !== modus) modus = m;
		}, 200);
		return () => clearInterval(klokke);
	});
	onDestroy(() => { try { vert && vert.removeEventListener('keydown', fangKolon, true); } catch {} try { view && !view.isDestroyed && view.destroy(); } catch {} view = null; });

	// hybrid-bryter i sanntid
	$effect(() => {
		if (view && !view.isDestroyed) view.dispatch({ effects: hybridRom.reconfigure(lagMerkePlugin(hybrid)) });
	});

	// eksterne verdiendringer (fyllLesning m.m.)
	$effect(() => {
		if (!view || view.isDestroyed) return;
		const naa = view.state.doc.toString();
		if ((value ?? '') !== naa) view.dispatch({ changes: { from: 0, to: naa.length, insert: value ?? '' } });
	});
</script>

<div class="lit-cm {kind === 'instr' ? 'lit-cm-instr-vert' : ''}" bind:this={vert}></div>
{#if modus}
	<VimLinje modus={modus} bind:apen={exApen} onKjor={(cmd) => kjorEx(view, cmd)} onLukket={() => { try { view && !view.isDestroyed && view.focus(); } catch {} }} />
{/if}

<style>
	.lit-cm { flex: 1 1 auto; min-width: 0; }
	.lit-cm-instr-vert :global(.cm-editor) {
		border: 1px dashed var(--border);
		border-radius: 6px;
		padding: 2px 6px;
		background: var(--panel2);
	}
</style>
