/**
 * Innliming av riktekst i CM6-editorer (LitCm).
 *
 * Lim inn sombevarer formateringen:
 *   - fra rå markdown (plain tekst): beholdes som den er (formatet er
 *     markdown-lite: **fet**, *kursiv*, ^{hevet}, '- ' lister)
 *   - fra riktekstkilder (Word/docx, nettsider, e-post): 'text/html'-
 *     greinen i utklippet konverteres til markdown-lite, så fet/kursiv/
 *     lister/hevet overlever innlimingen i stedet for å gå tapt eller
 *     dukke opp som rå HTML.
 */

// elementer som gir BLOKKER (linjeskift rundt innholdet)
const BLOKKER = new Set(['P', 'DIV', 'SECTION', 'ARTICLE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
	'UL', 'OL', 'LI', 'TABLE', 'TR', 'PRE', 'BLOCKQUOTE', 'HR']);

function renTekst(s) {
	return s.replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').trim();
}

/** Wander HTML-treet og bygg markdown-lite. `listprefiks` er innrykket
 *  for nestede lister ('', '  ', '    ' ...). */
function nodeTilMd(node, listprefiks) {
	if (node.nodeType === 3) return node.textContent.replace(/\s+/g, ' ');
	if (node.nodeType !== 1) return '';
	const tag = node.tagName;

	// usynlig docx-kliss (kun styling eller kommentarankre)
	if (tag === 'STYLE' || tag === 'SCRIPT' || tag === 'HEAD' || tag === 'O:P') return '';

	// linjeskift
	if (tag === 'BR') return '\n';
	if (tag === 'HR') return '\n\n';

	// lister
	if (tag === 'UL' || tag === 'OL') {
		const ut = [];
		let nr = 0;
		for (const li of node.children) {
			if (li.tagName !== 'LI') continue;
			nr += 1;
			const merke = tag === 'UL' ? '-' : String(nr) + '.';
			const innhold = liInner(li);
			ut.push(`${listprefiks}${merke} ${innhold}`);
			// nestede lister under dette punktet
			for (const sub of li.children) {
				if (sub.tagName === 'UL' || sub.tagName === 'OL') {
					ut.push(nodeTilMd(sub, listprefiks + '  ').trimEnd());
				}
			}
		}
		return '\n' + ut.filter(Boolean).join('\n') + '\n';
	}

	// tabeller: én rad per linje, cellene atskilt med mellomrom (formatet
	// har ingen tabellsyntaks — innholdet reddeles som linjer)
	if (tag === 'TABLE') {
		const rader = [];
		for (const tr of node.querySelectorAll('tr')) {
			const celler = [...tr.children].map((c) => renTekst(c.textContent)).filter(Boolean);
			if (celler.length) rader.push(celler.join('  '));
		}
		return '\n' + rader.join('\n') + '\n';
	}

	// overskrifter: fet blokk (ledstilen i liturgi-formatet er fet linje)
	const overskrift = /^H[1-6]$/.test(tag);

	let inn = '';
	for (const barn of node.childNodes) inn += nodeTilMd(barn, listprefiks);
	inn = inn.replace(/[ \t]+\n/g, '\n');

	// inline-formatering
	if (tag === 'B' || tag === 'STRONG' || overskrift) inn = fet(inn);
	else if (tag === 'I' || tag === 'EM' || tag === 'CITE' || tag === 'VAR') inn = kursiv(inn);
	else if (tag === 'SUP') inn = hevet(inn);
	// U/S/STRIKE/A/SPAN/Q/MARK/KBD/CODE osv.: tekst beholdes uten merking

	if (BLOKKER.has(tag)) {
		// blokker: trim og omring med linjeskift (paragraph-grense)
		const kropp = inn.trim();
		if (!kropp) return '\n';
		return `\n${kropp}\n`;
	}
	return inn;
}

/** fet-merking som tåler flerlinjers innhold (merker hver linje) */
function fet(s) {
	const kropp = s.trim();
	if (!kropp || kropp.startsWith('**')) return kropp;
	return kropp.split('\n').map((l) => (l.trim() ? `**${l.trim()}**` : l)).join('\n');
}

function kursiv(s) {
	const kropp = s.trim();
	if (!kropp) return kropp;
	return kropp.split('\n').map((l) => (l.trim() ? `*${l.trim()}*` : l)).join('\n');
}

function hevet(s) {
	const kropp = s.trim();
	if (!kropp) return kropp;
	return kropp.split('\n').map((l) => (l.trim() ? `^{${l.trim()}}` : l)).join('\n');
}

/** innholdet i en <li> uten nestede lister (de h\u00e5ndteres av forelderen) */
function liInner(li) {
	let ut = '';
	for (const barn of li.childNodes) {
		if (barn.nodeType === 1 && (barn.tagName === 'UL' || barn.tagName === 'OL')) continue;
		ut += nodeTilMd(barn, '');
	}
	return renTekst(ut);
}



/** Ser utklipps-HTMLen ut til å være riktekst (noe å konvertere)? */
export function erRikHtml(html) {
	if (!html) return false;
	return /<(?:b|strong|i|em|u|sup|h[1-6]\b|ul\b|ol\b|li\b|table\b|p\b|br\b|span[^>]*style=)/i.test(html);
}

/** Klargjør utklipp til liming: returnerer teksten som skal settes inn.
 *  - rik HTML (docx/web) konverteres til markdown-lite
 *  - plain tekst (allerede markdown eller ren tekst) returneres urørt
 *    (bare CRLF/LF-normalisering) */
export function klargjorLim(html, plain) {
	if (html && erRikHtml(html)) {
		try {
			const doc = new DOMParser().parseFromString(html, 'text/html');
			let ut = nodeTilMd(doc.body, '');
			ut = ut
				.replace(/[ \t]+$/gm, '')          // trailende mellomrom pr linje
				.replace(/\n{3,}/g, '\n\n')        // maks én tom linje
				.replace(/^\n+/, '')
				.replace(/\n+$/, '');
			if (ut.trim()) return ut;
		} catch {
			// DOMParser-feil: fall tilbake til plain
		}
	}
	return (plain ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').replace(/\n+$/, '');
}
