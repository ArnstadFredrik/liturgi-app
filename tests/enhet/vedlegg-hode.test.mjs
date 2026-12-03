import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOutline } from '../../src/lib/export.js';

const svc = () => ({
  name: 'Test - vedlegg',
  date: '2026-12-18',
  sections: [
    {
      title: 'II. Ordet',
      items: [
        {
          id: 'evang',
          type: 'tekst',
          enabled: true,
          heading: 'Evangelieteksten',
          text: 'BIBELREF | Luk 2,1-20\nBibelteksten her.',
          vedlegg: [
            { id: 'v1', navn: 'Tegnet juleevangeliet', fil: 'tegnet.pdf', type: 'pdf', maal: 'skjerm' },
          ],
        },
      ],
    },
  ],
});

test('buildOutline: vedlegg følger leddet i bibelref/hode-modus (kun overskrift + vedlegg)', () => {
  const svc2 = svc();
  svc2.sections[0].items[0].__visInnhold = false;
  const ut = buildOutline(svc2, false, { vedleggData: { 'tegnet.pdf': { sider: ['data:image/png;base64,x'], pw: 1920, ph: 1080 } } });
  assert.ok(ut.some((p) => p.heading === 'h3' && p.text === 'Evangelieteksten'), 'overskrift skal være med');
  const bilder = ut.filter((p) => p.heading === 'bilde');
  assert.equal(bilder.length, 1, 'vedlegget skal emitte også når innholdet er kastet');
  assert.equal(bilder[0].sider?.length, 1);
});

test('buildOutline: «Vedlegg uten» (:ved) tar vedlegget bort også i hode-modus', () => {
  const svc2 = svc();
  svc2.sections[0].items[0].__visInnhold = false;
  svc2.sections[0].items[0].__vedleggAv = false;
  const ut = buildOutline(svc2, false, { vedleggData: { 'tegnet.pdf': { sider: ['data:image/png;base64,x'], pw: 1920, ph: 1080 } } });
  assert.equal(ut.filter((p) => p.heading === 'bilde').length, 0);
  assert.ok(!ut.some((p) => typeof p.text === 'string' && p.text.includes('Vedlegg P')), 'heller ingen kryssreferanse');
});

test('buildOutline: vedlegget er med som vanlig når innholdet er med', () => {
  const ut = buildOutline(svc(), false, { vedleggData: { 'tegnet.pdf': { sider: ['data:image/png;base64,x'], pw: 1920, ph: 1080 } } });
  assert.equal(ut.filter((p) => p.heading === 'bilde').length, 1);
});
