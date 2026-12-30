
<script>
	/** Cm6Tekst — CM6-basert riktekstfelt (fase 7.1): erstatter
	 *  EditableText når app.cm6Modus er på (dev-gatet A/B-bryter).
	 *  Visning = litHtml fra lit.js (samme kilde som eksporten leser);
	 *  klikk åpner CM6-redigering via LitCm (vim, badges, liturgimerker,
	 *  hybrid når app.cm6Hybrid er på). Ferdig-knapp + auto-ferdig
	 *  (kun én åpen redigering) som i gammel modul. */
	import { tick } from 'svelte';
import { fly } from 'svelte/transition';
	import { litHtml } from '$lib/lit.js';
	import { app, markDirty } from '$lib/store.svelte.js';
	import { rolleMarkering, litHybridMerker, ryddMerketeKst, ROLLE_RE, mdRails } from '$lib/lit-widgets.js';
	import { samleFeltNavn } from '$lib/lit.js';
	import { openContextMenu } from '$lib/contextmenu.svelte.js';
	import { prompt as promptModal } from '$lib/modal.svelte.js';
	import LitCm from './LitCm.svelte';
	import Cm6Verktoy from './Cm6Verktoy.svelte';
	import { mdi } from './mdi.js';
	import { mobil } from './mobil.svelte.js';

	let { value = $bindable(''), kind = 'lit', plassholder = '[Klikk for å skrive]', startRedigering = false, visFerdig = true, hybrid = false } = $props();
	// KRAV 14.12: klikk-koordinatene fra åpningen skal styre der cursoren
	// lander i CM6 (ordet brukeren klikket på beholder markøren)
	let klikkPos = $state(null);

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
				// KRAV 19.12: tilstanden beregnes fra inline-md-span i den markerte
				// teksten — formatering som finnes i utvalget registreres alltid
				if (k.id === 'rolle') k.on = linje.startsWith('{{r}}') || ROLLE_RE.test(linje);
				else if (k.id === 'fett' || k.id === 'kursiv' || k.id === 'hevet') {
					const flagg = k.id === 'fett' ? 'fet' : k.id === 'kursiv' ? 'kursiv' : 'hevet';
					k.on = mdRails(v).some((sp) => sp[flagg] && sp.indreFra < ev && sp.indreTil > s);
				}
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
		if (!api) return;
		const v = api.ver();
		const q = api.sel();
		const s = Math.min(q.s, q.e), ev = Math.max(q.s, q.e);
		const linjeStart = v.lastIndexOf('\n', s - 1) + 1;
		const linjeSlutt0 = v.indexOf('\n', ev);
		const linjeSlutt = linjeSlutt0 === -1 ? v.length : linjeSlutt0;
		// KRAV 13.12: V-line/multi-linje-utvalg — linjekommandoer skal formatere
		// ALLE markerte linjer (tidligere: bare første linje). Prosesser linje
		// for linje med caret på hver linje (rekursivt; hver linje gir ett
		// angre-stritt).
		const FLERE_LINJE_KMD = ['liste', 'notat', 'bibelref', 'fotnote', 'overskrift', 'copyright', 'rolle'];
		const utvalgTekst = v.slice(s, ev);
		if (s !== ev && utvalgTekst.includes('\n') && FLERE_LINJE_KMD.includes(cmd)) {
			let antall = utvalgTekst.split('\n').length;
			if (v[ev - 1] === '\n') antall -= 1; // linewise-slutt på neste linjes start
			let pos = linjeStart;
			for (let i = 0; i < antall; i++) {
				const v2 = api.ver();
				if (pos >= v2.length) break;
				api.settSel(pos, pos);
				verktoy(cmd);
				const v3 = api.ver();
				const nl = v3.indexOf('\n', pos);
				if (nl === -1) break;
				pos = nl + 1;
			}
			return;
		}
		const linje = v.slice(linjeStart, linjeSlutt);
		let ny = v, nySel = { s, ev };
		if (cmd === 'fett' || cmd === 'kursiv' || cmd === 'hevet') {
			const md = cmd === 'hevet' ? '^{' : cmd === 'fett' ? '**' : '*';
			const sluttMd = cmd === 'hevet' ? '}' : md;
			// CM6-seleksjonen kan lande I/ETTER skjulte områder ({{r}}, prefiks,
			// linjeslutt-mapping) — clamp: s fremover ut, ev bakover ut
			const skjulR = litHybridMerker(v, -1, true).filter((m) => m.klasse === 'lit-skjul').map((m) => ({ from: m.from, to: m.to }));
			const utAv = (pos, frem) => {
				for (let g = 0; g < 8; g++) {
					const m = skjulR.find((r2) => pos > r2.from && pos < r2.to);
					if (!m) break;
					pos = frem ? m.to : m.from;
				}
				return pos;
			};
			const s2 = utAv(s, true), ev2 = utAv(ev, false);
			// KRAV 19.12: span-basert toggle — formateringen i den markerte
			// teksten beregnes fra inline-md-span (samme syntaks/prioritet som
			// lit.js mdInline via mdRails), og fjern/legg-tegnet jobber mot de
			// span-ene i stedet for mot rå rail-strenger ved utvalget.
			const spans = mdRails(v).filter((sp) => sp.type === md);
			const treff = spans.filter((sp) => sp.indreFra < ev2 && sp.indreTil > s2);
			if (treff.length) {
				// FJERN: full dekking → railsene borte; delvis skjæring → span-et
				// splittes, slik at annen tekst i samme span beholder formateringen
				const edits = [];
				for (const sp of treff) {
					const kf = Math.max(sp.indreFra, s2), kt = Math.min(sp.indreTil, ev2);
					const indre = v.slice(sp.indreFra, sp.indreTil);
					const lKf = kf - sp.indreFra, lKt = kt - sp.indreFra;
					let res = '';
					if (lKf > 0) res += md + indre.slice(0, lKf) + sluttMd;
					const midtStart = res.length;
					res += indre.slice(lKf, lKt);
					const midtLen = res.length - midtStart;
					if (lKt < indre.length) res += md + indre.slice(lKt) + sluttMd;
					edits.push({ pos: sp.fra, del: sp.til - sp.fra, ins: res, midtStart, midtLen });
				}
				edits.sort((x, y) => x.pos - y.pos);
				let ny2 = v;
				for (const e of [...edits].reverse()) ny2 = ny2.slice(0, e.pos) + e.ins + ny2.slice(e.pos + e.del);
				ny = ny2;
				// ny seleksjon = unionen av skjæringsinnholdet (midt-brikkene i
				// hver edit) — railsene rundt skal ikke være med i markeringen
				let selS = null, selE = null, cum = 0;
				for (const e of edits) {
					const a = e.pos + cum + e.midtStart, b = a + e.midtLen;
					if (selS == null || a < selS) selS = a;
					if (selE == null || b > selE) selE = b;
					cum += e.ins.length - e.del;
				}
				nySel = selS != null && selE > selS ? { s: selS, ev: selE } : { s, ev };
			} else {
				// LEGG TIL: per linje med klemming mot skjulte wrappers (som før),
				// pluss FUSJON med same-type span-et som står inntil segmentet —
				// ellers ville en ny rail rett mot en gammel gitt '**' (= fet)
				const LS = v.lastIndexOf('\n', s2 - 1) + 1;
				const LE0 = v.indexOf('\n', ev2);
				const LE = LE0 === -1 ? v.length : LE0;
				const linjer = v.slice(LS, LE).split('\n');
				let off = LS;
				const nyLinjer = [];
				let mdSel = null; // seleksjon etter endring: det MARKERTE innholdet
				for (const l of linjer) {
					const a = off, b = off + l.length;
					off = b + 1; // '\n'
					if (l.trim() === '' || b <= s2 || a >= ev2) { nyLinjer.push(l); continue; }
					let fra = Math.max(a, s2), til = Math.min(b, ev2);
					// md skal ligge INNENFOR skjulte wrappers: fra på/inni et skjul →
					// etter det; til på/inni et skjul → før det (til == skjul-slutt =
					// linjeslutt som er wrapper-slutt — md før {{/r}}, ellers rå *)
					for (let g = 0; g < 8; g++) {
						const m = skjulR.find((r2) => fra >= r2.from && fra < r2.to && !v.slice(r2.from, r2.to).startsWith('{{/'));
						if (!m) break;
						fra = m.to;
					}
					for (let g = 0; g < 8; g++) {
						const m = skjulR.find((r2) => til > r2.from && til <= r2.to && v.slice(r2.from, r2.to).startsWith('{{/'));
						if (!m) break;
						til = m.from;
					}
					fra = Math.max(fra, a); til = Math.min(til, b);
					// md-rails må ikke splitte en {{r}}…{{/r}}-wrapper (brukerrapport cm6:
					// {{r}}M |{{/r}} Menighetssvar med hel linje valgt ga {{r}}*M |{{/r}} …*).
					// Segmentet dekker wrapperen helt → md inni; starter inni men går
					// forbi lukket → md etter wrapperen; slutter inni → md inni.
					const finnWrapper = (pos) => {
						for (const w2 of skjulR) {
							if (v.slice(w2.from, w2.to).startsWith('{{/')) continue;
							const l2 = skjulR.find((r3) => r3.from >= w2.to && v.slice(r3.from, r3.to).startsWith('{{/'));
							if (l2 && pos >= w2.from && pos <= l2.to) return { a: w2, l: l2 };
						}
						return null;
					};
					const wFra = finnWrapper(fra);
					if (wFra && til > wFra.l.from) {
						if (fra <= wFra.a.from) { fra = wFra.a.to; til = Math.min(til, wFra.l.from); }
						else fra = wFra.l.to;
					} else if (!wFra) {
						const wTil = finnWrapper(til);
						if (wTil && fra < wTil.a.from && til >= wTil.a.to) { fra = wTil.a.to; til = Math.min(til, wTil.l.from); }
					}
					if (fra >= til) { nyLinjer.push(l); continue; }
					// FUSJON: same-type span inntil segmentet → utvid den i stedet
					// for å sette en ny rail mot den (rail-mot-rail = '**' = fet)
					const naboVenstre = spans.find((sp) => sp.til === fra);
					if (naboVenstre) {
						// flytt closing-railen til etter segmentet
						nyLinjer.push(l.slice(0, naboVenstre.indreTil - a) + l.slice(naboVenstre.til - a, til - a) + sluttMd + l.slice(til - a, b));
						if (mdSel == null) mdSel = { s: naboVenstre.indreFra, ev: til - (naboVenstre.til - naboVenstre.indreTil) };
						continue;
					}
					const naboHoyre = spans.find((sp) => sp.fra === til);
					if (naboHoyre) {
						// flytt åpningsrailen til før segmentet
						nyLinjer.push(l.slice(0, fra - a) + md + l.slice(naboHoyre.fra + md.length - a, b));
						if (mdSel == null) mdSel = { s: fra, ev: naboHoyre.indreTil };
						continue;
					}
					nyLinjer.push(v.slice(a, fra) + md + v.slice(fra, til) + sluttMd + v.slice(til, b));
					if (mdSel == null) mdSel = { s: fra + md.length, ev: til + md.length };
				}
				const nyBlokk = nyLinjer.join('\n');
				ny = v.slice(0, LS) + nyBlokk + v.slice(LE);
				// KRAV 14.12 pkt 3: behold markeringen på det formaterte innholdet
				// (ikke hele linjen) — da er neste cmd+i/cmd+b en ny toggle
				nySel = mdSel != null ? mdSel : { s, ev };
			}
		} else if (cmd === 'liste') {
			// punktliste ('- tekst'): prefiks-toggle overtar gamle prefikser.
			// NB: denne greinen var feilmerket 'rolle' — den skygget den ekte
			// rolle-greinen under (rolleMarkering), så markering + rolle-knapp
			// ga et listepunkt i stedet for rolle.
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
		} else if (cmd === 'felt') {
			aapneFeltVelger();
			return;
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

	// dynamiske felt (26.12): sett inn {{felt:navn}} ved markøren — valg av
	// eksisterende felt (samlet fra dokumentet) eller nytt felt via prompt
	const feltNavne = $derived.by(() => {
		const navne = samleFeltNavn(app.current?.sections);
		for (const k of Object.keys(app.current?.dynamiske ?? {})) if (!navne.includes(k)) navne.push(k);
		return navne;
	});
	function settInnFelt(navn) {
		// hent FERSK cmApi (komponent-api-en er bare en placeholder til LitCm
		// monterer — verktoy() bruker samme mønster; placeholderen mangler
		// ver/sel/koord og ga 'koord is not a function')
		const api = cm6ref && cm6ref.cmApi ? cm6ref.cmApi() : null;
		if (!api) return;
		const ren = navn.trim().replace(/[{}|]/g, '');
		if (!ren) return;
		const v = api.ver();
		const q = api.sel();
		const fra = Math.min(q.s, q.e), til = Math.max(q.s, q.e);
		const token = '{{felt:' + ren + '}}';
		api.settVer(v.slice(0, fra) + token + v.slice(til));
		const c = fra + token.length;
		api.settSel(c, c);
		markDirty();
	}
	function aapneFeltVelger() {
		const api = cm6ref && cm6ref.cmApi ? cm6ref.cmApi() : null;
		if (!api) return;
		const k = api.koord();
		const x = k?.left ?? 120, y = (k?.bottom ?? 120) + 6;
		const items = feltNavne.map((n) => ({ label: n, action: () => settInnFelt(n) }));
		if (items.length) items.push('sep');
		items.push({ label: 'Nytt felt …', action: () => promptModal('Nytt dynamisk felt', 'Navn på feltet', (navn) => settInnFelt(navn ?? '')) });
		openContextMenu(x, y, items);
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
		{ id: 'felt', on: false, ikon: mdi('code-tags', 15), tittel: 'Dynamisk felt ({{felt:navn}} — fylles fra dokumentets verdier i eksporten)', handling: () => verktoy('felt') },
		{ id: 'angre', on: false, ikon: mdi('undo', 15), tittel: 'Angre', handling: () => verktoy('angre') },
		{ id: 'gjoerIgjen', on: false, ikon: mdi('redo', 15), tittel: 'Gjør igjen', handling: () => verktoy('gjoerIgjen') },
		{ id: 'rydd', on: false, ikon: mdi('format-list-checks', 15), tittel: 'Rydd markører (enslige * / ** / ^{ og ødelagte {{r}}-wrappers)', handling: aapneRydd },
	]);

	// Rydd markører (plan §5): knappen vises KUN når det finnes enslige
	// merker i teksten; aldri automatisk rydding — dialog med per-funn valg.
	let ryddFunn = $state(null);
	const ryddTilgjengelig = $derived(rediger && ryddMerketeKst(value).length > 0);
	const visKnapper = $derived(ryddTilgjengelig || ryddFunn ? knapper : knapper.filter((k) => k.id !== 'rydd'));
	function aapneRydd() {
		ryddFunn = ryddMerketeKst(value).map((f) => ({ ...f, valgt: true }));
	}
	function utfoerRydd() {
		const valgte = ryddFunn.filter((f) => f.valgt).sort((a, b) => b.fra - a.fra);
		if (valgte.length) {
			let v = value;
			for (const f of valgte) v = v.slice(0, f.fra) + v.slice(f.til);
			const nySel = Math.min(...valgte.map((f) => f.fra));
			api.settVer(v);
			api.settSel(nySel, nySel);
			markDirty();
		}
		ryddFunn = null;
	}

	function done() {
		rediger = false;
		api.__gone = false;
		markDirty();
	}
	api.done = done;

	// Mobil-plan M4: signaliser fullscreen-tilstanden (FAB på +page skjules)
	// og lås bakgrunnsscrollen mens feltet er åpent.
	$effect(() => {
		if (!fullskjerm) return;
		app.fullskjermRedigering = true;
		const prev = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		return () => {
			app.fullskjermRedigering = false;
			document.body.style.overflow = prev;
		};
	});

	// KRAV 13.12 (nr 2): fast eller flytende verktøylinje (appinnstilling).
	// Fast: verktøylinjen i toppen av boksen, sticky (aldri ut av vinduet).
	// Flytende: ingen topp-linje — verktøylinjen dukker opp ved siden av
	// markert tekst (posisjon fra cmApi().koord(), relativ til boksen).
	const flytende = $derived(app.cm6VerktoyFlytende);
	// Mobil-plan M4 (fase E): på mobil åpner klikk-til-rediger et
	// FULLSCREEN-felt (boksen fixed over alt) med inline-hode og Ferdig.
	// Flytende verktøylinje tvinges av → fast (sticky under hodet), siden
	// flyt-koordinatene og Ferdig-floaten forutsetter inline-layout.
	const fullskjerm = $derived(rediger && mobil.er);
	const flytendeVis = $derived(flytende && !fullskjerm);
	let vert = $state(null);
	let flytPos = $state(null);
	let flytSide = $state('over'); // 'over' | 'under' — snus hvis kortet treffer utvalget
	const harUtvalg = $derived(selInfo.s !== selInfo.e);
	// KRAV 13.12 (runde 6): FAST verktøylinje er sticky — fixed overlay som
	// ligger rett over boksen, og kleber under modul-headeren (~54 px) når
	// boksen scroller opp. Teksten står stille (ingen reflow) hele veien.
	let fastPos = $state(null);
	function oppdaterFastPos() {
		if (flytendeVis || !rediger || !vert) { fastPos = null; return; }
		if (fullskjerm) {
			// runde 6-oppfolging: i fullscreen ligger verktøylinjen I FLYTEN
			// rett under inline-hodet (sticky CSS) — ikke som fast overlay
			// over teksten.
			fastPos = null;
			return;
		}
		try {
			const boks = vert.getBoundingClientRect();
			// tett luft: mål kortets faktiske høyde når det finnes (8 px luft),
			// ellers 58 px estimat før første måling
			const kort = vert.querySelector('.cmt-fastsone');
			const luft = kort ? kort.offsetHeight + 8 : 58;
			// M4: i fullscreen kleber verktøylinjen under inline-hodet (hode
			// ≈ 63 px med 44 px Ferdig-knapp) i stedet for modul-headerens 56
			// 22.12 (brukerrapport): Ferdig i fastsonen forsvant bak modul-headeren
			// — minTop leses fra faktisk --nav-h (to-linjers header > 56 px)
			const navH = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 56;
			const minTop = fullskjerm ? Math.max(72, navH + 8) : navH + 4;
			const top = Math.max(boks.top - luft, minTop); // aldri over modul-headeren/hodet
			fastPos = { top, left: boks.left, width: boks.width };
		} catch { fastPos = null; }
	}
	function korrigerFastPos() {
		// etter første render: kortet finnes nå — mål og stram til
		try {
			if (flytendeVis || !rediger || !vert || !vert.querySelector('.cmt-fastsone')) return;
			oppdaterFastPos();
		} catch {}
	}
	$effect(() => {
		if (!rediger || flytendeVis) return;
		oppdaterFastPos();
		requestAnimationFrame(korrigerFastPos);
		const main = document.getElementById('main');
		main && main.addEventListener('scroll', oppdaterFastPos, { passive: true });
		window.addEventListener('resize', oppdaterFastPos);
		return () => {
			main && main.removeEventListener('scroll', oppdaterFastPos);
			window.removeEventListener('resize', oppdaterFastPos);
		};
	});
	function oppdaterFlytPos() {
		if (!flytende || !harUtvalg || !vert) { flytPos = null; return; }
		try {
			const api2 = cm6ref && cm6ref.cmApi ? cm6ref.cmApi() : null;
			const k = api2 && api2.koord ? api2.koord() : null;
			if (!k) { flytPos = null; return; }
			const boks = vert.getBoundingClientRect();
			// KRAV 13.12 (nr 1 + runde 5 nr 4): verktøylinjen må ALDRI ligge
			// oppå den markerte teksten. Kort-høyden måles fra DOM-et når det
			// finnes; siden ('over'/'under') velges av intersect-sjekken i
			// effecten under (måling etter render).
			const kortet = vert.querySelector('.cmt-flyt');
			const KH = kortet ? kortet.offsetHeight + 12 : 62;
			// 22.12 (brukerrapport): Ferdig i kortets høyre kant havnet utenfor
			// leddrammen — clamp mot kortets EKTE målte bredde, ikke antatt 260
			const kortW = kortet ? kortet.offsetWidth : 260;
			const selTop = k.top - boks.top, selBunn = k.bottom - boks.top;
			const top = flytSide === 'under' ? selBunn + 12 : selTop - KH;
			const left = Math.max(0, Math.min(k.left - boks.left, Math.max(0, boks.width - kortW - 8)));
			flytPos = { top, left };
		} catch { flytPos = null; }
	}
	function korrigerFlytPos() {
		// etter render: mål kortet og utvalgsrect-en — rekalkuler posisjonen
		// (kortets ekte bredde/høyde finnes først nå), og bytt side hvis
		// kortet berører utvalget (én vei: over → under)
		try {
			if (!flytende || !harUtvalg || !vert) return;
			const kortet = vert.querySelector('.cmt-flyt');
			const api2 = cm6ref && cm6ref.cmApi ? cm6ref.cmApi() : null;
			const k = api2 && api2.koord ? api2.koord() : null;
			if (!kortet || !k) return;
			const kr = kortet.getBoundingClientRect();
			if (flytSide === 'over' && !(kr.bottom < k.top - 2 || kr.top > k.bottom + 2)) {
				flytSide = 'under';
			}
			oppdaterFlytPos();
		} catch {}
	}
	$effect(() => {
		// reager på utvalgsendringer og modusbytter
		void selInfo.s; void selInfo.e; void flytende; void rediger;
		oppdaterFlytPos();
		requestAnimationFrame(korrigerFlytPos);
	});
</script>

<!-- KRAV 13.12 (nr 3): SAMME element gjenbrukes for visning OG redigering —
     ingen ny ramme/ny padding ved aktiv/deaktiv, teksten står helt stille -->
	<!-- svelte-ignore a11y_no_static_element_interactions --><!-- klikk-vert for HELE leddet (starter redigering); tastaturbrukere kommer inn via Tab-innholdet og redigeringsfeltets egen fokus-håndtering -->
<div class="{cls} cmt-boks" class:redigerer={rediger} class:fullskjerm={fullskjerm}
	bind:this={vert}
	onclick={(e) => { if (!rediger) { klikkPos = { x: e.clientX, y: e.clientY }; start(); } }}
	onkeydown={(e) => {
		if (!rediger) return;
		// Mobil-plan M4: Escape lukker fullscreen-feltet (samme effekt som Ferdig)
		if (fullskjerm && e.key === 'Escape') { e.preventDefault(); done(); return; }
		// snarveier (fase 9.3): mod+B / mod+I
		if ((e.metaKey || e.ctrlKey) && !e.shiftKey && (e.key === 'b' || e.key === 'i')) {
			e.preventDefault();
			verktoy(e.key === 'b' ? 'fett' : 'kursiv');
		}
	}}
>
	{#if fullskjerm}
		<!-- Inline-hode med Ferdig (M4): alltid synlig øverst i feltet —
		     verktøylinjens faste sone kleber under det (min-top 56 px). -->
		<div class="cmt-fs-hode">
			<span class="cmt-fs-tittel">Redigerer {kind === 'instr' ? 'instruks' : kind === 'etikett' ? 'etikett' : 'ledd'}</span>
			<!-- Lukkekontroll ALLTID når fullscreen — også for visFerdig={false}-felt
			     (Forberedelse-notat, Bibliotek-skjema, Modal): startRedigering-feltene
			     går umiddelbart i fullscreen på mobil, og uten en knapp her er Escape
			     eneste vei ut — utilgjengelig på soft-tastatur. -->
			{#if visFerdig}
				<button class="cmt-fs-ferdig" title="Ferdig (lukk redigering)" onclick={(e) => { e.stopPropagation(); done(); }}>Ferdig</button>
			{:else}
				<button class="cmt-fs-ferdig" title="Lukk redigering" aria-label="Lukk redigering" onclick={(e) => { e.stopPropagation(); done(); }}>{@html mdi('close', 15)}</button>
			{/if}
		</div>
	{/if}
	{#if rediger}
		{#if !hybrid && !flytendeVis}
			<!-- FAST (krav 5): verktøylinjen ligger OVER/UTENFOR teksten som
			     redigeres (absolutt overlay over boksen) og glir inn/ut —
			     teksten står på nøyaktig samme sted, ingen reflow -->
			<div class="cmt-fastsone" style={fastPos ? `top:${fastPos.top}px; left:${fastPos.left}px; width:${fastPos.width}px;` : ''} transition:fly={{ y: 12, duration: 150 }}>
				<!-- fullscreen: full verktøylinje i hodet, ingen Ferdig-kopi
					(hodet har allerede Ferdig) -->
				<Cm6Verktoy knapper={visKnapper} full={fullskjerm} ferdig={fullskjerm ? null : (visFerdig ? done : null)} />
			</div>
		{/if}
		{#if !hybrid && flytendeVis}
			<!-- KRAV 13.12 (nr 3): Ferdig må være tilgjengelig også når verktøylinjen
			     er flytende og ikke vises (ingen utvalg) — fast pil opp i hjørnet -->
			{#if visFerdig}
				<div class="cmt-ferdig-float" transition:fly={{ y: 12, duration: 150 }}>
					<button class="cmt-ferdig-runder" title="Ferdig (lukk redigering)" onclick={(e) => { e.stopPropagation(); done(); }}>{@html mdi('check', 15)}</button>
				</div>
			{/if}
			{#if harUtvalg && flytPos}
				<!-- FLYTENDE: ingen topp-linje — verktøylinjen ved siden av markert tekst -->
				<div class="cmt-flyt" style="top:{flytPos.top}px; left:{flytPos.left}px;" transition:fly={{ y: 12, duration: 150 }}>
					<Cm6Verktoy knapper={visKnapper} flyt={true} />
				</div>
			{/if}
		{/if}
		{#if ryddFunn}
			<!-- svelte-ignore a11y_click_events_have_key_events --><!-- onclick er bare boblestans for dialogens innhold, ikke en interaksjon -->
			<div class="cmt-rydd" role="dialog" tabindex="-1" aria-label="Rydd markører" onclick={(e) => e.stopPropagation()}>
				<div class="cmt-rydd-tittel">Rydd markører — {ryddFunn.length} funn</div>
				{#each ryddFunn as f (f.fra)}
					<label class="cmt-rydd-rad">
						<input type="checkbox" bind:checked={f.valgt} />
						<code>{f.txt}</code>
						<span>{f.type}</span>
					</label>
				{/each}
				<div class="cmt-rydd-knapper">
					<button class="primary" onclick={utfoerRydd}>Rydd valgte</button>
					<button onclick={() => (ryddFunn = null)}>Avbryt</button>
				</div>
			</div>
		{/if}
		<LitCm
		bind:this={cm6ref}
		bind:value={value}
		kind={kind}
		hybrid={hybrid}
		vimAktiv={app.vimAktiv}
		type={hybrid ? 'hybrid' : 'wysiwyg'}
		startKlikk={fullskjerm ? null : klikkPos}
		onAvslutt={done}
		onSel={taImotSel}
		onVerktoy={(cmd) => cmd === 'rydd' ? aapneRydd() : verktoy(cmd)}
		feltVerdier={app.current?.dynamiske ?? null}
	/>
	{:else}
		<!-- KRAV 13.12: myk inn-glide når redigering lukkes.
			OBS: ingen whitespace rundt .cmt-visinnhold — .lit-text er
			pre-wrap, og whitespace-tekstnoder her ga én tom linje i
			visningen som forsvant i CM6 (teksten flyttet seg ved aktiv
			redigering -> feil valg av ord). -->
		<div class="cmt-visinnhold">{#if value}{#if kind === 'etikett'}{@html value}{:else}{@html litHtml(value, app.current?.dynamiske)}{/if}{:else}<span class="et-empty">{plassholder}</span>{/if}</div>
	{/if}
</div>

<style>
	/* KRAV 13.12 (nr 3+4): én boks for visning og redigering, INGEN ny ramme
	   (kanten forblir transparent i begge tilstander) — teksten står stille */
	.cmt-boks {
		border: 1px solid transparent;
		border-radius: 8px;
		padding: 4px 8px;
		background: transparent;
		font-family: Georgia, serif;
		position: relative;
		/* flex-column: whitespace-only tekstnoder (Svelte-malens linjeskift)
		   ignoreres av flex — de ga tomme linjer i visningen (pre-wrap) som
		   forsvant i CM6, så teksten hoppet ved aktiv redigering */
		display: flex;
		flex-direction: column;
		align-items: stretch;
	}
	/* editor-innholdet skal fylle likt: CM6s egen vertikal-luft nullstilles
	   (boksen har allerede sin luft); .cm-line har 6px venstre-padding i CM6
	   som displayet ikke har — begge nullstilles mot .lit-text-metrikken */
	/* KRAV 13.12: whitespace-tekstnoder fra malen mellom de fixed elementene
	   og editoren rendres som TOMME LINJER under .lit-text pre-wrap og flytter
	   teksten én linjehøyde ned ved montering av cm6 — normaliser i rediger-
	   ing (CM6 setter egen white-space på .cm-content; visningen urørt) */
	.cmt-boks.redigerer { white-space: normal; }
	/* fjerne dotted focus-ring rundt aktiv editor (Chromium/macOS tegner den
	   på det fokuserte contenteditable-elementet) */
	.cmt-boks:focus-within { outline: none; }
	.cmt-boks :global(.cm-content) { padding: 0; outline: none; }
	.cmt-boks :global(.cm-editor.cm-focused) { outline: none; }
	.cmt-boks :global(.cm-line) { padding: 0; }
	/* KRAV 13.12 (nr 5): FAST — verktøylinjen ligger over/utenfor teksten
	   (absolutt overlay over boksen) og glir inn; teksten står stille */
	.cmt-fastsone {
		position: fixed;
		z-index: 20;
	}
	/* runde 6-oppfolging: i fullscreen ligger verktøylinjen I FLYTEN under
	   hodet (sticky i bokens scroll) — aldri som overlay over teksten */
	.cmt-boks.fullskjerm .cmt-fastsone {
		/* i flyten rett under hodet og ruller MED teksten (ikke sticky — da
		   henger den over teksten ved scrolling) */
		position: static;
		margin-top: 6px;
		left: 0;
		width: auto;
		z-index: 6;
	}
	.cmt-fastsone :global(.cmt-verktoey) {
		position: static;
		top: auto;
		border: 1px solid var(--border);
		border-radius: 8px;
		box-shadow: 0 3px 12px rgba(0, 0, 0, 0.14);
	}
	/* KRAV 13.12 (nr 2): flytende verktøylinje posisjonert i boksen */
	.cmt-flyt {
		position: absolute;
		z-index: 20;
		max-width: 100%;
	}
	/* KRAV 13.12 (nr 3): Ferdig alltid tilgjengelig i flytende modus */
	.cmt-ferdig-float {
		position: absolute;
		top: -50px;
		right: 0;
		z-index: 20;
	}
	/* samme farge/stil som verktøylinjens Ferdig (den er component-scoped i
	   Cm6Verktoy og treffer ikke denne knappen) */
	.cmt-ferdig-runder {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border: 1px solid #c0392b;
		background: #c0392b;
		color: #fff;
		border-radius: 6px;
		padding: 4px 9px;
		font-size: 12px;
		font-weight: 700;
		cursor: pointer;
	}
	.cmt-ferdig-runder:hover { background: #a93226; }
	/* KRAV 13.12 (nr 1): linjeHØYDE lik visningen (.lit-text 1,6) — CM6s
	   base-mål (18,2 px) overskriver ellers arven fra tema-roten */
	.cmt-boks :global(.cm-content) { line-height: 1.6; }
	.cmt-boks :global(.cm-line) { line-height: 1.6; }
	/* Mobil-plan M4 (fase E): fullscreen-redigeringsfeltet på mobil — boksen
	   fastsettes over alt innhold (over FAB 58 og drawer-skrim 55/60/65),
	   med inline-hode (sticky) og Ferdig. Bakgrunnsscrollen låses i effecten. */
	.cmt-boks.fullskjerm {
		position: fixed;
		inset: 0;
		z-index: 70;
		border: none;
		border-radius: 0;
		background: var(--panel, #fff);
		padding: 0 14px calc(18px + env(safe-area-inset-bottom));
		overflow-y: auto;
		-webkit-overflow-scrolling: touch;
	}
	.cmt-fs-hode {
		position: sticky;
		top: 0;
		z-index: 5;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		margin: 0 -14px;
		padding: 10px 14px 8px;
		background: var(--panel, #fff);
		border-bottom: 1px solid var(--border);
	}
	.cmt-fs-tittel {
		font-size: 13px;
		font-weight: 700;
		color: var(--muted-foreground, var(--muted));
	}
	.cmt-fs-ferdig {
		min-width: 64px;
		min-height: 44px; /* min trykkflate (mobil-plan) */
		border: 1px solid #c0392b;
		background: #c0392b;
		color: #fff;
		border-radius: 8px;
		padding: 6px 14px;
		font-size: 13px;
		font-weight: 700;
		cursor: pointer;
	}
	.cmt-fs-ferdig:active { background: #a93226; }
	/* KRAV 14.12: visningsinnholdet samme linjehøyde som .cm-line — ellers
	   hopper flerlinjede instr-felt (visning arvet normal ~1,2) */
	.cmt-visinnhold { line-height: 1.6; }
	.cmt-rydd {
		border: 1px solid var(--border);
		border-radius: 8px;
		padding: 8px 10px;
		margin: 6px 0;
		background: var(--panel2, #fff);
		font-family: Georgia, serif;
	}
	.cmt-rydd-tittel { font-weight: 700; margin-bottom: 4px; }
	.cmt-rydd-rad { display: flex; gap: 6px; align-items: center; font-size: 12.5px; }
	.cmt-rydd-rad code { background: rgba(192, 57, 43, 0.08); padding: 0 4px; border-radius: 4px; }
	.cmt-rydd-knapper { display: flex; gap: 8px; justify-content: flex-end; margin-top: 6px; }
</style>
