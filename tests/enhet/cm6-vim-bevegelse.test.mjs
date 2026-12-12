// Simulerer CM6-editor-atferden headless og tester vimMoveByCharacters:
// doc med {{r}}L |{{/r}}-innpakning, fake view der moveByChar går én tegn-
// posisjon og SKIPPER atomiske områder (de skjulte wrapperne fra
// litRolleSpans) — samme semantikk som EditorView.moveByChar + atomicRanges.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EditorState, EditorSelection } from '@codemirror/state';
import { litRolleSpans } from '../../src/lib/lit-widgets.js';
import { vimMoveByCharacters } from '../../src/lib/cm6-ex.js';

/** Fake view: state.doc fra EditorState + moveByChar med atom-hopping. */
function lagView(tekst) {
	const state = EditorState.create({ doc: tekst });
	const atomiske = litRolleSpans(tekst, 0).filter((m) => m.klasse === 'lit-skjul'); // som LitCm: bare skjulte ranges er atomiske
	const atomicRanges = view => atomiske; // samme kontrakt som LitCm-pluginen
	return {
		state,
		moveByChar(start, forward) {
			// én tegnposisjon i dokumentet, med assosiert retning
			let pos = start.head + (forward ? 1 : -1);
			const bias = forward ? 1 : -1;
			// skipAtomicRanges (som @codemirror/view): pos inni et område
			// snapser til kanten i bevegelsesretningen, gjenta ved overlapp
			for (;;) {
				const inne = atomiske.find((r) => pos > r.from && pos < r.to);
				if (!inne) break;
				pos = bias < 0 ? inne.from : inne.to;
			}
			pos = Math.max(0, Math.min(tekst.length, pos));
			return EditorSelection.cursor(pos, forward ? 1 : -1);
		},
	};
}

const DOC = '{{r}}L |{{/r}}Kjære menighet.\nNåde være med dere.';
// posisjoner: 0-5 {{r}} (skjult), 5-8 'L |', 8-14 {{/r}} (skjult), 14+ tekst
// (head.ch i vim = ch på linjen; doc-koordinat = samme på linje 0)

test('l fra «{{/r}}»-starten hopper hele wrapperen i én bevegelse', () => {
	const view = lagView(DOC);
	const pos = vimMoveByCharacters(view, { line: 0, ch: 8 }, { forward: true });
	assert.equal(pos.ch, 14, 'l fra 8 (©-wrapperens start) → 14 (fersk kant), ikke 9/10/… inni den skjulte');
});

test('h fra teksten hopper hele {{/r}}-wrapperen i én bevegelse', () => {
	const view = lagView(DOC);
	const pos = vimMoveByCharacters(view, { line: 0, ch: 14 }, { forward: false });
	assert.equal(pos.ch, 7, 'h fra 14 → 7 («|» — FORBI {{/r}}: å hvile på 8 ville tegne «{»)');
});

test('h fra «L |»-området: token mot linjestart — ingen ren hvileposisjon, no-op', () => {
	const view = lagView(DOC);
	const pos = vimMoveByCharacters(view, { line: 0, ch: 5 }, { forward: false });
	assert.equal(pos.ch, 5, 'h fra 5 → 5 ({{r}} er usynlig og ligger først på linjen — ingen bevegelse)');
});

test('l fra {{r}}-wrapperens start hopper hele wrapperen fremover', () => {
	const view = lagView(DOC);
	const pos = vimMoveByCharacters(view, { line: 0, ch: 0 }, { forward: true });
	assert.equal(pos.ch, 5, 'l fra 0 → 5 (starter av «L |»-området, ikke 1/2/3/4 inni skjulten)');
});

test('repeat: 2l fra 0 lander på teksten etter begge wrapperne', () => {
	const view = lagView(DOC);
	const pos = vimMoveByCharacters(view, { line: 0, ch: 0 }, { forward: true, repeat: 2 });
	assert.equal(pos.ch, 6, "2l = to tegn-bevegelser: 0 → 5 (over {{r}}) → 6 (L-pipe området)");
});

test('h/l forlater aldri linjen', () => {
	const state = EditorState.create({ doc: 'linje1\nlinje2' });
	const view = {
		state,
		moveByChar(start, forward) {
			let pos = start.head + (forward ? 1 : -1);
			pos = Math.max(0, Math.min(state.doc.length, pos));
			return EditorSelection.cursor(pos, forward ? 1 : -1);
		},
	};
	// h på linje 2 (vim-line 1) skal stoppe på linjestart, ikke gå til linje 1
	const pos = vimMoveByCharacters(view, { line: 1, ch: 0 }, { forward: false });
	assert.equal(pos.line, 1);
	assert.equal(pos.ch, 0);
	// l på linjeslutt skal stoppe på slutt, ikke gå til neste linje
	const pos2 = vimMoveByCharacters(view, { line: 0, ch: 6 }, { forward: true });
	assert.equal(pos2.line, 0);
	assert.equal(pos2.ch, 6);
});

// ---- SYNLIGE merker (hybrid aktive linje, villfanget {{/ML}}): ingen
// atomicRanges her — bevegelsen selv må hoppe over {{…}}-tokenet. ----

/** Plain view: moveByChar ÉN tegnposisjon, ingen atom-hopping (som den
 *  ekte EditorView.moveByChar når merket ikke er i atomicRanges). */
function lagPlainView(tekst) {
	const state = EditorState.create({ doc: tekst });
	return {
		state,
		moveByChar(start, forward) {
			let pos = start.head + (forward ? 1 : -1);
			pos = Math.max(0, Math.min(tekst.length, pos));
			return EditorSelection.cursor(pos, forward ? 1 : -1);
		},
	};
}

const VILL = 'Intro {{/ML}} | Kjære menighet.';
// posisjoner: 0-5 'Intro', 6-13 '{{/ML}}', 14-16 ' | ', 16+ tekst

test('synlig {{/ML}}: l fra merkets start hopper HELE tokenet', () => {
	const view = lagPlainView(VILL);
	const pos = vimMoveByCharacters(view, { line: 0, ch: 6 }, { forward: true });
	assert.equal(pos.ch, 13, 'l fra 6 → 13 (etter }}), ikke 7/8/… inni merket');
});

test('synlig {{/ML}}: h fra teksten rett etter merket hopper HELE tokenet', () => {
	const view = lagPlainView(VILL);
	const pos = vimMoveByCharacters(view, { line: 0, ch: 13 }, { forward: false });
	assert.equal(pos.ch, 5, 'h fra 13 → 5 («o» — forbi merket; å hvile på 6 ville tegne «{»)');
});

test('bakover fra en lovlig posisjon ETTER « | »: ett tegn, ikke hopp til merket', () => {
	const view = lagPlainView(VILL);
	// 14 er første tegn av « | » — merket (6-13) er ikke der cursoren er
	const pos = vimMoveByCharacters(view, { line: 0, ch: 14 }, { forward: false });
	assert.equal(pos.ch, 13, 'h fra 14 → 13, IKKE til 6');
});

test('synlig merke: l landet INNI merket (klikk) hopper ut til slutten', () => {
	const view = lagPlainView(VILL);
	const pos = vimMoveByCharacters(view, { line: 0, ch: 9 }, { forward: true });
	assert.equal(pos.ch, 13);
});

test('synlig {{r}}…{{/r}} uten atomikk: hver bevegelse hopper tokenet', () => {
	const view = lagPlainView(DOC);
	const steg = [0];
	for (let i = 0; i < 4; i++) {
		steg.push(vimMoveByCharacters(view, { line: 0, ch: steg[steg.length - 1] }, { forward: true }).ch);
	}
	assert.deepEqual(steg, [0, 5, 6, 7, 14], '0 →(l) 5 over {{r}} → 6,7 («L |») → 14 over {{/r}}');
	const bak = vimMoveByCharacters(view, { line: 0, ch: 14 }, { forward: false });
	assert.equal(bak.ch, 7, 'h fra 14 → 7, forbi {{/r}} (8 ville tegnet «{»)');
});

test('tilgrensende tokens: {{r}}{{/r}} hoppes i ÉN bevegelse', () => {
	const view = lagPlainView('{{r}}{{/r}}Tekst');
	const pos = vimMoveByCharacters(view, { line: 0, ch: 0 }, { forward: true });
	assert.equal(pos.ch, 11, '0 → 11 (begge tokenene i én bevegelse; {{/r}} er 6 tegn)');
});
