
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byggSlidePlan } from '../../src/lib/export.js';

const svc = {
  name: 'T', sections: [{ title: 'I', items: [
    { id: 'a', type: 'tekst', heading: 'Inngangssalme', text: 'Salmevers.', enabled: true },
    { id: 'b', type: 'tekst', heading: 'Hilsen', text: 'Hilsen.', enabled: true },
    { id: 'c', type: 'tekst', heading: 'Dagens b\u00f8nn', text: 'B\u00f8nn.', enabled: false },
    { id: 'd', type: 'tekst', heading: 'Syndsbekjennelse', text: 'Bekjennelse.', enabled: true },
  ] }]
};

test('tomSlideModus: av/alle/smart', () => {
  const plan = (modus) => byggSlidePlan(structuredClone(svc), { tomSlideModus: modus });
  const antall = (modus) => plan(modus).filter((s) => s.blank).length;
  assert.equal(antall('av'), 0);
  // alle: tom etter tittelen, mellom a-b og b-d (3 — ledende blank er lov)
  assert.equal(antall('alle'), 3);
  // smart: KUN ett tomt mellom b og d (c er skjult mellom dem) \u2014 ikke mellom a og b
  assert.equal(antall('smart'), 1);
  const rekkefolge = plan('smart').map((s) => s.blank ? 'TOM' : (s.notat || '').slice(0, 12));
  const tomIdx = rekkefolge.indexOf('TOM');
  assert.match(rekkefolge[tomIdx - 1], /Hilsen/);
  assert.match(rekkefolge[tomIdx + 1], /Syndsbekjenn/);
  // bakoverkompatibilitet: gammel boolsk tomSlide = 'alle' (nå med ledende blank)
  assert.equal(byggSlidePlan(structuredClone(svc), { tomSlide: true }).filter((s) => s.blank).length, 3);
  assert.equal(byggSlidePlan(structuredClone(svc), { tomSlide: false }).filter((s) => s.blank).length, 0);
});

test('smart: skjulte deler (intro/avslutning) gir blank, fortsatt maks ett mellom ledd', () => {
  const svc2 = {
    name: 'T2', sections: [{ title: 'I', items: [
      { id: 'a', type: 'tekst', heading: 'Lesning 1', text: 'Tekst a.', enabled: true, __skjultIntro: true },
      { id: 'b', type: 'tekst', heading: 'Syndsbekjennelse', text: 'Bekjennelse.', enabled: true, __skjultAvsl: true },
      { id: 'c', type: 'tekst', heading: 'Etterp\u00e5', text: 'Etterp\u00e5.', enabled: true },
    ] }]
  };
  const plan = byggSlidePlan(structuredClone(svc2), { tomSlideModus: 'smart' });
  const rekkef = plan.map((s) => s.blank ? 'TOM' : (s.notat || '').slice(0, 10));
  // to blanke: etter tittelen (a har skjult innledning) og mellom b (skjult
  // avslutning) og c — samme oppførsel som forhåndsvisningen
  assert.equal(plan.filter((s) => s.blank).length, 2);
  assert.ok(rekkef[0].length === 0); // tittelslide
  assert.equal(rekkef[1], 'TOM');    // blank etter tittelen
  assert.ok(rekkef.slice(2).some((r) => r.startsWith('Lesning')));
  // blanken ligger mellom b (skjult avslutning) og c
  assert.equal(rekkef[rekkef.length - 2], 'TOM');
  assert.ok(rekkef[rekkef.length - 1].startsWith('Etterp'));
  // 'alle': blank etter tittelen + mellom hvert ledd (3)
  const planAlle = byggSlidePlan(structuredClone(svc2), { tomSlideModus: 'alle' });
  assert.equal(planAlle.filter((s) => s.blank).length, 3);
});

test('smart: INGEN blank side til slutt n\u00e5r siste ledd har skjult avslutning (brukerkrav: blanke ligger kun mellom innhold)', () => {
  const svc3 = {
    name: 'T3', sections: [{ title: 'I', items: [
      { id: 'a', type: 'tekst', heading: 'Velsignelsen', text: 'Herren velsigne deg.', enabled: true, __skjultAvsl: true },
    ] }]
  };
  const plan = byggSlidePlan(structuredClone(svc3), { tomSlideModus: 'smart' });
  assert.equal(plan.filter((s) => s.blank).length, 0);
  assert.ok(!plan[plan.length - 1].blank); // siste slide er innhold, ikke blank
  assert.ok(!plan[plan.length - 2].blank); // innholdsslidene har ikke blank-flagget
  // 'alle' uten skjulte deler: ingen ekstra blank til slutt
  const svc4 = { name: 'T4', sections: [{ title: 'I', items: [
    { id: 'a', type: 'tekst', heading: 'Velsignelsen', text: 'Herren velsigne deg.', enabled: true } ] }] };
  assert.equal(byggSlidePlan(structuredClone(svc4), { tomSlideModus: 'smart' }).filter((s) => s.blank).length, 0);
});

test('usynlige ledd emiterer ingen tom innholdsslid (brukerkrav: ledd lager ikke tomme sider)', () => {
  // instruks/tekst-ledd uten synlig innhold: ingen slides i det hele tatt
  const svc5 = { name: 'T5', sections: [{ title: 'I', items: [
    { id: 'a', type: 'instruks', heading: 'Klokkeringing', text: '', instr: '', enabled: true },
    { id: 'b', type: 'tekst', heading: 'Tre klokkeslag', text: '', enabled: true },
    { id: 'c', type: 'tekst', heading: 'Hilsen', text: '{{r}}L |{{/r}} Kj\u00e6re menighet.', enabled: true },
  ] }] };
  const plan = byggSlidePlan(structuredClone(svc5), { tomSlideModus: 'smart' });
  const tomme = plan.filter((s) => !s.blank && !s.big && !(s.segs ?? []).length && !s.vedlegg);
  assert.equal(tomme.length, 0);
  // hilsen-leddet har innhold og kommer etter (ingen blank før det her)
  assert.ok(plan.some((s) => (s.notat ?? '').startsWith('Hilsen')));
});
