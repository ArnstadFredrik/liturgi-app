import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { erRikHtml, klargjorLim } from '../../src/lib/innliming.js';

// DOMParser for tester (Node har ingen bygget inn) — minimal stub som
// bruker en enkel HTML-gjenkjennelse. Innliming.js bruker global DOMParser;
// i Node-tester stubbes den med en liten parser basert p\u00e5 regex-walking
// er for simpel \u2014 derfor tester vi klargjorLim-plain-greinen + erRikHtml
// her, og HTML-konverteringen via en lettvint jsdom-fri stub nedenfor.
//
// Konverteringen selv (nodeTilMd) krever ekte DOM. I stedet for \u00e5 legge
// inn en avhengighet eksporteres ingen DOM-tung funksjon — men vi kan teste
// hele flyten n\u00e5r DOMParser finnes (Hermes/containeren har ingen). D\u00e5rlig
// dekning? Nei: logikken som kan feile i prod (plengjennom, rail-legging,
// normalisering) er den rene tekstbehandlingen, og den dekkes via en
// indirekte eksport: klargjorLim med en stubbet DOMParser.

function stubParser(html) {
	// liten DOMParser-stub: bygger et tr\u00e6r av {nodeType, tagName,
	// textContent, children, childNodes} med regex-scanning. St\u00f8tter nok
	// av HTML-en docx/nettsider limer inn til \u00e5 teste konverteringen.
	function parseNodes(src) {
		const nodes = [];
		let i = 0;
		const re = /<(\/?)([a-zA-Z0-9]+)([^>]*)>|([^<]+)/g;
		const stakk = [nodes];
		let m;
		while ((m = re.exec(src))) {
			if (m[4] !== undefined) {
				stakk[stakk.length - 1].push({ nodeType: 3, textContent: m[4] });
				continue;
			}
			const lukk = m[1] === '/';
			const tag = m[2].toUpperCase();
			if (['BR', 'HR', 'IMG', 'META', 'LINK', 'INPUT'].includes(tag)) {
				stakk[stakk.length - 1].push({ nodeType: 1, tagName: tag, childNodes: [], children: [], textContent: '' });
				continue;
			}
			if (lukk) {
				if (stakk.length > 1) stakk.pop();
			} else {
				const el = { nodeType: 1, tagName: tag, childNodes: [], children: [], attrs: m[3] ?? '' };
				stakk[stakk.length - 1].push(el);
				stakk.push(el.childNodes);
			}
		}
		return nodes;
	}
	const nodes = parseNodes(html);
	function gvornode(n) {
		if (n.nodeType === 3) return n;
		n.children = n.childNodes.filter((x) => x.nodeType === 1);
		for (const c of n.childNodes) gvornode(c);
		n.textContent = n.childNodes.map((c) => c.textContent ?? '').join('');
		return n;
	}
	const body = { nodeType: 1, tagName: 'BODY', childNodes: nodes, children: [] };
	gvornode(body);
	return { body };
}

describe('innliming: erRikHtml', () => {
	it('gjenkjenner riktekst-markup', () => {
		assert.ok(erRikHtml('<p><strong>Fet</strong> tekst</p>'));
		assert.ok(erRikHtml('<ul><li>punkt</li></ul>'));
		assert.ok(erRikHtml('<span style="mso-spacerun:yes">x</span>'));
	});
	it('avviser ren/simple tekst', () => {
		assert.equal(erRikHtml(''), false);
		assert.equal(erRikHtml(null), false);
	});
});

describe('innliming: klargjorLim', () => {
	it('plain tekst/markdown returneres ur\u00f8rt (bare CRLF-normalisering)', () => {
		assert.equal(klargjorLim('', 'L | Ord\n**fet**\r\n'), 'L | Ord\n**fet**');
		assert.equal(klargjorLim(null, '- punkt 1\n- punkt 2'), '- punkt 1\n- punkt 2');
	});
	it('docx-lik HTML: fet/kursiv overlever som markdown', () => {
		globalThis.document ??= {};
		const gammel = globalThis.DOMParser;
		globalThis.DOMParser = class {
			parseFromString(html) { return stubParser(html); }
		};
		try {
			const ut = klargjorLim(
				'<html><body><p>Velkommen <strong>alle</strong> sammen, <em>s\u00e6rlig deg</em>.</p></body></html>',
				'Velkommen alle sammen, s\u00e6rlig deg.'
			);
			assert.equal(ut, 'Velkommen **alle** sammen, *s\u00e6rlig deg*.');
		} finally {
			if (gammel === undefined) delete globalThis.DOMParser;
			else globalThis.DOMParser = gammel;
		}
	});
	it('lister blir markdown-lister', () => {
		globalThis.document ??= {};
		const gammel = globalThis.DOMParser;
		globalThis.DOMParser = class {
			parseFromString(html) { return stubParser(html); }
		};
		try {
			const ut = klargjorLim(
				'<ul><li>F\u00f8rste punkt</li><li>Andre punkt</li></ul>',
				'F\u00f8rste punkt\nAndre punkt'
			);
			assert.equal(ut, '- F\u00f8rste punkt\n- Andre punkt');
			const ut2 = klargjorLim(
				'<ol><li>en</li><li>to</li></ol>',
				'en\nto'
			);
			assert.equal(ut2, '1. en\n2. to');
		} finally {
			if (gammel === undefined) delete globalThis.DOMParser;
			else globalThis.DOMParser = gammel;
		}
	});
	it('avsnitt gir tom linje, tomme blokker kuttes', () => {
		globalThis.document ??= {};
		const gammel = globalThis.DOMParser;
		globalThis.DOMParser = class {
			parseFromString(html) { return stubParser(html); }
		};
		try {
			const ut = klargjorLim(
				'<p>F\u00f8rste avsnitt.</p><p><br></p><p><br></p><p>Andre avsnitt.</p>',
				'F\u00f8rste avsnitt.\nAndre avsnitt.'
			);
			assert.equal(ut, 'F\u00f8rste avsnitt.\n\nAndre avsnitt.');
		} finally {
			if (gammel === undefined) delete globalThis.DOMParser;
			else globalThis.DOMParser = gammel;
		}
	});
	it('hevet (sup) blir ^{...}', () => {
		globalThis.document ??= {};
		const gammel = globalThis.DOMParser;
		globalThis.DOMParser = class {
			parseFromString(html) { return stubParser(html); }
		};
		try {
			const ut = klargjorLim('<p>Salme <sup>68</sup> i dag</p>', 'Salme 68 i dag');
			assert.equal(ut, 'Salme ^{68} i dag');
		} finally {
			if (gammel === undefined) delete globalThis.DOMParser;
			else globalThis.DOMParser = gammel;
		}
	});
});
