import assert from 'node:assert/strict';
import { test as it } from 'node:test';
import { salmeTilSangtekst, byggMypresenterPakke, mypresenterLaunchers, mypresenterPython } from '../../src/lib/mypresenter.js';

const salmeTekst = (it) => it.text;

it('salmeTilSangtekst: refreng -> [Chorus], versnummer -> [Verse N], hoder/markører bort', () => {
	const rå = '@COPYRIGHT | © Noe\nT: 123\nM: 456\nO: 1997\n\n1.\nFørste vers med ^{68}\n\n{{refreng}}\nHerre miskunn\n{{/refreng}}\n\n2.\nAndre vers\nFOTNOTE | 68 Forklaring';
	const ut = salmeTilSangtekst(rå);
	assert.ok(ut.includes('[Verse 1]\nFørste vers med 68'), 'vers 1: ' + JSON.stringify(ut));
	assert.ok(ut.includes('[Chorus]\nHerre miskunn'), 'refreng: ' + JSON.stringify(ut));
	assert.ok(ut.includes('[Verse 2]\nAndre vers'), 'vers 2');
	assert.ok(!ut.includes('@COPYRIGHT') && !ut.includes('T: 123') && !ut.includes('FOTNOTE'), 'hoder/markører borte');
	assert.ok(!ut.includes('{{refreng}}'), 'token borte');
});

it('salmeTilSangtekst: bare refreng (forkortet salme) gir [Chorus]-seksjon', () => {
	const ut = salmeTilSangtekst('{{refreng}}\nKyrie eleison\n{{/refreng}}');
	assert.equal(ut, '[Chorus]\nKyrie eleison');
});

it('byggMypresenterPakke: salmer samlet, tekstinhold -> plassholder med note, utvalg respektert', () => {
	const svc = {
		name: 'Gudstjeneste - 27.12.2026', date: '2026-12-27',
		sections: [
			{ title: 'I. Samling', items: [
				{ id: 'a', type: 'tekst', heading: 'Velkommen', enabled: true, text: 'Velkommen alle sammen' },
				{ id: 'b', type: 'salme', heading: 'Salme', salmeNr: '123', salmeTittel: 'Herre miskunn', enabled: true,
					text: '@COPYRIGHT | ©\n1.\nVers\n\n{{refreng}}\nMiskunn\n{{/refreng}}' },
				{ id: 'c', type: 'tekst', heading: 'Borte', enabled: false, text: 'x' },
				{ id: 'd', type: 'tekst', heading: 'Kun overskrift', enabled: true, __visInnhold: false, text: 'y' },
			] },
			{ title: 'II. Ordet', items: [
				{ id: 'e', type: 'salme', heading: 'Samme salme igjen', salmeNr: '123', salmeTittel: 'Herre miskunn', enabled: true, text: '1.\nVers\n\n{{refreng}}\nMiskunn\n{{/refreng}}' },
			] },
		],
	};
	const p = byggMypresenterPakke(svc, salmeTekst);
	assert.equal(p.name, 'Gudstjeneste - 27.12.2026');
	assert.equal(p.date, '2026-12-27');
	assert.equal(p.songs.length, 1, 'samme salme to ganger = én presentation: ' + JSON.stringify(p.songs));
	assert.ok(p.songs[0].text.includes('[Chorus]'));
	assert.equal(p.segments.length, 2);
	const [s1, s2] = p.segments;
	assert.equal(s1.items[0].placeholder, 'Velkommen');
	assert.equal(s1.items[0].note, 'Velkommen alle sammen', 'hele teksten som note');
	assert.equal(s1.items[1].presentation.name, '123 Herre miskunn');
	assert.equal(s1.items[2].placeholder, 'Kun overskrift', 'kun-overskrift-ledd -> placeholder');
	assert.ok(!('note' in s1.items[2]), 'ingen note på kun-overskrift');
	assert.equal(s2.items[0].presentation.name, '123 Herre miskunn', 'gjenbruk samme card-navn');
});

it('mypresenterLaunchers: dobbeltklikkbare .bat/.command rundt py-runneren', () => {
	const l = mypresenterLaunchers('Gudstjeneste-27.12');
	assert.ok(l.bat.startsWith('@echo off') && l.bat.includes('Gudstjeneste-27.12_push.py'), 'bat kaller runneren');
	assert.ok(l.command.startsWith('#!/bin/bash') && l.command.includes('python3 "Gudstjeneste-27.12_push.py"'), 'command kaller runneren med python3');
});
it('mypresenterPython: stdlib-runner med WS-håndshake og samme flyt', () => {
	const py = mypresenterPython();
	assert.ok(py.startsWith('#!/usr/bin/env python3'));
	assert.ok(py.includes('Sec-WebSocket-Key'), 'WS-håndshake');
	assert.ok(py.includes('proposeSong') && py.includes('editRundown'), 'API-flyten');
	assert.ok(py.includes('struct.pack'), 'rammekoding');
	assert.ok(!py.includes('import websocket'), 'ingen tredjepartsimport');
});
