import assert from 'node:assert/strict';
import { test as it } from 'node:test';
import { kortRefreng } from '../../src/lib/export.js';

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
	assert.equal(k.split('{{refreng}}Refreng{{/refreng}}').length - 1, 2, 'to kortrefrenger');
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
	assert.equal(k.split('{{refreng}}Refreng{{/refreng}}').length - 1, 1, 'bare det identiske gjentatte kortes');
});

it('kortRefreng: tekstbrytning teller — identiske ord med ulik brytning er ULIKE', () => {
	const t = [
		'{{refreng}}Herre,\nmiskun deg{{/refreng}}',
		'{{refreng}}Herre, miskun deg{{/refreng}}'
	].join('\n');
	const k = kortRefreng(t);
	assert.ok(!k.includes('{{refreng}}Refreng{{/refreng}}'), 'ulik brytning = ulikt refreng');
});

it('kortRefreng: uten refreng-blokker returneres teksten urørt', () => {
	assert.equal(kortRefreng('Ingen refreng her'), 'Ingen refreng her');
	assert.equal(kortRefreng(''), '');
	assert.equal(kortRefreng(undefined), '');
});
