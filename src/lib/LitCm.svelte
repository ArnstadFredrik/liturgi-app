<script>
	/** LitCm — CM6 som riktekst-editor (migreringsplan fase 3, PROTOTYP).
	 *  Parallell-modul til EditableText: *bygger ikke ut* noe felt i main;
	 *  brukes kun når app.litCmRedigering er på (dev-modus), første felt
	 *  er it.instr i Item.svelte.
	 *  Visningen er markant-orientert: litDekorasjoner fra lit-widgets.js
	 *  gir liturgi-fargene; teksten er plain markdown (samme kilde som
	 *  eksportmotoren leser — visning = eksport gjennom samme analyser). */
	import { onMount, onDestroy } from 'svelte';
	import { EditorView, keymap, lineNumbers, Decoration, ViewPlugin, drawSelection } from '@codemirror/view';
	import { Compartment, RangeSetBuilder } from '@codemirror/state';
	import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
	import { litDekorasjoner } from './lit-widgets.js';
	import { vim } from '@replit/codemirror-vim';

	let { value = $bindable(''), kind = 'lit', plassholder = '' } = $props();

	let vert = $state(null);
	let view = null;

	const merkePlugin = ViewPlugin.fromClass(
		class {
			constructor(v2) { this.sett = bygg(v2.state.doc.toString()); }
			update(u) { if (u.docChanged || u.viewportChanged) this.sett = bygg(u.state.doc.toString()); }
		},
		{ decorations: (v2) => v2.sett }
	);

	function bygg(tekst) {
		const b = new RangeSetBuilder();
		for (const m of litDekorasjoner(tekst)) {
			try { b.add(m.from, m.to, Decoration.mark({ class: m.klasse })); } catch {}
		}
		return b.finish();
	}

	onMount(() => {
		const oppdater = EditorView.updateListener.of((u) => {
			if (u.docChanged) value = u.state.doc.toString();
		});
		view = new EditorView({
			doc: value,
			parent: vert,
			extensions: [
				vim({ status: true }),
				EditorView.editorAttributes.of({ class: kind === 'instr' ? 'lit-cm-instr' : '' }),
				lineNumbers(),
				history(),
				keymap.of([...defaultKeymap, ...historyKeymap]),
				drawSelection(),
				EditorView.lineWrapping,
				merkePlugin,
				EditorView.theme({
					'&': { fontSize: '13.5px', background: 'transparent' },
					'&.lit-cm-instr .cm-content': { color: 'var(--role, #c0392b)', fontStyle: 'italic' },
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
	});
	onDestroy(() => view?.destroy());

	// eksterne verdiendringer (fyllLesning m.m.)
	$effect(() => {
		if (!view) return;
		const nå = view.state.doc.toString();
		if (value !== nå) view.dispatch({ changes: { from: 0, to: nå.length, insert: value ?? '' } });
	});
</script>

<div class="lit-cm" bind:this={vert}></div>

<style>
	.lit-cm { flex: 1 1 auto; min-width: 0; }
</style>
