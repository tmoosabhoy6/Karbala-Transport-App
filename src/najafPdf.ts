/** Draws the desk's KARBALA TO NAJAF sheet, one A4 landscape page per vehicle. Every measure is in points, from the Word original. */
import type { Page } from '../shared/najaf.ts';
import { pdfOf } from '../shared/pdf.ts';

const W = 842, H = 595, SCALE = 2339 / W; // 200 dpi
const TOP = 142, BOTTOM = 580, RED = '#ff0000', FAINT = '#8496b0';

export async function najafPdf(pages: Page[]): Promise<Blob> {
  await document.fonts.load('700 20px Carlito');
  const jpegs = [];
  for (const [i, page] of pages.entries()) {
    const canvas = document.createElement('canvas');
    canvas.width = W * SCALE; canvas.height = Math.round(H * SCALE);
    const g = canvas.getContext('2d')!;
    g.scale(SCALE, SCALE);
    draw(g, page, i + 1);
    const blob = await new Promise<Blob | null>(ok => canvas.toBlob(ok, 'image/jpeg', 0.92));
    if (!blob) throw new Error('image');
    jpegs.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), w: canvas.width, h: canvas.height });
  }
  return new Blob([pdfOf(jpegs)], { type: 'application/pdf' });
}

function draw(g: CanvasRenderingContext2D, page: Page, number: number) {
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  const font = (size: number) => { g.font = `700 ${size}px Carlito, Arial, sans-serif`; };
  /** One centred line of coloured words, made smaller when it is wider than the page allows. */
  const line = (words: [text: string, color: string][], baseline: number, size: number, width = 700) => {
    font(size);
    const full = words.reduce((n, [t]) => n + g.measureText(t).width, 0);
    if (full > width) font(size * width / full);
    let x = (W - Math.min(full, width)) / 2;
    for (const [t, color] of words) { g.fillStyle = color; g.fillText(t, x, baseline); x += g.measureText(t).width; }
  };

  g.fillStyle = '#d3d3d3'; g.fillRect(72, 28.7, 697, 103.7);
  g.direction = 'ltr';
  line([[page.title.toUpperCase(), RED]], 110, 85, 693);
  g.fillStyle = FAINT; g.font = '400 12px Carlito, Arial, sans-serif'; g.fillText(String(number), 798, 34);
  g.strokeStyle = FAINT; g.lineWidth = 0.5;
  for (const [x, y, y2] of [[790, 59.4, 22.4], [780.5, 71.5, 25.2], [770, 80.6, 24.4]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(827.5, y2); g.stroke(); }

  const lines = page.lines.filter(l => l.name.trim() || l.pax.trim()), driver = page.driver.trim();
  const foot = (size: number) => Math.min(59, size * 0.74);
  const height = (size: number) => lines.length * size * 1.4 + foot(size) * 1.3 * (driver ? 2 : 1);
  let size = 89;
  while (size > 10 && height(size) > BOTTOM - TOP) size--;
  let y = TOP + (BOTTOM - TOP - height(size)) / 2;
  for (const l of lines) {
    line([[l.name.trim().toUpperCase() + ' ', '#000'], [l.pax.trim(), RED], [' PAX', '#000']], y + size, size);
    y += size * 1.4;
  }
  const [, name, digits] = page.label.trim().toUpperCase().match(/^(.*?)(\d*)$/)!;
  line([[name, '#000'], [digits, RED]], y + foot(size), foot(size));
  if (driver) {
    g.direction = /[\u0600-\u06ff]/.test(driver) ? 'rtl' : 'ltr';
    g.textAlign = 'center'; g.fillStyle = '#000'; font(foot(size));
    g.fillText(driver, W / 2, y + foot(size) * 2.3, 700);
  }
}
