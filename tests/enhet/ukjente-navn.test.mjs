import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// GJERDET (22.12): svelte-check uten checkJs fanget IKKE udefinerte
// identifikatorer i .svelte-scripts — 'ilDB', 'formaterSalme' og 'startSpan'
// gled gjennom til runtime (dev-konsollen) fordi .svelte-JS ikke
// type-sjekkes uten jsconfig. Med jsconfig.json (checkJs) flagger
// svelte-check dem som «Cannot find name». Denne testen låser det gjerdet:
// null treff er kravet. (TS-inferens-støy i output — union-eiendomsadgang
// i .svelte-JS — er kjent og ignoreres her.)

const rot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('ukjente identifikatorer (gjerde)', () => {
	it('svelte-check rapporterer 0 «Cannot find name» i src/', { timeout: 120000 }, function () {
		let ut = '';
		try {
			ut = execFileSync('npx', ['svelte-check'], { cwd: rot, encoding: 'utf8', timeout: 110000, shell: true });
		} catch (e) {
			ut = String(e.stdout ?? '') + String(e.stderr ?? '');
		}
		const treff = (ut.match(/Cannot find name '[^']+'/g) ?? [])
			.filter((x) => !/Did you mean/.test(x)); // forslag = fortsatt en feil
		assert.equal(treff.length, 0,
			'Udefinerte identifikatorer fant i koden (fanger klassen ilDB/formaterSalme/startSpan):\n' +
			[...new Set(treff)].join('\n'));
	});
});
