<script>
	/** Cm6Kilde — eksperiment: CodeMirror 6 som kilde-redigeringsfelt i
	 *  prekenforberedelse-modulen (erstatter textarea + Prism-overlay).
	 *  - vim-støtte via @replit/codemirror-vim (motions, operators, Ex)
	 *  - liturgi-merker som dekorasjoner: @NOTAT/@n (rød kursiv),
	 *    rollemerker "L |"/"ML |" (rød fet), BIBELREF `...` (blå)
	 */
	import { onMount, onDestroy } from 'svelte';
	function onDestroy2(fn) { return onDestroy(fn); }
	import { EditorView, keymap, lineNumbers, Decoration, ViewPlugin, drawSelection } from '@codemirror/view';
	import { Compartment, RangeSetBuilder } from '@codemirror/state';
	import { vim, Vim } from '@replit/codemirror-vim';
	import { litDekorasjoner } from './lit-widgets.js';
	import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';

	let { value = $bindable(''), vimAktiv = false, ingenStatus = false, onAvslutt = null, onSel = null, lagreHandler = () => {}, endret = () => {} } = $props();

	let vert = $state(null);
	let view = null;
	const vimRom = new Compartment();

	/** Dekorasjonene bygges fra fellesmodulen lit-widgets.js (fase 1). */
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

	onMount(() => {
		const oppdater = EditorView.updateListener.of((u) => {
			if (u.docChanged) { value = u.state.doc.toString(); endret(); }
			try { onSel && onSel({ s: u.state.selection.main.from, e: u.state.selection.main.to }); } catch {}
		});
		view = new EditorView({
			doc: value,
			parent: vert,
			extensions: [
				// vim() m inn fr andre keymaps (se README @replit/codemirror-vim)
				vimRom.of(vimAktiv ? vim({ status: true }) : []),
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
		kroker.set(view, {
			lagre: () => lag(),
			avslutt: () => { onAvslutt && onAvslutt(); },
		});
		etablierEx();
	});

	/** Adapter for EditableText-kildeverktøyet (fase 2): lese/skrive
	 *  CM6-tilstanden gjennom samme grensesnitt som den gamle textarea-en. */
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
	const kroker = new WeakMap();

/** Ex-kommandoer: :w lagrer, :wq/:x lagrer + avslutter, :q avslutter.
 *  Registreringen er global i vim-modulen; kroker finner aktiv instans
 *  via viewet kommandoen kjørte i. */
let exEtabliert = false;
function etablierEx() {
	if (exEtabliert) return;
	exEtabliert = true;

	const lokal = (cm) => {
		let v = cm;
		for (let d = 0; v && d < 3; d++) {
			if (kroker.has(v)) return kroker.get(v);
			v = v.cm6 || v.view || v.parent;
		}
		return null;
	};
	const lagreKrok = (cm) => { const k = lokal(cm); k && k.lagre(); };
	const lukkKrok = (cm) => { const k = lokal(cm); k && k.avslutt(); };
	const lagrelukkKrok = (cm) => { const k = lokal(cm); if (k) { k.lagre(); k.avslutt(); } };
	// NB: alias (2. arg) fungerer ikke — registrer nøyaktigt de navnene som tastes
	Vim.defineEx('w', undefined, lagreKrok);
	Vim.defineEx('write', undefined, lagreKrok);
	Vim.defineEx('wq', undefined, lagrelukkKrok);
	Vim.defineEx('x', undefined, lagrelukkKrok);
	Vim.defineEx('q', undefined, lukkKrok);

}

onDestroy(() => view?.destroy());

	// ekstern verdiendring (lagre/ny fil): synk inn i CM6
	$effect(() => {
		if (!view) return;
		const naverende = view.state.doc.toString();
		if (value !== naverende) view.dispatch({ changes: { from: 0, to: naverende.length, insert: value ?? '' } });
	});
	// vim-bryter i sanntid
	$effect(() => {
		if (view) view.dispatch({ effects: vimRom.reconfigure(vimAktiv ? vim() : []) });
	});
</script>

<div class="cm6-vert" bind:this={vert}></div>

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
