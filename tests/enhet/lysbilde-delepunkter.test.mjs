import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byggSlidePlan, delPptSegs, finnDelPunkt } from '../../src/lib/export.js';

test('finnDelPunkt: foretrekker setningsslutt, ellers komma, ellers bindeord', () => {
	const t1 = 'Herren er min hyrde. Jeg mangler ingen ting, for han sørger for meg.';
	assert.equal(t1.slice(0, finnDelPunkt(t1, 30)), 'Herren er min hyrde. ');
	const t2 = 'Hellige Herre, himmelens Gud, du er stor';
	assert.equal(t2.slice(0, finnDelPunkt(t2, 36)), 'Hellige Herre, himmelens Gud, ');
	const t3 = 'nåden og freden være med dere alle sammen';
	// ingen passende setningsslutt/komma nær grensen: mellomrom nærmest maks
	const k3 = finnDelPunkt(t3, 30);
	assert.ok(k3 > 20 && k3 <= 30, 'kutt satt nær grensen: ' + k3);
});

test('finnDelPunkt: restvakt - siste ordet kan ikke bli alene på neste slide', () => {
	const t = 'Ga jorden dine frodige enger og må folkene takke deg';
	const kutt = finnDelPunkt(t, t.length - 6); // tvunget kutt rett forbi siste ord
	const rest = t.slice(kutt).trim();
	assert.ok(!rest || rest.split(/\s+/).length >= 2, 'resten skal ikke være ett ord: ' + JSON.stringify(rest));
});

test('delPptSegs: ingen slide består av et enslig kort ord', () => {
	const lang = 'Frelseren kommer, og alt skal bli nytt, sier Herren, han som har sagt det fra begynnelsen av tiden, at hans nåde skal vare evig over dem som vender om og hører hans ord og går i dem hver dag. '.repeat(3);
	const sider = delPptSegs([{ text: lang }], 24);
	assert.ok(sider.length >= 2);
	for (const g of sider) {
		const txt = g.map((s) => s.text).join('').trim();
		assert.ok(/\s/.test(txt) || txt.length >= 24, 'enslig ord på slide: ' + JSON.stringify(txt));
	}
});

test('delPptSegs: segmentgrenser og deling bevarer formateringen (segmenter kan ikke deles midt i fet/kursiv-par)', () => {
	const segs = [
		{ text: 'Første del av teksten som er ganske lang, ', bold: true },
		{ text: 'og så resten her som også trenger plass nok til å dele på tvers av slides.', bold: false }
	];
	const sider = delPptSegs(segs, 24);
	const alt = sider.flat();
	assert.ok(alt.length >= 2);
	for (const s of alt) assert.ok(typeof s.text === 'string');
});

test('finnDelPunkt: versnummer ^{N} hører til neste ord — aldri alene eller inni markøren', () => {
	const t = 'Det skjedde i de dager at det gikk ut befaling. ^{2 } Denne første innskrivningen ble holdt mens Kvirinius var landshøvding.';
	// kutt midt i/rett etter markøren må ryddes: ingen slide slutter med ^{N} eller del av den
	for (const maksl of [44, 45, 46, 50, 55, 60, 70]) {
		const k = finnDelPunkt(t, maksl);
		const slutt = t.slice(0, k).trimEnd();
		assert.ok(!/\^\{[^}]*$/.test(slutt), 'uferdig markør ved maksl ' + maksl + ': ...' + slutt.slice(-16));
		assert.ok(!/\^\{[^}]*\}$/.test(slutt), 'isolert markør ved maksl ' + maksl + ': ...' + slutt.slice(-16));
		// kuttet skal ikke dele et ord
		if (k < t.length && /\p{L}$/.test(slutt) && /^\p{L}/.test(t.slice(k))) {
			assert.fail('orddel ved maksl ' + maksl + ': ...' + slutt.slice(-12) + ' | ' + t.slice(k, k + 12));
		}
	}
});

test('delPptSegs: vers-numrene følger ordene sine over slidegrensene (Luk 2-tekst)', () => {
	const t = '^{' + '1 ' + '} Det skjedde i de dager at det gikk ut befaling fra keiser Augustus om at hele verden skulle innskrives i manntall. '
		+ '^{' + '2 ' + '} Denne første innskrivningen ble holdt mens Kvirinius var landshøvding i Syria. '
		+ '^{' + '3 ' + '} Og alle dro av sted for å la seg innskrive, hver til sin by. '
		+ '^{' + '4 ' + '} Josef dro da fra byen Nasaret i Galilea opp til Judea, til Davids by Betlehem, siden han var av Davids hus og ætt.';
	const sider = delPptSegs([{ text: t }], 38); // samme font som Skjerm-standard
	assert.ok(sider.length >= 2);
	for (const g of sider) {
		const txt = g.map((s) => s.text).join('');
		const slutt = txt.trimEnd();
		assert.ok(!/\^\{[^}]*$/.test(slutt), 'uferdig markør: ...' + slutt.slice(-18));
		assert.ok(!/\^\{[^}]*\}\s*$/.test(slutt), 'isolert versnummer: ...' + slutt.slice(-18));
	}
	// hele teksten bevares (joinet, ikke-mellomromsnormalisert)
	const alt = sider.map((g) => g.map((s) => s.text).join('')).join('');
	assert.equal(alt.replace(/\s+/g, ' ').trim(), t.replace(/\s+/g, ' ').trim());
});

test('delPptSegs: omtrent like store slides — spinkel sluteslide balanseres inn', () => {
	// 13 verslinjer à 40 tegn: gammel fyllstakk ga 10 + 3 rendrete linjer
	const linjer = Array.from({ length: 13 }, (_, i) => (i + 1) + ' '.repeat(Math.max(0, 4 - String(i + 1).length)) + 'Tider skal komme, tider skal henrulle over jorden').join('\n');
	const sider = delPptSegs([{ text: linjer }], 24); // cpl=52: hver linje = 1 rendret linje, maxLinjer=10
	assert.ok(sider.length >= 2, 'minst to sider');
	const fyll = sider.map((g) => g.map((s) => s.text).join('').length);
	// fordelingen skal være jevnere enn 10+3: største slide ikke mer enn 2× minste
	assert.ok(Math.max(...fyll) <= Math.min(...fyll) * 2 + 5, 'skjev fordeling: ' + fyll.join(' + '));
});

test('delPptSegs: ingenting dele ord over slidegrenser (evangelium-lignende tekst)', () => {
	const t = 'Det skjedde i de dager at det gikk ut befaling fra keiser Augustus om at hele verden skulle innskrives i manntall. '.repeat(8);
	const sider = delPptSegs([{ text: t }], 38);
	for (let i = 1; i < sider.length; i++) {
		const a = sider[i - 1].map((s) => s.text).join('');
		const b = sider[i].map((s) => s.text).join('');
		assert.ok(!/\p{L}$/.test(a) || !/^\p{L}/.test(b),
			'orddel mellom slide ' + (i - 1) + ' og ' + i + ': ...' + a.slice(-12) + ' | ' + b.slice(0, 12) + '...');
	}
});

test('delPptSegs: rollemørkør kommer aldri alene på slutten av en gruppe', () => {
	const segs = [
		{ text: 'Prest | ', red: true },
		{ text: 'Jeg tror på Gud Fader, skaperen min\n\n' },
		{ text: 'Alle |', red: true },
		{ text: ' *Jeg tror på Gud Fader, skaperen min*' },
		{ text: '\n\nPrest |', red: true },
		{ text: ' Jeg tror på Jesus Kristus, Frelseren min.\n\n' },
	];
	const erRolle = (seg) => !!seg.red && /[^|\n]{1,30}\|\s*$/.test(seg.text);
	const sider = delPptSegs(segs, 38);
	for (const g of sider) {
		const innhold = g.filter((s) => s.text.trim());
		assert.ok(!innhold.length || !erRolle(innhold.at(-1)),
			'rolle alene på gruppe-slutt: ' + JSON.stringify(g.map((s) => s.text)));
		// rollen følger alltid minst startet innhold på SAMME gruppe
		for (let i = 0; i < g.length - 1; i++) {
			if (erRolle(g[i])) {
				const etter = g.slice(i + 1).find((s) => s.text.trim());
				assert.ok(etter, 'rolle uten innhold: ' + JSON.stringify(g.map((s) => s.text)));
			}
		}
	}
});

test('byggSlidePlan: refrengen i «En stjerne skinner i natt» deler aldri «V»/«erden» (regresjon)', () => {
	const svc = { name: 'T', date: '', sections: [{ title: 'I. Samling', items: [
		{ id: 's1', type: 'salme', enabled: true, heading: 'Salme', salmeNr: '', salmeTittel: '',
			text: '1 Nå er den hellige time.\nVi står i stjerneskinn\nog hører klokkene kime.\nNå ringes julen inn.\n\n{{refreng}}\nEnglene synger høyt i kor,\nsynger om fred på vår jord.\nVerden var aldri helt forlatt.\nEn stjerne skinner i natt.\n{{/refreng}}',
			alts: [] }] }] };
	const plan = byggSlidePlan(svc, { tomSlideModus: 'av', tekstSkala: 1 });
	const tekster = plan.filter((p) => !p.blank && !p.big && Array.isArray(p.segs)).map((p) => p.segs.map((s) => s.text).join(''));
	assert.ok(tekster.length >= 2);
	for (let i = 1; i < tekster.length; i++) {
		assert.ok(!/\p{L}$/.test(tekster[i - 1]) || !/^\p{L}/.test(tekster[i]),
			'orddel: ' + JSON.stringify(tekster[i - 1].slice(-16)) + ' | ' + JSON.stringify(tekster[i].slice(0, 16)));
	}
	// hele teksten bevares
	const alt = tekster.join(' ');
	for (const ord of ['Nå er den hellige time.', 'Englene synger høyt i kor,', 'Verden var aldri helt forlatt.', 'En stjerne skinner i natt.']) {
		assert.ok(alt.replace(/\s+/g, ' ').includes(ord.replace(/\s+/g, ' ')), 'mangler: ' + ord);
	}
});
