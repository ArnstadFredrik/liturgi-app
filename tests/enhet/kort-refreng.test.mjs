import assert from 'node:assert/strict';
import { test as it } from 'node:test';
import { kortRefreng, roleSegments } from '../../src/lib/export.js';

it('kortRefreng: første refreng beholdes, identiske erstattes med kursiv «Refreng»', () => {
	const t = [
		'Vers 1',
		'{{refreng}}Herre, miskun deg{{/refreng}}',
		'Vers 2',
		'{{refreng}}Herre, miskun deg{{/refreng}}',
		'Vers 3',
		'{{refreng}}Herre, miskun deg{{/refreng}}'
	].join('\n');
	const k = kortRefreng(t);
	assert.ok(k.includes('{{refreng}}Herre, miskun deg{{/refreng}}'), 'første beholdes');
	assert.equal(k.split('{{refreng}}\nRefreng\n{{/refreng}}').length - 1, 2, 'to kortrefrenger');
	assert.ok(!kortRefreng(t).includes('Herre, miskun deg{{/refreng}}', k.indexOf('Vers 2')), 'sene refrenger borte');
});

it('kortRefreng: ulike refrenger og avvikende siste beholdes', () => {
	const t = [
		'{{refreng}}Første refreng{{/refreng}}',
		'{{refreng}}Annet refreng{{/refreng}}',
		'{{refreng}}Første refreng{{/refreng}}',
		'{{refreng}}Første refreng, litt annet{{/refreng}}'
	].join('\n');
	const k = kortRefreng(t);
	assert.ok(k.includes('Annet refreng'), 'ulikt refreng beholdes');
	assert.ok(k.includes('litt annet'), 'avvikende siste beholdes');
	assert.equal(k.split('{{refreng}}\nRefreng\n{{/refreng}}').length - 1, 1, 'bare det identiske gjentatte kortes');
});

it('kortRefreng: tekstbrytning teller — identiske ord med ulik brytning er ULIKE', () => {
	const t = [
		'{{refreng}}Herre,\nmiskun deg{{/refreng}}',
		'{{refreng}}Herre, miskun deg{{/refreng}}'
	].join('\n');
	const k = kortRefreng(t);
	assert.ok(!k.includes('{{refreng}}\nRefreng\n{{/refreng}}'), 'ulik brytning = ulikt refreng');
});

it('kortRefreng: uten refreng-blokker returneres teksten urørt', () => {
	assert.equal(kortRefreng('Ingen refreng her'), 'Ingen refreng her');
	assert.equal(kortRefreng(''), '');
	assert.equal(kortRefreng(undefined), '');
});

it('kortrefreng-tokenene er på egne linjer — ingen klamme-lekkasje i eksport (26.12)', () => {
	const t = '1.\nVers en\n\n{{refreng}}\nHerre miskunn\n{{/refreng}}\n\n2.\nVers to\n\n{{refreng}}\nHerre miskunn\n{{/refreng}}';
	const segs = roleSegments(kortRefreng(t));
	assert.ok(!segs.some((x) => x.text.includes('{{/refreng}}') || x.text.includes('{{refreng}}')), 'ingen tokens i eksport-teksten: ' + JSON.stringify(segs));
	const kort = segs.filter((x) => x.text === 'Refreng');
	assert.equal(kort.length, 1, 'ett kortrefreng-segment');
	assert.ok(kort[0].italics, 'kursiv');
});
