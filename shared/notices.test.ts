import assert from 'node:assert/strict';
import { test } from 'node:test';
import { caption, notices, summary, usual } from './notices.ts';
import type { DepartureCard } from './departures.ts';

const date = '2027-01-01';

test('tags cover both routes and distinguish the previous evening from boarding day', () => {
  const [tags, najaf, baghdad, karbala] = notices(date, usual, true, [], false).map(caption);
  assert.match(tags, /Airport departures .* Najaf subvenue .* Fri 1 Jan/);
  assert.match(tags, /Thu 31 Dec\n\*1:00 PM – 2:00 PM\*[\s\S]*Transportation Office/);
  assert.match(tags, /8:30 PM[\s\S]*Airport .* 1 hour before pickup/);
  for (const text of [tags, najaf]) assert.match(text, /Outside your room[\s\S]*hotel lobby/);
  assert.match(najaf, /Thu 31 Dec[\s\S]*8:30 PM[\s\S]*Fri 1 Jan[\s\S]*8:00 AM.*8:30 AM[\s\S]*Faiz Saahat/);
  assert.doesNotMatch(najaf, /Al Emarah/);
  assert.match(baghdad, /Al Emarah Hotel/);
  assert.match(karbala, /After zikr/);
  const edited = notices(date, { ...usual, bus: 'West gate', karbala: '08:45', bags: '21:00' }, false, [], false).map(caption);
  assert.match(edited[0], /9:00 PM/);
  assert.match(edited[1], /9:00 PM[\s\S]*Bus • West gate/);
  assert.match(edited[3], /8:45 AM/);
  assert.doesNotMatch(edited[3], /zikr/i);
});

test('airport updates keep each deadline and boarding point on the right page', () => {
  const cards: DepartureCard[] = ['A', 'B', 'C'].map(flight => ({
    key: flight, flight, location: 'Faiz', time: '9:00 AM', bags: '8:00 AM', vehicle: 'BUS',
    port: 'BA', flies: '4:00 PM', fliesOn: '', groups: [['SAMPLE', 12]],
  }));
  const pages = notices(date, usual, true, cards, true).filter(n => n.cards);
  assert.deepEqual(pages.map(n => n.cards!.map(c => c.flight)), [['A','B'],['C']]);
  const batch = summary(notices(date, usual, true, cards, true).filter(n => n.id !== 'baghdad' && n.id !== 'karbala'));
  assert.equal(batch.match(/UPDATE/g)?.length, 1);
  assert.match(batch, /1:00 PM[\s\S]*8:30 PM[\s\S]*8:00 AM/);
  assert.doesNotMatch(batch, /Atraaf/);
  assert.match(caption(pages[1]), /UPDATE[\s\S]*2 of 2[\s\S]*Bags out by \*8:00 AM\*[\s\S]*Faiz Saahat .* 9:00 AM/);
});
