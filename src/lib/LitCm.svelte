
<script>
	/** LitCm — CM6 som liturgi-editor (migreringsplan fase 3, PROTOTYP).
	 *  Redigeringskjerne for Cm6Tekst (dispatcher i EditableText) frem til
	 *  fase 8/9: vim/Ex, badges, liturgi-dekorasjoner. Redigering
	 *  skjer kun for det aktive feltet (click-to-edit); kompakt vim-badge
	 *  ([N]/[I]/[V]) via delt cm6-ex.js; :w markerer dokumentet dirty,
	 *  :q/:wq avslutter felten (onAvslutt). */
	import { onMount, onDestroy } from 'svelte';
	import { EditorView, keymap, lineNumbers, Decoration, ViewPlugin, WidgetType, drawSelection } from '@codemirror/view';
import { klargjorLim } from './innliming.js';
	import { EditorState } from '@codemirror/state';
	import { Compartment, RangeSetBuilder, Prec, ChangeSet, EditorSelection, StateField, StateEffect } from '@codemirror/state';
	import { defaultKeymap, history, historyKeymap, undo, redo } from '@codemirror/commands';
	import { autocompletion } from '@codemirror/autocomplete';
	import { litFulfor } from './cm6-fulfor.js';
	import { ROLLER_UNIKE } from './lit-widgets.js';
	import { litDekorasjoner, litHybridMerker, justerMotSkjul } from './lit-widgets.js';
	import { vim } from '@replit/codemirror-vim';
	import { registrerEx, vimTilstand, kjorEx, fangMeldinger } from './cm6-ex.js';
	import VimLinje from './VimLinje.svelte';

	let { value = $bindable(''), kind = 'lit', plassholder = '', hybrid = false, vimAktiv = true, linjenr = false, type = 'riktekst', onAvslutt = null, onSel = null, onVerktoy = null, markDirty = () => {}, startKlikk = null, feltVerdier = null } = $props();

	let vert = $state(null);
	let view = null;
	let modus = $state('');
	let melding = $state('');

	/** Dekorasjons-plugin med hybrid-støtte (fase 7.3): hybrid=true →
	 *  md-syntaksen skjules utenfor markørlinjen (Decoration.replace). */
	function lagMerkePlugin(hybridModus) {
		return ViewPlugin.fromClass(
			class {
				constructor(v2) {
					this.aktiv = v2.state.selection.main.head;
					const r = bygg(v2.state, hybridModus) || {};
					this.sett = r.sett || Decoration.none; this.atomic = r.atomic || Decoration.none;
				}
				update(u) {
					if (u.docChanged || u.viewportChanged || u.selectionSet) {
						const r = bygg(u.state, hybridModus) || {};
						this.sett = r.sett || Decoration.none; this.atomic = r.atomic || Decoration.none;
					}
				}
			},
			// atomicRanges MÅ registreres på facetten via provide — ViewPlugin-
			// specens atomicRanges-felt støttes IKKE av @codemirror/view (blir
			// stille ignorert i ViewPlugin.define) og har aldri virket. Med
			// facetten hopper h/l og piltaster over skjulte merker + chips,
			// og vim-modus (vimMoveByCharacters i cm6-ex.js) følger etter.
			{
				// dekorasjonene kommer fra merkeFelt (StateField) — pluginen
				// eksponerer bare atomicRanges
				provide: (pl) => EditorView.atomicRanges.of((v2) => {
					const inst = v2.plugin(pl);
					return inst ? inst.atomic : Decoration.none;
				})
			}
		);
	}
	/** 22.12: dekorasjonene Må komme fra en StateField (statisk facet) —
 *  ViewPlugin-dynamiske dekorasjoner som krysser linjeskift kaster
 *  RangeError ('Decorations that replace line breaks may not be
 *  specified via plugins') ogå tom redigering for salmer med
 *  {{refreng}}-blokker. atomicRanges går fortsatt via plugin-facet
 *  (den facetten har ingen blokk-guard). */
	const merkeFeltFor = (hybridModus) => StateField.define({
		create: (state) => bygg(state, hybridModus).sett ?? Decoration.none,
		update: (verdi, tr) => bygg(tr.state, hybridModus).sett ?? Decoration.none,
		provide: (f) => EditorView.decorations.from(f)
	});
	// dynamiske felt: tvinger merkeFeltFor til å gjenbygge når verdiene bak
	// tokenene endres (doc står uendret) — dispatches fra feltVerdier-effekten
	const FELT_OPPDATERING = StateEffect.define();
	const merkeRom = new Compartment();
	const vimRom = new Compartment();
	const merkePlugin = lagMerkePlugin(hybrid);
	const hybridRom = new Compartment();
	/** Markørbeskyttelse (fase 9.8): skjulte markører er atommessige —
	 *  Enter/backspace ved kanten flytter/utvider til hele markøren (via
	 *  justerMotSkjul) i stedet for å splitte {{r}}…{{/r}}. I tillegg: en
	 *  markør som SETTES inne i et skjult område (vim w/e, klikk, insert-
	 *  modus — CM6 snapper ikke valg ut av atomicRanges av seg selv) løftes
	 *  ut til kanten, ellers tegnes blokk-cursoren med et rå-{ -tegn. */
	function lagBeskyttelse(hybridModus) {
		return EditorState.transactionFilter.of((tr) => {
			if (!tr.docChanged && !tr.selection) return tr;
			const tekst = tr.startState.doc.toString();
			// HYBRID: cursor får stå på REVEALED tokens (raw-teksten er redigerbar
			// der) — snap-filtret bruker samme reveal-sone som bygg() (seleksjonen
			// ± 1). WYSIWYG: merkene er alltid skjult — cursor løftes alltid ut.
			// 22.12: reveal = markør-linjen (Obsidian-stil) — gammel og ny
			// linje dekkes, så hopp inn/ut av merkede linjer lander riktig
			const docLen = tr.startState.doc.length;
			const s0 = tr.startState.selection.main;
			const lA = tr.startState.doc.lineAt(Math.min(s0.head, docLen));
			const lB = tr.selection ? tr.startState.doc.lineAt(Math.min(tr.selection.main.head ?? tr.selection.main.from, docLen)) : lA;
			// 26.12: reveal-soner kun i hybrid — wysiwyg skal aldri avsløre
			const reveal = hybridModus ? [{ from: Math.min(lA.from, lB.from), to: Math.max(lA.to, lB.to) }] : null;
			const skjul = litHybridMerker(tekst, -1, true, reveal, hybridModus, feltVerdier)
				.filter((m) => m.klasse === 'lit-skjul').map((m) => ({ from: m.from, to: m.to }));
			if (!skjul.length) return tr;
			// markør inne i skjult område → ut til kanten i bevegelsesretningen
			const loeftUt = (skj, pos, gammel) => {
				for (let vokt = 0; vokt < 8; vokt++) {
					const inne = skj.find((r2) => pos > r2.from && pos < r2.to);
					if (!inne) return pos;
					const frem = pos > gammel ? 1 : pos < gammel ? -1 : (pos - inne.from < inne.to - pos ? -1 : 1);
					pos = frem < 0 ? inne.from : inne.to;
				}
				return pos;
			};
			// VISUAL BLOCK (C-v): vim setter FLERE ranges (én per linje i
			// rektangelet). Filtret må justere ALLE ranges hver for seg —
			// å kollapse til main ødelegger blokken (brukerrapport: v-block
			// virket ikke). Tomme ranges forblir tomme (anchor = head).
			let nyeRanges = null;
			if (tr.selection) {
				// NB (14.12): ved docChanged er tr.selection i NY-doc-koordinater —
				// skjul-områdene må da beregnes mot NY doc, ellers løftes markøren
				// ut på grunnlag av gamle koordinater (brukerrapport: rolle-
				// fullføring på tom linje over en rollelinje flyttet markøren til
				// rollemerket på neste linje og mistet endringen).
				// 22.12: OGSÅ ved docChanged må reveal-sonen (markør-linjen,
				// Obsidian-stil) og utenChips være med — ellers ble alle tokens
				// i skjul-listen etter ENDRINGER og markøren løftes ut av de
				// rå merkene på markørlinjen (manuell sletting/navigering i
				// tokens stoppet etter første tastetrykk)
				const selSkjul = (() => {
					if (!tr.docChanged) return skjul;
					const nyLen = tr.newDoc.length;
					const posNy = tr.selection ? tr.selection.main.head : 0;
					const linNy = tr.newDoc.lineAt(Math.max(0, Math.min(posNy, nyLen)));
					const lG = tr.startState.doc.lineAt(Math.min(tr.startState.selection.main.head, tekst.length));
					const soner = [{ from: Math.min(lG.from, linNy.from), to: Math.max(lG.to, linNy.to) }];
					return litHybridMerker(tr.newDoc.toString(), -1, true, soner, hybridModus, feltVerdier)
						.filter((m) => m.klasse === 'lit-skjul').map((m) => ({ from: m.from, to: m.to }));
				})();
				const gammel = tr.startState.selection.main.head;
				let endret = false;
				nyeRanges = tr.selection.ranges.map((r) => {
					const h = loeftUt(selSkjul, r.head, gammel);
					const a = r.anchor === r.head ? h : loeftUt(selSkjul, r.anchor, r.anchor);
					if (h !== r.head || a !== r.anchor) { endret = true; return { anchor: a, head: h }; }
					return { anchor: r.anchor, head: r.head };
				});
				// BEHOLD changes! Tidligere returneres kun seleksjon her, og
				// doc-endringen fra f.eks. rolle-fullføringen ble mistet.
				if (endret) return {
					changes: tr.changes,
					selection: EditorSelection.create(nyeRanges.map((x) => x.anchor === x.head ? EditorSelection.cursor(x.head) : EditorSelection.range(x.anchor, x.head)), tr.selection.mainIndex),
				};
			}
			if (!tr.docChanged) return tr;
			const endringer = [];
			tr.changes.iterChanges((fraA, tilA, _fB, _tB, insert) => endringer.push({ from: fraA, to: tilA, insert: insert.toString() }));
			const r = justerMotSkjul(tekst, endringer, skjul);
			if (!r.endret) return tr;
			const spec = { changes: r.endringer.map((c) => ({ from: c.from, to: c.to, insert: c.insert })) };
			if (tr.selection) {
				// alle ranges mapes gjennom posMap + løftes ut av skjulte.
				// NB: tr.selection har NY-doc-koordinater (Enter ved dokument-
				// slutt = gammel lengde + 1) — klem ALLE posisjoner til gammel
				// dokumentlengde før posMap/changeset-mapping, ellers kaster
				// mapPos RangeError (brukerrapport: Enter etter italic-slutt
				// ga «Position 185 is out of range for changeset of length 184»
				// og ingen ny linje).
				const gammelLeng = tr.startState.doc.length;
				const gammelPos = (p) => Math.max(0, Math.min(p, gammelLeng));
				const nyRanges = tr.selection.ranges.map((r2) => {
					let h = r.posMap.has(gammelPos(r2.head)) ? r.posMap.get(gammelPos(r2.head)) : gammelPos(r2.head);
					let a = r2.anchor === r2.head ? h : (r.posMap.has(gammelPos(r2.anchor)) ? r.posMap.get(gammelPos(r2.anchor)) : gammelPos(r2.anchor));
					const h2 = gammelPos(loeftUt(gammelPos(h), gammelPos(h)));
					const a2 = a === h ? h2 : gammelPos(loeftUt(gammelPos(a), gammelPos(a)));
					return { anchor: a2, head: h2 };
				});
				// NB: spec.selection tolkes som NY-doc-koordinater (CM6 mapper den
				// ikke gjennom changes) — map de gamle koordinatene selv, ellers
				// havner cursoren feil sted etter erstatninger (brukerrapport cm6:
				// cursor hoppet til linjen under innsatt tekst)
				if (r.endret) {
					const cs = ChangeSet.of(spec.changes, gammelLeng);
					spec.selection = EditorSelection.create(nyRanges.map((x) => { const a = cs.mapPos(x.anchor, 1); const h = cs.mapPos(x.head, 1); return a === h ? EditorSelection.cursor(h) : EditorSelection.range(a, h); }), tr.selection.mainIndex);
				} else {
					spec.selection = EditorSelection.create(nyRanges.map((x) => x.anchor === x.head ? EditorSelection.cursor(x.head) : EditorSelection.range(x.anchor, x.head)), tr.selection.mainIndex);
				}
			}
			return spec;
		});
	}
	const beskytt = lagBeskyttelse(hybrid);

	/** Chip-widget (fase 9.1): visnings-etikett parallell lit.js (fotnote/
	 *  notat/copyright/refreng-badges). Kun dekorasjon — aldri del av doc. */
	class ChipWidget extends WidgetType {
		constructor(tekst, klasse, tittel) { super(); this.t = tekst; this.k = klasse; this.ti = tittel || ''; }
		toDOM() { const s = document.createElement('span'); s.className = 'cm-chip ' + (this.k || ''); s.textContent = this.t; if (this.ti) s.title = this.ti; return s; }
		eq(o) { return o.t === this.t && o.k === this.k && o.ti === this.ti; }
		// klikk går til editoren (caret plasseres i linjen) — badget er aldri redigerbart
		ignoreEvent() { return false; }
	}
	function bygg(state, hybridModus) {
		const sel = state.selection.main;
		const tekst = state.doc.toString();
		// fase 9 → KRAV 13.12: ROLLENE har byttet plass.
		// WYSIWYG (riktekst): merkene skjules HELT — ingen cursor-reveal
		// (redigering går via verktøylinjen; caret-snap holder markøren på
		// synlig tekst, vim-off ivaretas av atomicRanges + snap).
		// HYBRID: reveal-on-cursor med nedtonede merker — konstruksjoner
		// seleksjonen berører vises rå (merker dimmet, tekst uendret stil).
		// 22.12 (brukeravklaring): HYBRID = Obsidian live-preview — alle
		// tokenene skjules (ren, stilsatt tekst), MEN på linjen markøren
		// står på vises merkene rå og nedtonet (cm-md-revealed). Chips
		// vises aldri i hybrid (utenChips). Tekst-formateringen beholdes
		// overalt (fet/kursiv/rolle-farge uansett aktiv linje).
		const linjeNaa = state.doc.lineAt(Math.min(sel.head, state.doc.length));
		// 26.12: cursor-reveal KUN i hybrid (Obsidian-modellen). WYSIWYG =
		// merkene skjules HELT (brukerkrav: deaktivert hybrid gir vanlig
		// riktekst WYSIWYG — markdown-merkene skal ikke dukke opp på
		// markørlinjen der). litHybridMerkers berorer-guard er da alltid usann.
		const reveal = hybridModus ? [{ from: linjeNaa.from, to: linjeNaa.to }] : null;
		const nm = litHybridMerker(tekst, -1, true, reveal, hybridModus, feltVerdier);
// NB: Decoration.set(arr, true) tillater overlapping; RangeSetBuilder
		// kastet for linjenivå-mark (@NOTAT/BIBELREF-linjer) + innvendige skjul
		// (try/catch tyste og klippet skjul-dekorene — derav synlige merker).
		const deko = [];
		const atom = [];
		for (const m of nm) {
			// side: -10 = badget flyter FØR (skjulte) prefikset — det bærer markøren i teksten uten å være ren tekst
			if (m.chip && m.klasse === 'lit-skjul') {
				// chip ERSTATTER skjult område (refreng-token-linjer, dynamiske
				// felt): replace MED widget — chipen flyter inline der tokenet var.
				// 26.12: continue — rangeen fikk OGSÅ en tom replace under
				// (lit-skjul-greinen under), og der tom + widget-replace overlappet
				// valgte CM6 inkonsistent (dynamiske felt-chips ble tomme i DOM)
				const w = Decoration.replace({ widget: new ChipWidget(m.chip, m.cklasse, m.tittel) }).range(m.from, m.to);
				deko.push(w); atom.push(w);
				continue;
			} else if (m.chip) {
				const w = Decoration.widget({ widget: new ChipWidget(m.chip, m.cklasse, m.tittel), side: -10 }).range(m.from);
				deko.push(w);
				// chip ut av atomic-set når linjen er revealed — ellers sperrer
				// den for å lande på første symbol (@, {) i linjestarten
				const revealert = nm.some((o) => o.klasse === 'cm-md-revealed' && o.from <= m.from && o.to > m.from);
				if (!revealert) atom.push(w);
			}
			// runde 6-oppfolging: listelinjer får hengende innrykk (lik .md-li i
			// visningen) via line-decor — rendringen matcher aktiv/inaktiv
			if (m.klasse === 'lit-liste') {
				const lin = state.doc.lineAt(Math.min(m.from, state.doc.length));
				if (lin.from === m.from) deko.push(Decoration.line({ class: 'cm-md-li' }).range(lin.from));
			}
			if (!m.klasse) continue;
			// @codemirror/view docs: replace UTEN widget skjuler rekkevidden
			// helt — uavhengig av CSS. Farge-klasser beholder mark.
			if (m.klasse === 'lit-skjul') {
				const r = Decoration.replace({}).range(m.from, m.to);
				deko.push(r); atom.push(r);
			}
			else deko.push(Decoration.mark({ class: m.klasse }).range(m.from, m.to));
		}
		return { sett: Decoration.set(deko, true), atomic: Decoration.set(atom, true) };
	}

	// ':' fanges i capture-fasen på containeren — replit-vim fanger
	// keydown i ViewPlugin-handlere, CM-keymap kommer for sent.
	let exApen = $state(false);
	const fangKolon = (e) => {
		if (e.key !== ':' || !vimAktiv) return;
		if (e.target && e.target.closest && e.target.closest('.vim-ex')) return;
		try { if (vimTilstand(view).modus === 'I') return; } catch {}
		e.preventDefault();
		e.stopImmediatePropagation();
		exApen = true;
	};
	// KRAV 13.12: zz/zt/zb (og z. / z<CR> / z-) — biblioteket setter bare
	// scrollDOM.scrollTop, men boksen vår scroller på SIDEN (#main), så det
	// virker ikke. Vi fanger z-sekvenser i capture-fasen (før vim) og scroller
	// #main så cursoren havner senter/topp/bunn i SYNLIG vindu (med luft for
	// modul-header + verktøylinje og vim-bar).
	let zVenter = false;
	const fangZ = (e) => {
		if (e.ctrlKey || e.metaKey || e.altKey || !vimAktiv) return;
		if (e.target && e.target.closest && e.target.closest('.vim-ex')) return;
		if (!zVenter) {
			if (e.key !== 'z') return;
			try { if (vimTilstand(view).modus === 'I') return; } catch { return; }
			zVenter = true;
			e.preventDefault();
			e.stopImmediatePropagation();
			return;
		}
		zVenter = false;
		try { if (vimTilstand(view).modus === 'I') return; } catch {}
		const hode = view.state.selection.main.head;
		const cr = view.coordsAtPos(hode);
		const main = document.getElementById('main');
		if (!cr || !main) return;
		const headerLuft = 100; // modul-header + fast verktøylinje
		const vh = window.innerHeight - 44; // vim-bar
		const linjeH = cr.bottom - cr.top;
		let maalY;
		if (e.key === 't' || e.key === 'Enter') maalY = headerLuft + 6;
		else if (e.key === 'b' || e.key === '-') maalY = vh - linjeH - 6;
		else if (e.key === 'z' || e.key === '.') maalY = (headerLuft + vh) / 2 - linjeH / 2;
		else return; // ukjent z-sekvens
		e.preventDefault();
		e.stopImmediatePropagation();
		// INSTANT (ikke smooth): programmatisk smooth-scroll er en no-op i
		// enkelte Chromium-bygg (verifisert), og vim zz/zt/zb er instant uansett.
		// FORTEGN: cursoren p\u00e5 cr.top skal OPP p\u00e5 skjermen til maalY \u2192
		// innholdet m\u00e5 flyttes OPP \u2192 scrollTop \u00f8kes med cr.top - maalY.
		main.scrollBy({ top: cr.top - maalY, behavior: 'auto' });
	};

	let foorsteSel = true; // første selectionSet etter montering: aldri scroll (teksten skal stå stille)
	onMount(() => {
		vert && vert.addEventListener('keydown', fangKolon, true);
		vert && vert.addEventListener('keydown', fangZ, true);
		const oppdater = EditorView.updateListener.of((u) => {
			if (u.docChanged) {
				value = u.state.doc.toString();
				// 22.12: skriver brukeren selv '|' etter et rolle-prefiks ('Prest |')
				// på linjen, lukkes rollen automatisk ({{r}}Prest |{{/r}}) — før
				// måtte menyen aksepteres manuelt, ellers ble '|' stående som rå
				// tekst uten rolle (brukerrapport: 'Prest |' ga bare sort tekst).
				// Vim normal berøres ikke (ingen docChanged på bevegelser).
				u.changes.iterChangedRanges((fra, til) => {
					const lin = u.state.doc.lineAt(Math.min(fra, u.state.doc.length));
					const t = lin.text;
					const m = t.match(/^([A-Z][A-Za-z\/]{0,8}) \|\s*$/);
					if (!m || t.startsWith('{{r}}')) return;
					if (!ROLLER_UNIKE.includes(m[1])) return;
					const v2 = u.view;
					// setTimeout (ikke rAF): rAF står i bakgrunnsfaner
					setTimeout(() => {
						try {
							if (!v2 || v2.isDestroyed) return;
							const l = v2.state.doc.lineAt(Math.min(fra, v2.state.doc.length));
							if (!/^([A-Z][A-Za-z\/]{0,8}) \|\s*$/.test(l.text)) return;
							// caret rett etter '|' inne i rammen: '{{r}}' (4) + 'Rolle |'
							const caret = l.from + 4 + Math.min(m[1].length + 2, l.text.length);
							v2.dispatch({
								changes: { from: l.from, to: l.to, insert: '{{r}}' + l.text + '{{/r}}' },
								selection: { anchor: caret },
								userEvent: 'input.rolle-auto',
							});
						} catch {}
					});
				});
			}
			const v = vimTilstand(u.view);
			if (v.modus && v.modus !== modus) modus = v.modus;
			if (v.melding !== melding) melding = v.melding;
			try { onSel && onSel({ s: u.state.selection.main.from, e: u.state.selection.main.to }); } catch {}
			// KRAV 13.12: store hopp (gg/G, nN, merker) må lande i SYNLIG
			// visning — cursoren utenfor (eller bak fast vim-bar/toolbar)
			// scrolles til midten. Ren bevegelse: ingen doc-endring, ingen
			// scrollIntoView-effekt fra selve transaksjonen. rAF unngår
			// dispatch inne i oppdateringen (og looper ikke: neste update
			// har selectionSet = false).
			if (foorsteSel) { foorsteSel = false; }
			else if (u.selectionSet && !u.docChanged && !window.__navMaal && !u.transactions.some((t) => t.effects.some((e) => e.is(EditorView.scrollIntoView)))) {
				const head = u.state.selection.main.head;
				const cr = u.view.coordsAtPos(head);
				// boksen scroller p\u00e5 SIDEN (#main), ikke internt \u2014 synlighet
				// m\u00e5les mot VINDUET med luft for modul-header + fast verkt\u00f8ylinje
				// (topp) og vim-bar (bunn)
				if (cr && (cr.top < 100 || cr.bottom > window.innerHeight - 40)) {
					const v2 = u.view;
					requestAnimationFrame(() => {
						try { if (v2 && !v2.isDestroyed) v2.dispatch({ effects: EditorView.scrollIntoView(head, { y: 'center' }) }); } catch {}
					});
				}
			}
		});
		view = new EditorView({
			doc: value,
			parent: vert,
			extensions: [
				// vim() må inn før andre keymaps (README @replit/codemirror-vim);
				// 26.12: i compartment så vim-modus-bryteren slår bindings av/på live
				vimRom.of(vimAktiv ? vim() : []),
				// VISUAL BLOCK (C-v): vim lager multi-range-utvalg (én per linje
				// i rektangelet) — CM6 klemmer dem til én range med mindre denne
				// facetten er på (applyTransaction: newSelection.asSingle()).
				EditorState.allowMultipleSelections.of(true),
				EditorView.editorAttributes.of({ class: kind === 'instr' ? 'lit-cm-instr' : '' }),
				(linjenr ? lineNumbers() : []),
				history(),
				keymap.of([...defaultKeymap, ...historyKeymap]),
				drawSelection(),
				autocompletion({ override: [litFulfor] }),
				EditorView.lineWrapping,
				merkeRom.of(merkeFeltFor(hybrid)),
				hybridRom.of([lagMerkePlugin(hybrid), beskytt]),
				// innliming av riktekst (22.12): docx/web-utklipp (text/html)
				// konverteres til markdown-lite slik at fet/kursiv/lister/hevet
				// overlever; plain tekst (også rå markdown) limes urørt
				EditorView.domEventHandlers({
					paste(hendelse, vis) {
						const cd = hendelse.clipboardData;
						if (!cd) return false;
						const html = cd.getData('text/html');
						const plain = cd.getData('text/plain');
						// ren markdown/plain: klargjorLim returnerer plain urørt,
						// da lar vi CM6 lime selv (riktig undo/flerlinjers)
						let md;
						try { md = klargjorLim(html, plain); } catch { return false; }
						if (!md || md === plain) return false;
						hendelse.preventDefault();
						vis.dispatch(vis.state.replaceSelection(md), { scrollIntoView: true, userEvent: 'input.paste' });
						return true;
					}
				}),
				EditorView.theme({
					'&': { fontFamily: "Georgia, 'Times New Roman', serif", fontSize: '14.5px', lineHeight: '1.6', background: 'transparent' },
				'.cm-scroller': { fontFamily: "Georgia, 'Times New Roman', serif" },
				'.cm-content': { fontFamily: "Georgia, 'Times New Roman', serif", padding: '4px 0', cursor: 'text', outline: 'none' },
				'.cm-editor:focus-within': { outline: 'none' },
				// CM6s base-tema setter '.cm-focused { outline: 1px dotted }' (klassen
				// kommer når editoren har fokus) — brukerens krav: ingen prikkete ramme
				'.cm-editor.cm-focused': { outline: 'none' },
				'.cm-chip': { cursor: 'default' },
				// KRAV 14.12 pkt 4: ingen puls p\u00e5 mark\u00f8ren (CM6 blinker p\u00e5
				// cursorLayer-niv\u00e5; halve blinken er usynlig mark\u00f8r)
				'&.cm-focused > .cm-scroller > .cm-cursorLayer': { animation: 'none' },
				// KRAV 14.12 pkt 5: forslagsmenyen (rollemerke osv.) i appens stil
				'.cm-tooltip.cm-tooltip-autocomplete': { background: 'var(--panel2, #f6f1e7)', border: '1px solid var(--border, #d8d0c0)', borderRadius: '8px', fontFamily: "Georgia, 'Times New Roman', serif", fontSize: '13px', overflow: 'hidden', boxShadow: '0 4px 14px rgba(60, 40, 20, 0.18)', padding: '2px' },
				'.cm-tooltip-autocomplete > ul': { fontFamily: 'inherit', maxHeight: '16em' },
				'.cm-tooltip-autocomplete > ul > li': { padding: '3px 10px', color: 'var(--text, #3a2e22)', borderRadius: '4px' },
				'.cm-tooltip-autocomplete > ul > li[aria-selected]': { background: '#c0392b', color: '#f6f1e7' },
				'.cm-completionDetail': { fontStyle: 'italic', color: '#7a6a58', fontSize: '12px' },
					// KRAV 14.12: instruksfelt/instruksledd vises i 13 px (app.css
					// .instr/.instr-lit-vis) — editoren må bruke samme størrelse,
					// ellers hopper teksten når redigeringen aktiveres
					'&.lit-cm-instr .cm-content': { color: '#c0392b', fontStyle: 'italic', fontSize: '13px' },
	
					'.lit-notat': { color: '#c0392b', fontStyle: 'italic', fontSize: '0.92em' },
					// samme font som visningen (.lit-text .role = system-sans, app.css)
				'.lit-rolle': { color: 'var(--role, #c0392b)', fontWeight: '700', fontFamily: "-apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif" },
					'.lit-bibel': { color: '#2563eb' },
					'.lit-fotnote': { color: '#7a6a58', fontStyle: 'italic' },
					'.lit-overskrift': { fontWeight: '700', fontSize: '1.15em' },
					'.lit-overskrift.md-h2': { fontSize: '1.05em' },
					'.lit-fet': { fontWeight: '700' },
					'.lit-kursiv': { fontStyle: 'italic' },
					'.lit-sup': { fontSize: 'smaller', verticalAlign: 'super' },
					'.lit-refreng': { fontStyle: 'italic' },
					'.lit-copyright': { color: 'var(--muted, #7a6a58)', fontStyle: 'italic', fontSize: '0.8em' },
					// dynamiske felt (26.12): pill med feltnavnet (hybrid-mark og chip)
					'.lit-felt': { display: 'inline-block', padding: '0 6px', borderRadius: '999px', fontSize: '0.92em', background: 'rgba(37, 99, 235, 0.10)', color: '#2563eb', cursor: 'default' },
					'.cm-chip.lit-felt': { color: '#2563eb', background: 'rgba(37, 99, 235, 0.10)', margin: '0 2px', borderRadius: '999px' },
					'.cm-md-revealed': { opacity: '0.45' },
					// listelinjer: hengende innrykk lik .md-li i visningen
					'.cm-md-li': { paddingLeft: '1.1em', textIndent: '-1.1em' },
					'.cm-chip': { display: 'inline-block', margin: '0 0 0 6px', padding: '0 6px', borderRadius: '8px', fontSize: '10.5px', lineHeight: '1.5', background: 'rgba(122, 106, 88, 0.12)', color: '#7a6a58', verticalAlign: 'baseline', userSelect: 'none' },
					'.cm-chip.lit-notat': { color: '#c0392b', background: 'rgba(192, 57, 43, 0.10)' },
					'.cm-chip.lit-bibel': { color: '#2563eb', background: 'rgba(37, 99, 235, 0.10)' },
					'.cm-gutters': { background: 'transparent', border: 'none' },
				}),
				oppdater,
			],
		});
		fangMeldinger(view);
		registrerEx(view, { lagre: () => markDirty(), avslutt: () => onAvslutt && onAvslutt(), verktoy: onVerktoy || undefined });
		// fokus umiddelbart ved (åpning): klikk på feltet gir caret uten ekstra klikk.
		// KRAV 14.12: cursoren plasseres på ordet brukeren klikket på — samme
		// skjermkoordinater mappes til doc-posisjon (visning og editor ligger
		// pikselstilt, så posAtCoords treffer riktig ord). SYNKRONT (ikke rAF):
		// rAF kan aldri fyre i bakgrunns-/headless-vinduer.
		try {
			view.contentDOM.focus({ preventScroll: true });
			if (startKlikk) {
				let pos = view.posAtCoords({ x: startKlikk.x, y: startKlikk.y });
				// KRAV 14.12 pkt 1: badger/chips (Instruks, Bibelref …) opptar
				// plass i editoren, men finnes ikke i visningen — første
				// posAtCoords kan derfor lande i/foran badgen. Iterer mot det
				// VISUELLE punktet brukeren klikket på (visning og editor ligger
				// pikselstilt, så samme skjerm-x = samme tegn).
				for (let i = 0; i < 3 && pos != null; i++) {
					let cr = null;
					try { cr = view.coordsAtPos(pos); } catch {}
					if (!cr) break;
					const dx = startKlikk.x - cr.left;
					if (Math.abs(dx) < 2) break;
					const p2 = view.posAtCoords({ x: startKlikk.x + dx, y: cr.top + 1 });
					if (p2 == null || p2 === pos) break;
					pos = p2;
				}
				if (pos != null) view.dispatch({ selection: EditorSelection.cursor(Math.max(0, Math.min(pos, view.state.doc.length))) });
			}
		} catch {}
		const klokke = setInterval(() => {
			if (!view || view.isDestroyed) return;
			const v = vimTilstand(view);
			if (v.modus !== modus) modus = v.modus;
			// meldinger ('4 lines yanked') rendres av replit som .cm-vim-message
			// (notification) — hentes fra DOM-en til vim-linjen
			let domMsg = '';
			try { const el = vert && vert.querySelector('.cm-vim-message') || document.querySelector('.cm-vim-message'); domMsg = el ? el.textContent : ''; } catch {}
			melding = v.melding || domMsg;
			if (domMsg) console.log('[klokke] melding="' + domMsg + '" vertHar=' + !!vert);		}, 200);
		return () => clearInterval(klokke);
	});
	/** Adapter-CM til redigering fra utsiden (verktøylinjen i Cm6Tekst):
	 *  les/skriv verdi og seleksjon — samme grensesnitt som Cm6Kilde sin. */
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
				view.contentDOM.focus({ preventScroll: true });
			},
			// verktøylinjen: angre/gjør igjen (CM6-historikk, vim-kompatibel)
			angre: () => { try { undo(view); view.contentDOM.focus({ preventScroll: true }); } catch {} },
			gjoerIgjen: () => { try { redo(view); view.contentDOM.focus({ preventScroll: true }); } catch {} },
			// flytende verktøylinje: viewport-koordinater for seleksjonen
			koord: () => {
				try {
					const m = view.state.selection.main;
					const a = view.coordsAtPos(Math.min(m.from, view.state.doc.length));
					const b = view.coordsAtPos(Math.min(m.to, view.state.doc.length));
					return {
						top: Math.min(a.top, b.top),
						bottom: Math.max(a.bottom, b.bottom),
						left: Math.min(a.left, b.left),
						right: Math.max(a.right, b.right),
					};
				} catch { return null; }
			},
			};
	}

	// test/konsoll-hook (22.12): eksponer view for feilsøk og automatiserte tester
	// (getter — view tildeles først når redigeringen monterer CM6)
	if (typeof window !== 'undefined') {
		try { delete window.__cmView; } catch {}
		Object.defineProperty(window, '__cmView', { get: () => view, configurable: true });
	}
	onDestroy(() => { try { vert && vert.removeEventListener('keydown', fangKolon, true);
		vert && vert.removeEventListener('keydown', fangZ, true); } catch {} try { view && !view.isDestroyed && view.destroy(); } catch {} view = null; });

	// hybrid-bryter i sanntid
	$effect(() => {
		if (view && !view.isDestroyed) view.dispatch({ effects: [
			merkeRom.reconfigure(merkeFeltFor(hybrid)),
			hybridRom.reconfigure([lagMerkePlugin(hybrid), lagBeskyttelse(hybrid)])
		] });
	});

	// eksterne verdiendringer (fyllLesning m.m.)
	$effect(() => {
		if (!view || view.isDestroyed) return;
		const naa = view.state.doc.toString();
		if ((value ?? '') !== naa) view.dispatch({ changes: { from: 0, to: naa.length, insert: value ?? '' } });
	});

	// dynamiske felt (26.12): verdi endret i Oversikten → chipene/pillene
	// gjenbygges UMIDDELBART (doc står uendret — bare verdiene bak tokenene).
	// StateEffect i stedet for compartment-reconfigure (reconfigure av
	// merkeRom/merkeFelt For levde ikke — dekorasjonene ble borte). StateField
	// update bygger ALLTID på nytt via bygg(), som leser feltVerdier-propen
	// live; effecten tvinger bare en transaksjon som fyrer update. Skriver
	// kun CM6-tilstand — ingen Svelte-loop.
	$effect(() => {
		const fv = feltVerdier;
		if (!view || view.isDestroyed) return;
		void fv;
		view.dispatch({ effects: FELT_OPPDATERING.of(null) });
	});

	// vim-modus-bryteren i Innstillinger slår bindings av/på live (26.12 —
	// før ble vim()-extensionen bakt inn ved mount og bryteren virket først
	// etter restart); VimLinje-bar er gated av {#if modus && vimAktiv}
	$effect(() => {
		const va = vimAktiv;
		if (!view || view.isDestroyed) return;
		void va;
		view.dispatch({ effects: vimRom.reconfigure(va ? vim() : []) });
	});
</script>

<!-- KRAV 13.12: myk inn-glide når redigering åpner -->
<!-- lit-cm-insert: smal markør i insert-modus (KRAV 14.12 pkt 4) -->
<div class="lit-cm {kind === 'instr' ? 'lit-cm-instr-vert' : ''} {modus === 'I' ? 'lit-cm-insert' : ''}" bind:this={vert}
></div>
{#if modus && vimAktiv}
	<VimLinje modus={modus} type={type} melding={melding} bind:apen={exApen} onKjor={(cmd) => kjorEx(view, cmd)} onLukket={() => { try { view && !view.isDestroyed && view.contentDOM.focus({ preventScroll: true }); } catch {} }} />
{/if}

<style>
	.lit-cm { flex: 1 1 auto; min-width: 0; }
	/* KRAV 14.12 pkt 2: instruksfelt skal se ELLERS LIK ut i redigering som i
	   visning — ingen ramme, ingen bakgrunn, ingen padding (teksten står
	   pikselstilt; rammen ga hopp og feil markørplassering) */
	.lit-cm-instr-vert :global(.cm-editor) {
		border: none;
		background: transparent;
		padding: 0;
	}
	/* KRAV 14.12 pkt 4: mark\u00f8ren — fet (uten puls) i normal/visual, smal og
	   synlig i insert. Fargen f\u00f8lger temaet (var(--text)) — fast m\u00f8rk brun
	   var usynlig i m\u00f8rk modus. */
	.lit-cm :global(.cm-cursor) {
		border-left-width: 2.5px;
		margin-left: -1.2px;
		border-left-color: var(--text, #3a2e22);
		/* tom linje: CM6 setter inline height 0 — mark\u00f8ren skal aldri forsvinne */
		min-height: 1.2em !important;
	}
	.lit-cm.lit-cm-insert :global(.cm-cursor) {
		border-left-width: 1.5px;
		margin-left: -0.6px;
	}
</style>
