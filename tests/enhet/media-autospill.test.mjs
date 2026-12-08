import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mediaAutoSpill } from '../../src/lib/export.js';

// utklipp av hva pptxgenjs 4.0.1 skriver for addMedia (ekte slide fra probe):
const VIDEO_SLIDE = '<?xml version="1.0"?><p:sld><p:cSld><p:spTree>'
	+ '<p:pic><p:nvPicPr><p:cNvPr id="3" name="Media 0"><a:hlinkClick r:id="" action="ppaction://media"/></p:cNvPr>'
	+ '<p:nvPr><a:videoFile r:link="rId1"/></p:nvPr></p:nvPicPr></p:pic>'
	+ '</p:spTree></p:cSld></p:sld>';

const LYD_SLIDE = VIDEO_SLIDE.replace('a:videoFile', 'a:audioFile');

test('mediaAutoSpill: timing med playFrom(0.0) og delay 0 injiseres p\u00e5 video-slide', () => {
	const px = mediaAutoSpill(VIDEO_SLIDE);
	assert.ok(px.includes('<p:timing>'), 'timing injisert');
	assert.ok(px.includes('presetClass="mediacall"'), 'mediacall-kommando');
	assert.ok(px.includes('cmd="playFrom(0.0)"'), 'playFrom(0.0)');
	assert.ok(px.includes('spid="3"'), 'medie-shape id 3 som m\u00e5l');
	assert.ok(px.includes('<p:video><p:cMediaNode'), 'video-cMediaNode');
	assert.ok(px.includes('<p:cond delay="0"/>'), 'delay 0 = automatisk start');
	// XML'en forblir velformet: timing innenfor sliden
	assert.ok(px.endsWith('</p:timing></p:sld>'));
});

test('mediaAutoSpill: lyd f\u00e5r <p:audio>-node', () => {
	const px = mediaAutoSpill(LYD_SLIDE);
	assert.ok(px.includes('<p:timing>'));
	assert.ok(px.includes('<p:audio><p:cMediaNode'), 'audio-cMediaNode');
});

test('mediaAutoSpill: idempotent (aldri dobbelt timing) og ingen endring uten medie', () => {
	const px = mediaAutoSpill(VIDEO_SLIDE);
	assert.equal(mediaAutoSpill(px), px, 'aldri dobbelt timing-sett');
	const utenMedie = '<p:sld><p:sp><p:txBody/></p:sp></p:sld>';
	assert.equal(mediaAutoSpill(utenMedie), utenMedie, 'uendret n\u00e5r ingen medie');
	// uten medie-shape id kan vi ikke bygge timing \u2014 uendret
	assert.equal(mediaAutoSpill(VIDEO_SLIDE.replace('id="3"', 'id=""').replace('name="Media 0"', 'name="X"')), VIDEO_SLIDE.replace('id="3"', 'id=""').replace('name="Media 0"', 'name="X"'));
});
