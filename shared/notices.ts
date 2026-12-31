import { orderClock } from './accounts.ts';
import { addDays } from './barnamaj.ts';
import type { DepartureCard } from './departures.ts';

export const usual = {
  start: '13:00', end: '14:00', bags: '20:30', board: '08:00', leave: '08:30',
  coaster: 'Faiz Saahat', bus: '', baghdad: '08:00', zikr: '08:00', karbala: '08:15',
};

export interface Notice {
  id: string;
  title: string;
  audience: string;
  rows: [string, string][];
  note: string;
  cards?: DepartureCard[];
  brief?: string;
}

export const drop = ['Faiz • Outside your room', 'Hotel • In your hotel lobby'];
const clock = (time: string) => orderClock(time, 'en', true);
const place = (location: string) => location === 'Faiz' ? 'Faiz Saahat' : location;

const dayLabel = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', {
  weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
});

export function notices(date: string, times: typeof usual, afterZikr: boolean, cards: DepartureCard[], update: boolean): Notice[] {
  const day = dayLabel(date), eve = dayLabel(addDays(date, -1));
  const { start, end, bags, board, leave, bus, coaster, baghdad, zikr, karbala } = times;
  const window = clock(start) + ' – ' + clock(end);
  const stops = bus.trim() ? 'Coaster • ' + coaster.trim() + '\nBus • ' + bus.trim() : coaster.trim();
  const boarding = 'Board ' + clock(board) + '   /   Leave ' + clock(leave);
  const list: Notice[] = [
    { id: 'tags', title: 'Collect bag tags', audience: 'Airport departures + Najaf subvenue • ' + day,
      rows: [['Collect on ' + eve, window], ['Go to', 'Transportation Office'],
        ['When to put bags out', 'Najaf subvenue • ' + eve + ' ' + clock(bags) + '\nAirport • 1 hour before pickup'],
        ['Where to leave tagged bags', drop.join('\n')]],
      brief: `*Airport departures + Najaf subvenue • ${day}*
*Collect tags • ${eve} • ${window}*
Transportation Office • Tag every bag.

*Bags out • Najaf subvenue* — ${eve} at ${clock(bags)}
*Bags out • Airport* — 1 hour before your vehicle leaves
${drop.join('\n')}`,
      note: 'Tag every bag • Pickup means vehicle departure.' },
    { id: 'najaf', title: 'Karbala → Najaf', audience: 'Subvenue only • ' + day,
      rows: [['Put tagged bags out • ' + eve, clock(bags)], ['Where to leave bags', drop.join('\n')],
        [day, boarding],
        ['Board at', stops]],
      brief: `*Najaf subvenue • ${day}*\n${boarding}\nBoard at ${stops}`,
      note: 'Find your group and vehicle in the Najaf PDF.' },
  ];
  const size = 2; // Keep the times readable in a chat preview.
  for (let i = 0; i < cards.length; i += size) {
    const page = i / size + 1, count = Math.ceil(cards.length / size);
    const title = (update ? 'UPDATE • ' : '') + 'Airport departures';
    list.push({ id: 'airport-' + page, title,
      brief: page === 1 ? `*${title} • ${day}*\nFind your group in the airport images for your bag deadline and pickup point.` : '',
      audience: day + (count > 1 ? '   •   ' + page + ' of ' + count : ''),
      cards: cards.slice(i, i + size).map(c => ({ ...c, location: place(c.location) })),
      rows: [], note: 'Tagged bags out 1 hour before vehicle pickup.' });
  }
  list.push(
    { id: 'baghdad', title: 'Baghdad Atraaf', audience: 'Ziyarat buses only • ' + day,
      rows: [['Buses leave', clock(baghdad)], ['Board near', 'Al Emarah Hotel'], ['Bring', 'Visa / passport, masallo\n& blue Mansak No. 3']],
      note: 'Check your bus number in the Baghdad PDF.' },
    { id: 'karbala', title: 'Karbala Atraaf', audience: 'Ziyarat coasters only • ' + day,
      rows: [...(afterZikr ? [['Zikr at Najmi Masjid', clock(zikr)] as [string, string]] : []),
        ['Coasters leave', afterZikr ? 'After zikr' : clock(karbala)], ['Board outside Faiz main entrance', 'Mujamma Kawthar']],
      note: 'Bring blue Mansak No. 3 • Check the coaster PDF.' },
  );
  return list;
}

export function caption(n: Notice) {
  const lines = [`*${n.title} • ${n.audience}*`];
  for (const [label, value] of n.rows) lines.push(label + '\n' + value.split('\n').map(v => '*' + v + '*').join('\n'));
  if (n.cards) {
    lines.push('Samaan par tag lagavi ne *gaari na waqt si 1 kalaak pehla* rakhi de.', ...drop);
    for (const c of n.cards) lines.push(`\n*${[c.flight, c.port === 'BA' ? 'Baghdad' : c.port === 'NA' ? 'Najaf' : '', c.groups.map(([g, p]) => g + ' (' + p + ')').join(', ')].filter(Boolean).join(' • ')}*
Bags out by *${c.bags}*
${c.vehicle} leaves *${c.location} • ${c.time}*`);
  } else lines.push(n.note);
  if (n.id === 'tags') lines.splice(1, 0, 'Airport ane Najaf subvenue na sagla zaireen darek bag par tag lagave.');
  if (n.id === 'baghdad') lines.push('Not going? Tell your group leader or Ziyarat Orientation before Maghrib.');
  return lines.join('\n');
}

/** A short, searchable message for the whole album. Keep individual flight lists on their pages. */
export function summary(posts: Notice[]) {
  const tags = posts.some(n => n.id === 'tags');
  return posts.map(n => {
    if (!tags && n.id === 'najaf') return caption(n);
    if (!tags && n.cards && n.brief) return [n.brief, n.note, ...drop].join('\n');
    return n.brief ?? caption(n);
  }).filter(Boolean).join('\n\n');
}
