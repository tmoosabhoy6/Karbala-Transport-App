/** A PDF of full-page JPEGs on A4 landscape. The pages are drawn by the browser, which shapes the Arabic. */
export function pdfOf(pages: { jpeg: Uint8Array; w: number; h: number }[]): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = [], at: number[] = [];
  let size = 0;
  const add = (x: string | Uint8Array) => { const b = typeof x === 'string' ? new TextEncoder().encode(x) : x; parts.push(b); size += b.length; };
  const obj = (...body: (string | Uint8Array)[]) => { at.push(size); add(`${at.length} 0 obj\n`); body.forEach(add); add('\nendobj\n'); };
  add('%PDF-1.4\n');
  obj('<</Type/Catalog/Pages 2 0 R>>');
  obj(`<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`);
  pages.forEach(({ jpeg, w, h }, i) => {
    const n = 3 + i * 3, draw = 'q 842 0 0 595 0 0 cm /I Do Q';
    obj(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 842 595]/Resources<</XObject<</I ${n + 2} 0 R>>>>/Contents ${n + 1} 0 R>>`);
    obj(`<</Length ${draw.length}>>stream\n${draw}\nendstream`);
    obj(`<</Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpeg.length}>>stream\n`, jpeg, '\nendstream');
  });
  const xref = size;
  add(`xref\n0 ${at.length + 1}\n0000000000 65535 f \n${at.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  add(`trailer<</Size ${at.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(size);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
