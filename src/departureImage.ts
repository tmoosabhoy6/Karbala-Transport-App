/** Draws the "Transport Barnamaj" departure image, drawn at double size. The page widens, and takes two columns,
 *  until it is no taller than TALL: a WhatsApp chat cuts the top and bottom off a taller picture. */
import { drop, type Notice } from '../shared/notices.ts';
import type { DepartureCard } from '../shared/departures.ts';
import bold from './assets/dejavu-Bold.woff2';
import regular from './assets/dejavu.woff2';
import art from './assets/karbala-moalla.png';

const TALL = 1.25, WIDTHS = [704, 880]; // the narrowest page for one and for two columns
const L = 28, PAD = 20, SCALE = 2, HEAD = 120, GAP = 16, ROW = 47, UNDER = 36;
const MAROON = '#5a080e', CREAM = '#ffe096', GOLD = '#d4a646';
const PORT: Record<string, string> = { NA: 'NAJAF AIRPORT', BA: 'BAGHDAD AIRPORT' };

let assets: Promise<HTMLImageElement> | undefined;
const load = () => assets ??= (async () => {
  const faces = [new FontFace('Barnamaj', `url(${regular})`, { weight: '400' }), new FontFace('Barnamaj', `url(${bold})`, { weight: '700' })];
  const img = new Image();
  img.src = art;
  await Promise.all([img.decode(), ...faces.map(async f => document.fonts.add(await f.load()))]);
  return img;
})().catch(e => { assets = undefined; throw e; });

export async function drawNotice({ title, audience, cards = [], rows: steps, note }: Notice): Promise<Blob> {
  const calligraphy = await load();
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d')!;
  const measure = (s: string, size: number, weight = 700) => { g.font = `${weight} ${size}px Barnamaj`; return g.measureText(s).width; };

  // what does not fit beside its neighbour goes on a line of its own, at full size
  const plan = (c: DepartureCard, w: number) => {
    const inner = w - 2 * PAD, port = PORT[c.port] ?? '';
    const portUnder = Boolean(c.flight) && measure(c.flight, 40) + 20 + measure(port, 27) > inner;
    const rows = [
      { label: 'Bags out by', from: '', value: c.bags, pill: '' },
      { label: 'Leaves ', from: c.location, value: c.time, pill: '' },
      { label: 'Vehicle', from: '', value: c.vehicle, pill: '' },
      ...c.flies ? [{ label: 'Planned flight', from: '', value: c.flies, pill: c.fliesOn }] : [], // the other day stands out in its own pill
    ].map(r => {
      const width = measure(r.value, 32), room = r.pill ? 172 : 0;
      return { ...r, width, room, under: measure(r.label, 25, r.label === 'Bags out by' ? 700 : 400) + measure(r.from, 25) + 12 + width + room > inner };
    });
    const band = 80 + 50 * c.groups.length + (portUnder ? UNDER : 0);
    return { c, port, portUnder, rows, band, height: band + 17 + rows.reduce((h, r) => h + ROW + (r.under ? UNDER : 0), 0) };
  };
  const stepHeight = (value: string) => 110 + (value.split('\n').length - 1) * 48;
  const intro = cards.length ? 126 : 66 + steps.reduce((h, [, v]) => h + stepHeight(v) + GAP, 0);
  const layout = (columns: number) => {
    for (let W = WIDTHS[columns - 1]; ; W += 8) {
      const lines = [];
      for (let i = 0; i < cards.length; i += columns) {
        const some = cards.slice(i, i + columns), w = (W - 2 * L - GAP * (some.length - 1)) / some.length;
        const plans = some.map(c => plan(c, w));
        lines.push({ w, plans, height: Math.max(...plans.map(p => p.height)) });
      }
      const H = HEAD + intro + GAP + lines.reduce((h, l) => h + l.height + GAP, 0) + 12;
      if (H <= W * TALL) return { W, H, lines };
    }
  };
  const [one, two] = [layout(1), layout(2)];
  const { W, H, lines } = one.W <= two.W ? one : two; // the narrower page has the larger text
  const R = W - L;

  canvas.width = W * SCALE; canvas.height = H * SCALE;
  g.scale(SCALE, SCALE);
  g.direction = 'ltr'; // the image stays in English when the app is in Arabic
  parchment(g, W, H);

  const text = (x: number, y: number, s: string, size: number, color: string, o: { weight?: number; right?: boolean; width?: number } = {}) => {
    const font = (n: number) => { g.font = `${o.weight ?? 700} ${n}px Barnamaj, Tahoma, sans-serif`; };
    font(size);
    const w = g.measureText(s).width;
    if (o.width && w > o.width) font(size *= o.width / w);
    g.fillStyle = color;
    g.textAlign = o.right ? 'right' : 'left';
    g.fillText(s, x, y + size * 0.365); // half the height of the capitals
    return g.measureText(s).width;
  };
  const rect = (x: number, y: number, w: number, h: number, color: string) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
  const round = (x: number, y: number, w: number, h: number, r: number | number[]) => { g.beginPath(); g.roundRect(x, y, w, h, r); };

  rect(0, 0, W, HEAD, MAROON);
  rect(0, HEAD - 2, W, 4, GOLD);
  g.strokeStyle = GOLD; g.lineWidth = 2;
  g.strokeRect(10, 10, W - 20, H - 20);
  for (const [x, y] of [[10, 10], [W - 10, 10], [10, H - 10], [W - 10, H - 10], [W / 2, HEAD]]) {
    g.save(); g.translate(x, y); g.rotate(Math.PI / 4); rect(-5, -5, 10, 10, GOLD); g.restore();
  }
  const available = R - L;
  text(L, 44, title, 44, CREAM, { width: available - 112 });
  text(L, 90, audience, 30, '#fff', { width: available });
  g.drawImage(calligraphy, R - 94, 19, 94, 94 * calligraphy.height / calligraphy.width);

  let y = HEAD + GAP;
  if (cards.length) {
    text(L, y + 12, note, 30, MAROON, { width: available });
    drop.forEach((s, i) => text(L, y + 52 + i * 36, s, 30, MAROON));
    y += intro;
  } else {
    steps.forEach(([label, value], i) => {
      const parts = value.split('\n'), h = stepHeight(value);
      round(L, y, available, h, 14);
      g.fillStyle = i ? '#fff4db' : MAROON;
      g.fill();
      const width = available - 2 * PAD;
      text(L + PAD, y + 26, label, 29, i ? MAROON : CREAM, { width, weight: 400 });
      parts.forEach((part, j) => text(L + PAD, y + 74 + j * 48, part, i ? 40 : 52, i ? MAROON : '#fff', { width }));
      y += h + GAP;
    });
    text(L, y + 24, note, 28, MAROON, { width: available });
  }
  for (const line of lines) {
    line.plans.forEach(({ c, port, portUnder, rows, band, height }, column) => {
      const left = L + column * (line.w + GAP), X0 = left + PAD, X1 = left + line.w - PAD, inner = X1 - X0;
      const spare = (line.height - height) / rows.length; // a shorter card spreads out to its neighbour's height
      round(left, y, line.w, band, [20, 20, 0, 0]); g.fillStyle = MAROON; g.fill();
      round(left + 1.5, y + 1.5, line.w - 3, line.height - 3, 18.5); g.strokeStyle = MAROON; g.lineWidth = 3; g.stroke();
      text(X0, y + 35, c.flight || port || 'DEPARTURE', 40, CREAM, { width: inner });
      if (c.flight) text(portUnder ? X0 : X1, y + 35 + (portUnder ? UNDER : 0), port, 27, CREAM, { right: !portUnder });
      const under = y + 67 + (portUnder ? UNDER : 0);
      rect(X0, under, inner, 2, GOLD);
      c.groups.forEach(([name, pax], i) => {
        const at = under + 31 + 50 * i;
        const used = text(X1, at, `${pax} PAX`, 34, CREAM, { right: true });
        text(X0, at, name, 40, CREAM, { width: inner - used - 20 });
      });
      let at = y + band + 32 + spare / 2;
      rows.forEach((r, i) => {
        if (i) rect(X0, at - 24 - spare / 2, inner, 1, GOLD);
        if (!i) rect(X0 - 6, at - 22, inner + 12, ROW + (r.under ? UNDER : 0) - 3, '#fff4db');
        const label = text(X0, at, r.label, 25, MAROON, { weight: i ? 400 : 700 });
        text(X0 + label, at, r.from, 25, MAROON, { width: inner - label });
        if (r.pill) {
          round(X1 - 160, at - 18, 160, 36, 18); g.fillStyle = MAROON; g.fill();
          text(X1 - 80 - measure(r.pill, 25) / 2, at, r.pill, 25, CREAM);
        }
        if (r.under) at += UNDER;
        const x = Math.max(X0, X1 - (r.under ? 0 : r.room) - r.width);
        text(x, at, r.value, 32, MAROON, { width: X1 - x });
        at += ROW + spare;
      });
    });
    y += line.height + GAP;
  }
  return new Promise((ok, no) => canvas.toBlob(b => b ? ok(b) : no(new Error('image'))));
}

/** Soft blotches and grain, darker towards the sides. Seeded, so a redraw looks the same. */
function parchment(g: CanvasRenderingContext2D, W: number, H: number) {
  let seed = 7;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  g.fillStyle = '#ffdd8f'; g.fillRect(0, 0, W, H);
  g.imageSmoothingQuality = 'high';
  for (const [cell, strength] of [[90, 80], [24, 45], [5, 26], [1, 18]]) {
    const n = document.createElement('canvas');
    n.width = Math.ceil(W / cell) + 1; n.height = Math.ceil(H / cell) + 1;
    const c = n.getContext('2d')!, px = c.createImageData(n.width, n.height);
    for (let i = 0; i < px.data.length; i += 4) px.data.set([230, 166, 66, random() * strength], i);
    c.putImageData(px, 0, 0);
    g.drawImage(n, 0, 0, n.width * cell, n.height * cell);
  }
  const side = g.createLinearGradient(0, 0, W, 0);
  for (const [at, a] of [[0, 0.5], [0.12, 0.08], [0.5, 0], [0.88, 0.08], [1, 0.5]]) side.addColorStop(at, `rgba(230,166,66,${a})`);
  g.fillStyle = side; g.fillRect(0, 0, W, H);
}
