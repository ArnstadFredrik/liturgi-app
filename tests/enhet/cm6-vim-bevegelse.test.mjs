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
	assert.equal(pos.ch, 8, 'h fra 14 → 8 (fersk kant av {{/r}}-wrapperen, ikke 13/12/… inni den skjulte)');
});

test('h fra «L |»-området hopper {{r}}-wrapperen bakover i én bevegelse', () => {
	const view = lagView(DOC);
	const pos = vimMoveByCharacters(view, { line: 0, ch: 5 }, { forward: false });
	assert.equal(pos.ch, 0, 'h fra 5 → 0 (fersk kant av {{r}}-wrapperen)');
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
