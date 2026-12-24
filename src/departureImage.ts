/** Draws the "Transport Barnamaj" departure image. Every measure is on a 704-wide page, drawn at double size. */
import type { DepartureCard } from '../shared/departures.ts';
import bold from './assets/dejavu-Bold.woff2';
import regular from './assets/dejavu.woff2';
import art from './assets/karbala-moalla.png';

const W = 704, L = 28, R = 676, X0 = L + 20, X1 = R - 20, SCALE = 2;
const HEAD = 198, GAP = 16, BODY = 158;
const MAROON = '#5a080e', CREAM = '#ffe096', GOLD = '#d4a646';
const PORT: Record<string, [string, string]> = { NA: ['NJF AIRPORT', 'NAJAF AIRPORT'], BA: ['BGW AIRPORT', 'BAGHDAD AIRPORT'] };

let assets: Promise<HTMLImageElement> | undefined;
const load = () => assets ??= (async () => {
  const faces = [new FontFace('Barnamaj', `url(${regular})`, { weight: '400' }), new FontFace('Barnamaj', `url(${bold})`, { weight: '700' })];
  const img = new Image();
  img.src = art;
  await Promise.all([img.decode(), ...faces.map(async f => document.fonts.add(await f.load()))]);
  return img;
})().catch(e => { assets = undefined; throw e; });

const bandHeight = (c: DepartureCard) => 68 + 12 + 50 * c.groups.length;

export async function drawDepartures(date: string, cards: DepartureCard[]): Promise<Blob> {
  const calligraphy = await load();
  const H = HEAD + GAP + cards.reduce((h, c) => h + bandHeight(c) + BODY + GAP, 0) + 12;
  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE; canvas.height = H * SCALE;
  const g = canvas.getContext('2d')!;
  g.scale(SCALE, SCALE);
  g.direction = 'ltr'; // the image stays in English when the app is in Arabic
  parchment(g, H);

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
  text(L, 50, 'Transport Barnamaj', 41, CREAM);
  text(L, 94, 'Karbala Moalla', 28, CREAM, { weight: 400 });
  const pill = `Departure ${date.slice(8)}/${date.slice(5, 7)}`;
  g.font = '700 38px Barnamaj';
  const pillWidth = g.measureText(pill).width + 36;
  round(L, 122, pillWidth, 58, 29); g.fillStyle = CREAM; g.fill();
  text(L + 18, 151, pill, 38, MAROON);
  g.drawImage(calligraphy, R - 156, 40, 160, 160 * calligraphy.height / calligraphy.width);

  let y = HEAD + GAP;
  for (const c of cards) {
    const band = bandHeight(c), height = band + BODY;
    round(L, y, R - L, band, [20, 20, 0, 0]); g.fillStyle = MAROON; g.fill();
    round(L + 1.5, y + 1.5, R - L - 3, height - 3, 18.5); g.strokeStyle = MAROON; g.lineWidth = 3; g.stroke();
    const [short, full] = PORT[c.port] ?? ['', 'DEPARTURE'];
    if (c.flight) {
      const used = text(X1, y + 35, short, 27, CREAM, { right: true });
      text(X0, y + 35, c.flight, 40, CREAM, { width: X1 - X0 - used - 20 });
    } else text(X0, y + 35, full, 40, CREAM);
    rect(X0, y + 67, X1 - X0, 2, GOLD);
    c.groups.forEach(([name, pax], i) => {
      const at = y + 98 + 50 * i;
      const used = text(X1, at, `${pax} PAX`, 34, CREAM, { right: true });
      text(X0, at, name, 40, CREAM, { width: X1 - X0 - used - 20 });
    });
    [['Location', c.location], ['Vehicle', c.vehicle], ['Time', c.time]].forEach(([label, value], i) => {
      const at = y + band + 32 + 47 * i;
      if (i) rect(X0, at - 24, X1 - X0, 1, GOLD);
      text(X0, at, label, 25, MAROON, { weight: 400 });
      text(X0 + 142, at, value, 32, MAROON, { width: X1 - X0 - 142 });
    });
    y += height + GAP;
  }
  return new Promise((ok, no) => canvas.toBlob(b => b ? ok(b) : no(new Error('image')), 'image/jpeg', 0.95));
}

/** Soft blotches and grain, darker towards the sides. Seeded, so a redraw looks the same. */
function parchment(g: CanvasRenderingContext2D, H: number) {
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
