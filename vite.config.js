import { readFileSync } from 'node:fs';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

/** Proxy for bibel.no (kirkeårets tekster) – unngår CORS i nettleseren. */
function bibelProxy() {
	const handler = async (req, res, next) => {
		if (!req.url?.startsWith('/api/bibel/')) return next();
		try {
			const target = 'https://bibel.no' + req.url.replace('/api/bibel', '/nettbibelen');
			const r = await fetch(target, { headers: { 'user-agent': 'Mozilla/5.0 (liturgi-app)' } });
			res.setHeader('content-type', r.headers.get('content-type') || 'text/html');
			res.end(await r.text());
		} catch {
			res.statusCode = 502;
			res.end('Klarte ikke hente fra bibel.no');
		}
	};
	return {
		name: 'bibel-proxy',
		configureServer(server) { server.middlewares.use(handler); },
		configurePreviewServer(server) { server.middlewares.use(handler); }
	};
}

const SKJEME_BIB = {
	'pptxgenjs': 'pptxgenjs',
	'jsPDF': 'jspdf',
	'docx': 'docx',
	'pdfjs-dist': 'pdfjs-dist',
	'pdfjs-dist/pdf.worker': 'pdfjs-dist/pdf.worker',
};

// app-versjonen (package.json) til å være tilgjengelig i renderer-en
// (__APP_VERSJON__) — oppdateringssjekken mot GitHub-releasene sammenligner
// mot denne, og nettvisningen viser den i Innstillinger.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export default defineConfig({
	plugins: [sveltekit(), bibelProxy()],
	// Bygg-advarselen "chunk over 500 kB" eksportbibliotekene pt langt ned i
	// egne chunks (de lastes bare når eksporten brukes) — layouten er ellers uendret
	build: {
		chunkSizeWarningLimit: 700, // eksportbibliotekene (pptxgenjs/jsPDF/docx/pdf.js) ligger i egne chunks, største er ~660 kB
		rollupOptions: {
			output: {
				manualChunks(id) {
					if (!id.includes('node_modules')) return undefined;
					for (const [chunk, navn] of Object.entries(SKJEME_BIB)) {
						if (id.includes('node_modules/' + navn)) return 'skjerm-' + chunk;
					}
					return undefined;
				}
			}
		}
	},
	// DEV-modul-flagg: __DEV_MODE__ = true KUN i «npm run build:dev» / «npm run electron:dev»
	// (VITE_DEV_MODE=1). Publiserte bygg (npm run build / app:mac / CI) har den aldri,
	// så dev-verktøyene (f.eks. malverktøyet) tree-shakes ut av produksjonsbyggget.
	define: {
		__DEV_MODE__: JSON.stringify(process.env.VITE_DEV_MODE === '1'),
		__APP_VERSJON__: JSON.stringify(pkg.version)
	}
});
