/** myPresenter-eksport (DEV — tree-shakes ut av release-bygg).
 *
 *  Eksporterer en .liturgi-gudstjeneste til myPresenter (blackshrub/myPresenter)
 *  i to former:
 *   - én self-contained .html-fil («pusher») som åpnes på kirke-PC-en og sender
 *     alt til myPresenter sitt lokale WebSocket-API (ws://127.0.0.1:4710 — samme
 *     maskin krever ingen token, se docs/api.md i myPresenter-repoet);
 *   - en .json-pakke + en .py-runner med samme innhold (stdlib, ingen pip).
 *
 *  Flyt (spegler myPresenters tools/demo/fill.py):
 *   1. proposeSong {name, text, linesPerSlide, library: 'Song'} -> songProposal
 *   2. editPresentation {id, ops: [{replace: proposal}]} (id = ny uuid)
 *   3. editRundown {replace: {name, date, segments}} (items = cards)
 *   4. live {selectRundown} (valgfritt)
 */

/** Fjern liturgi-app-formatering fra en salmetekst og gi ren sangtekst med
 *  [Verse N]-/[Chorus]-seksjoner slik myPresenters proposeSong forventer. */
export function salmeTilSangtekst(tekst) {
	const linjer = String(tekst ?? '').replace(/\r\n/g, '\n').split('\n');
	const ut = [];
	let versNr = 0;
	for (const linje of linjer) {
		const t = linje.trim();
		// hoder og markører liturgi-appen legger på: T:/M:/O:, @COPYRIGHT, FOTNOTE
		if (!t || /^[TMO]: /.test(t) || /^@(?:COPYRIGHT|copyright|c)\b/.test(t) || /^FOTNOTE \| /.test(t)) continue;
		// {{refreng}}-blokkmarkører -> [Chorus] (åpning); lukking gir ingen egen linje
		if (/^\{\{\s*refreng\s*\}\}$/.test(t)) { ut.push('[Chorus]'); continue; }
		if (/^\{\{\s*\/refreng\s*\}\}$/.test(t)) continue;
		// versnummer ('1.' / '2)') -> [Verse N]
		const v = t.match(/^(\d+)[.)]\s*$/);
		if (v) { versNr = Number(v[1]) || versNr + 1; ut.push(`[Verse ${versNr}]`); continue; }
		const vT = t.match(/^(\d+)[.)]\s+(.*)$/);
		if (vT && !ut.length) { versNr = Number(vT[1]) || 1; ut.push(`[Verse ${versNr}]`, vT[2]); continue; }
		// hevet versmarkør ^{68} -> 68 (ren tekst)
		ut.push(t.replace(/\^\{([^}]*)\}/g, '$1'));
	}
	return ut.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Salmeitem -> {name, text} for proposeSong. */
function salmeKilde(it, salmeTekst) {
	const navn = [it.salmeNr, it.salmeTittel].filter(Boolean).join(' ') || it.heading || 'Salme';
	return { name: navn, text: salmeTilSangtekst(salmeTekst(it)) };
}

/** Kort tekst for et ikke-salme item: overskriften, ellers første tekstlinje. */
function kortTekst(it, salmeTekst) {
	if (it.heading) return it.heading;
	const t = (salmeTekst(it) || '').split('\n').find((l) => l.trim()) ?? '';
	return t.trim().slice(0, 80) || it.id;
}

/** Bygg myPresenter-payload av en .liturgi-tjeneste (kopi med utvalg anvendt:
 *  it.__visInnhold === false betyr «kun overskrift», enabled=false er borte).
 *  salmeTekst: funksjon (it) -> rå salmetekst (lit.js salmeTekst). */
export function byggMypresenterPakke(svc, salmeTekst) {
	const salmer = new Map(); // navn -> tekst (samme salme to ganger = én presentation)
	const segments = [];
	for (const sec of svc?.sections ?? []) {
		const items = [];
		for (const it of sec.items ?? []) {
			if (it.enabled === false) continue;
			if (it.type === 'salme') {
				const kilde = salmeKilde(it, salmeTekst);
				if (!kilde.text) continue;
				if (!salmer.has(kilde.name)) salmer.set(kilde.name, kilde.text);
				items.push({ presentation: { name: kilde.name, libraryCategory: 'Song' } });
			} else {
				// v1: tekst-innhold blir plassholder-cards (manusinnhold vises
				// ikke som slides); hele teksten følger som operator_note
				const note = (salmeTekst(it) ?? '').trim();
				if (it.__visInnhold === false || !note) items.push({ placeholder: kortTekst(it, salmeTekst) });
				else items.push({ placeholder: kortTekst(it, salmeTekst), note });
			}
		}
		if (items.length) segments.push({ name: sec.title ?? 'Del', items });
	}
	return {
		name: svc?.name ?? 'Gudstjeneste',
		date: svc?.date ?? '',
		linesPerSlide: 2,
		songs: [...salmer.entries()].map(([name, text]) => ({ name, text })),
		segments,
	};
}

/** Pusher-JS (brukes av .html-filen): payload + ws-flyt. Holdes som egen
 *  funksjonsstreng for testbarhet og for \u00e5 slippe escaping i malen. */
function pusherJs() {
	return `
var pakke = JSON.parse(document.getElementById('pakke').textContent);
var logg = document.getElementById('logg');
var knapp = document.getElementById('push');
function skriv(linje, klasse) {
	var tid = new Date().toLocaleTimeString('no-NO');
	logg.textContent += '[' + tid + '] ' + linje + '\\n';
	logg.scrollTop = logg.scrollHeight;
	if (klasse) logg.className = klasse;
}
function uuid() { return 'mp-' + Math.random().toString(36).slice(2, 10) + '-' + Date.now().toString(36); }
// kandidat-URLer: den oppgitte først, så vanlige alternativer (innstallert
// app: 4710 — demo: 4790; 'Settings' i myPresenter viser API-adressen)
var kandidater = [];
function kandidatListe() {
	var egne = document.getElementById('url').value.trim().replace(/\\/$/, '');
	var liste = [egne, 'ws://127.0.0.1:4710', 'ws://127.0.0.1:4790', 'ws://localhost:4710', 'ws://localhost:4790'];
	return liste.filter(function (u, i) { return u && liste.indexOf(u) === i; });
}
var forsok = 0, ferdig = false, aktiv = null, indeks = 0, feilPort = false;
function ask(ws, ventende, body) {
	return new Promise(function (lose, kast) {
		var id = String(++ventende.n);
		ventende.map[id] = { lose: lose, kast: kast, navn: Object.keys(body)[0] };
		ws.send(JSON.stringify({ request: { id: id, ...body } }));
	});
}
async function kjor(ws, ventende) {
	var cards = {};
	for (const sang of pakke.songs) {
		const pr = await ask(ws, ventende, { proposeSong: { text: sang.text, name: sang.name, linesPerSlide: pakke.linesPerSlide || 2, library: 'Song' } });
		const p = pr.songProposal.presentation;
		p.id = p.id || uuid();
		await ask(ws, ventende, { editPresentation: { id: p.id, ops: [{ replace: p }] } });
		cards[sang.name] = { id: uuid(), presentation: { name: sang.name, presentationId: p.id, libraryCategory: 'Song' } };
		skriv('Salme importert: ' + sang.name);
	}
	const segments = pakke.segments.map(function (s) {
		return { id: uuid(), name: s.name, items: s.items.map(function (it) {
			if (it.presentation) return Object.assign({}, cards[it.presentation.name], { operator_note: it.note || '' });
			return { id: uuid(), placeholder: it.placeholder, operator_note: it.note || '' };
		}) };
	});
	const done = await ask(ws, ventende, { editRundown: { replace: { name: pakke.name, date: pakke.date || undefined, segments: segments } } });
	skriv('Rundown opprettet: ' + pakke.name);
	try { await ask(ws, ventende, { live: { selectRundown: done.done.id } }); skriv('Valgt i myPresenter'); } catch (e) { skriv('(valg av rundown hoppet over: ' + e.message + ')'); }
	ferdig = true;
	skriv('FERDIG — gudstjenesten ligger i myPresenter. Du kan lukke dette vinduet.', 'ok');
}
function kobleTil() {
	if (ferdig) return;
	if (aktiv) { try { aktiv.close(); } catch {} }
	knapp.disabled = true;
	var liste = kandidatListe();
	if (indeks >= liste.length) { indeks = 0; feilPort = true; }
	var url = liste[indeks];
	var ws;
	try { ws = new WebSocket(url); } catch (e) { skriv('Ugyldig URL: ' + e.message, 'feil'); knapp.disabled = false; return; }
	aktiv = ws;
	var ventende = { n: 0, map: {} };
	ws.onmessage = function (e) {
		var m; try { m = JSON.parse(e.data); } catch { return; }
		var r = m.response;
		if (r && r.id && ventende.map[r.id]) {
			var v = ventende.map[r.id]; delete ventende.map[r.id];
			if (r.error) v.kast(new Error(v.navn + ': ' + r.error));
			else v.lose(r);
		}
	};
	ws.onerror = function () {};
	ws.onclose = function () {
		if (ferdig) { knapp.disabled = false; return; }
		// 'bad response' = noe svarer på porten, men ikke WebSocket: bytt kandidat
		indeks++;
		forsok++;
		if (indeks >= liste.length) {
			indeks = 0;
			if (!feilPort) {
				feilPort = true;
				skriv('Fant ikke myPresenter-API-et på noen av: ' + liste.join(', '), 'feil');
				skriv('Kjører myPresenter på denne maskinen? Sjekk API-adressen i myPresenter: Innstillinger viser API address (typisk ws://127.0.0.1:4710; demoen bruker ws://127.0.0.1:4790) — skriv den inn i feltet over. Prøver igjen …', 'feil');
			}
		}
		if (forsok === 1 || forsok % 5 === 0) skriv('Venter på myPresenter — forsøk ' + forsok + ' … start myPresenter, så fortsetter importen av seg selv.');
		setTimeout(kobleTil, 2000);
	};
	ws.onopen = async function () {
		forsok = 0; feilPort = false;
		skriv('Koblet til ' + url);
		ws.send(JSON.stringify({ hello: { protocolMajor: 1, protocolMinor: 84, client: 'liturgi-app' } }));
		try {
			await kjor(ws, ventende);
		} catch (e) {
			skriv('Avbrutt: ' + e.message, 'feil');
		}
		knapp.disabled = false;
	};
}
knapp.onclick = function () { logg.textContent = ''; logg.className = ''; indeks = 0; feilPort = false; kobleTil(); };
// SELVKJØRENDE: importen starter så snart filen åpnes og myPresenter svarer
kobleTil();
`;
}

/** Self-contained .html-pusher: payload innebygd som JSON + pusher-JS. */
export function mypresenterHtml(pakke, url = 'ws://127.0.0.1:4710') {
	const payload = JSON.stringify(pakke).replace(/<\//g, '<\\/');
	return `<!doctype html>
<html lang="no">
<head>
<meta charset="utf-8" />
<title>myPresenter-pakke: ${pakke.name}</title>
<style>
	body { font-family: Georgia, serif; background: #f6f1e7; color: #3a2e22; max-width: 640px; margin: 40px auto; padding: 0 16px; }
	h1 { font-size: 20px; }
	button { font: inherit; background: #c0392b; color: #fff; border: 0; border-radius: 8px; padding: 10px 18px; cursor: pointer; }
	button:disabled { opacity: 0.5; }
	input { font: inherit; padding: 8px; border: 1px solid #d8d0c0; border-radius: 8px; width: 300px; }
	pre { background: #fff; border: 1px solid #d8d0c0; border-radius: 8px; padding: 12px; max-height: 340px; overflow: auto; font-size: 12.5px; white-space: pre-wrap; }
	.ok { color: #1d7a3d; } .feil { color: #c0392b; }
</style>
</head>
<body>
<h1>myPresenter-pakke</h1>
<p>${pakke.name}${pakke.date ? ' · ' + pakke.date : ''} — ${pakke.songs.length} salmer, ${pakke.segments.length} deler.</p>
<p><label>myPresenter-API: <input id="url" value="${url}" /></label> <button id="push">Send til myPresenter</button></p>
<pre id="logg">Selvkj\u00f8rende: kobler til myPresenter p\u00e5 denne maskinen og importerer automatisk. (myPresenter m\u00e5 v\u00e6re startet; pr\u00f8ver hvert 2. sekund.)</pre>
<script type="application/json" id="pakke">${payload}</script>
<script>
(function () {
${pusherJs()}
})();
</script>
</body>
</html>`;
}

/** Python-runner (stdlib, ingen pip): leser .json-pakken og pusher til lokal API. */
export function mypresenterPython() {
	return `#!/usr/bin/env python3
"""myPresenter-pakke: sender gudstjenesten til myPresenter sitt lokale API.
Bruk:  python3 mypresenter_push.py pakke.json [ws://127.0.0.1:4710]
Kj\u00f8r myPresenter p\u00e5 samme maskin f\u00f8rst. Krever bare Pythons standardbibliotek."""
import base64, json, secrets, socket, struct, sys, uuid


class Core:
	"""Minimal WebSocket-klient (RFC 6455, kun tekst) mot det lokale API-et."""

	def __init__(self, url):
		sti = '/'
		if '://' in url:
			uten, rest = url.split('://', 1)
			host, _, sti = rest.partition('/')
			sti = '/' + sti
		else:
			host = url
		port = 80
		if ':' in host:
			host, _, port = host.partition(':')
			port = int(port)
		self.sock = socket.create_connection((host, port), timeout=15)
		nokkel = base64.b64encode(secrets.token_bytes(16)).decode()
		self.sock.sendall((
			f'GET {sti} HTTP/1.1\\r\\nHost: {host}\\r\\nUpgrade: websocket\\r\\n'
			f'Connection: Upgrade\\r\\nSec-WebSocket-Key: {nokkel}\\r\\n'
			'Sec-WebSocket-Version: 13\\r\\n\\r\\n'
		).encode())
		svar = b''
		while b'\\r\\n\\r\\n' not in svar:
			svar += self.sock.recv(4096)
		if b' 101 ' not in svar.split(b'\\r\\n')[0]:
			raise RuntimeError('myPresenter svarte ikke p\u00e5 oppgraderingen')
		self.n = 0

	def _recv(self, n):
		buf = b''
		while len(buf) < n:
			bit = self.sock.recv(min(65536, n - len(buf)))
			if not bit:
				raise SystemExit('myPresenter lukket tilkoblingen')
			buf += bit
		return buf

	def _send(self, tekst):
		data = tekst.encode()
		mask = secrets.token_bytes(4)
		hode = bytearray([0x81])
		n = len(data)
		if n < 126:
			hode.append(0x80 | n)
		elif n <= 0xFFFF:
			hode.append(0x80 | 126)
			hode += struct.pack('>H', n)
		else:
			hode.append(0x80 | 127)
			hode += struct.pack('>Q', n)
		hode += mask
		self.sock.sendall(bytes(hode) + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))

	def _ramme(self):
		h = self._recv(2)
		op, n = h[0] & 0x0F, h[1] & 0x7F
		if n == 126:
			n = struct.unpack('>H', self._recv(2))[0]
		elif n == 127:
			n = struct.unpack('>Q', self._recv(8))[0]
		mask = self._recv(4) if h[1] & 0x80 else None
		data = self._recv(n)
		if mask:
			data = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
		return op, data

	def ask(self, **body):
		self.n += 1
		self._send(json.dumps({'request': {'id': str(self.n), **body}}))
		while True:
			op, data = self._ramme()
			if op == 0x9:  # ping -> pong
				self._send(json.dumps({}))  # tom pong-tekst er ufarlig for kjernen
				continue
			if op == 0x8:
				raise SystemExit('myPresenter lukket tilkoblingen')
			if op != 0x1:
				continue
			m = json.loads(data)
			r = m.get('response')
			if r and str(r.get('id')) == str(self.n):
				if 'error' in r:
					raise RuntimeError(f'{list(body)[0]}: {r["error"]}')
				return r


def main():
	if len(sys.argv) < 2:
		print(__doc__)
		sys.exit(1)
	pakke = json.load(open(sys.argv[1], encoding='utf-8'))
	url = sys.argv[2] if len(sys.argv) > 2 else 'ws://127.0.0.1:4710'
	core = Core(url)
	cards = {}
	for sang in pakke['songs']:
		pr = core.ask(proposeSong={'text': sang['text'], 'name': sang['name'],
			'linesPerSlide': pakke.get('linesPerSlide', 2), 'library': 'Song'})
		p = pr['songProposal']['presentation']
		p['id'] = p.get('id') or str(uuid.uuid4())
		core.ask(editPresentation={'id': p['id'], 'ops': [{'replace': p}]})
		cards[sang['name']] = {'id': str(uuid.uuid4()),
			'presentation': {'name': sang['name'], 'presentationId': p['id'], 'libraryCategory': 'Song'}}
		print('Salme importert:', sang['name'])
	segments = [{'id': str(uuid.uuid4()), 'name': s['name'],
		'items': [dict(cards[it['presentation']['name']],
			operator_note=it.get('note', '')) if 'presentation' in it
			else {'id': str(uuid.uuid4()), 'placeholder': it['placeholder'],
				'operator_note': it.get('note', '')}
			for it in s['items']]} for s in pakke['segments']]
	done = core.ask(editRundown={'replace': {'name': pakke['name'],
		'date': pakke.get('date') or None, 'segments': segments}})
	print('Rundown opprettet:', pakke['name'])
	try:
		core.ask(live={'selectRundown': done['done']['id']})
		print('Valgt i myPresenter')
	except Exception as e:
		print('(valg av rundown hoppet over:', e, ')')
	print('FERDIG')


if __name__ == '__main__':
	main()
`;
}
