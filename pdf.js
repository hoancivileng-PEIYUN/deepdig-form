'use strict';
// 官方空白 PDF 套印。嵌入全字庫正楷體（TW-Kai）子集，輸出可選取的純黑文字。
const PT_H = 841.92;
const INK = PDFLib.rgb(0, 0, 0);

let kaiBytesPromise = null;
function loadKaiBytes() {
  if (!kaiBytesPromise) {
    kaiBytesPromise = fetch(new URL('fonts/TW-Kai-L1.woff', document.baseURI))
      .then(r => { if (!r.ok) throw new Error('無法載入楷體字型'); return r.arrayBuffer(); })
      .then(buf => new Uint8Array(buf));
  }
  return kaiBytesPromise;
}
if (typeof document !== 'undefined') loadKaiBytes().catch(() => {});

async function makePainter(doc) {
  if (typeof fontkit === 'undefined') throw new Error('找不到 fontkit，無法嵌入中文字型');
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await loadKaiBytes(), { subset: true });
  return new Painter(doc, font);
}

function wrapLines(font, text, maxW, size) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const ch of para) {
      const next = line + ch;
      if (line && font.widthOfTextAtSize(next, size) > maxW) { out.push(line); line = ch; }
      else line = next;
    }
    out.push(line);
  }
  return out;
}

function charsetOf(font) {
  if (!font._cs) font._cs = new Set(font.getCharacterSet());
  return font._cs;
}
const CHAR_FB = {
  '\u2018': "'", '\u2019': "'", '\u201A': "'", '\u201C': '"', '\u201D': '"', '\u201E': '"',
  '\u2013': '-', '\u2014': '-', '\u2015': '-', '\u2212': '-',
  '\u2026': '...', '\u00B7': '·', '\u30FB': '·',
  '\uFF0B': '+', '\uFF1D': '=', '\uFF0D': '-',
};
function fitText(font, text) {
  const set = charsetOf(font);
  let out = '';
  for (const ch of String(text)) {
    if (set.has(ch.codePointAt(0))) { out += ch; continue; }
    const fb = CHAR_FB[ch];
    if (!fb) continue;
    for (const x of fb) if (set.has(x.codePointAt(0))) out += x;
  }
  return out;
}

function midFromBaseline(font, size) {
  const fk = font.embedder && font.embedder.font;
  const upm = (fk && fk.unitsPerEm) || 1024;
  const asc = (fk && fk.ascent) || 820;
  const desc = (fk && fk.descent) || -204;
  return ((asc + desc) / 2 / upm) * size;
}

class Painter {
  constructor(doc, font) { this.doc = doc; this.font = font; }
  async text(page, rect, text, opt = {}) {
    if (text === undefined || text === null || String(text).trim() === '') return;
    const font = this.font;
    const raw = fitText(font, String(text));
    if (!raw.trim()) return;
    const [x0, y0, x1, y1] = rect;
    const wPt = x1 - x0, hPt = y1 - y0;
    const size0 = opt.size || 11, minSize = opt.minSize || 5;
    const lh = opt.lineHeight || (opt.wrap === false ? 1.05 : 1.3);
    const pad = opt.pad ?? 1.5;
    const maxW = Math.max(1, wPt - pad * 2);
    let size = size0, lines;
    for (; size >= minSize; size -= 0.5) {
      lines = opt.wrap === false ? [raw] : wrapLines(font, raw, maxW, size);
      const tooWide = opt.wrap === false && font.widthOfTextAtSize(raw, size) > maxW;
      if (!tooWide && lines.length * size * lh <= hPt - pad * 2 + 0.01) break;
    }
    size = Math.max(size, minSize);
    if (opt.wrap === false) lines = [raw];
    else lines = wrapLines(font, raw, maxW, size);
    const blockH = lines.length * size * lh;
    const yTop = opt.valign === 'top' ? pad : (hPt - blockH) / 2;
    const H = page.getHeight();
    const mid = midFromBaseline(font, size);
    const color = INK;
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      if (!ln) continue;
      const tw = font.widthOfTextAtSize(ln, size);
      let x = x0 + pad;
      if (opt.align === 'center') x = x0 + (wPt - tw) / 2;
      else if (opt.align === 'right') x = x1 - pad - tw;
      const midY = y0 + yTop + (i + 0.5) * size * lh;
      const y = H - midY - mid;
      page.drawText(ln, { x, y, size, font, color });
    }
  }
  cover(page, rect) {
    const [x0, y0, x1, y1] = rect;
    page.drawRectangle({ x: x0, y: page.getHeight() - y1, width: x1 - x0, height: y1 - y0, color: PDFLib.rgb(1, 1, 1) });
  }
  check(page, box) { // box: 「□」字形的範圍
    const H = page.getHeight();
    const s = Math.min(box[2] - box[0], 10);
    const x = box[0] + 0.6, cy = (box[1] + box[3]) / 2 + 0.6;
    const p = (dx, dy) => ({ x: x + dx * s, y: H - (cy + dy * s) });
    page.drawLine({ start: p(0.05, 0.0), end: p(0.4, 0.38), thickness: 1.4, color: INK });
    page.drawLine({ start: p(0.4, 0.38), end: p(1.05, -0.62), thickness: 1.4, color: INK });
  }
  vmark(page, rect) { // 在格子中央打勾（附表二）
    const cx = (rect[0] + rect[2]) / 2, cy = (rect[1] + rect[3]) / 2;
    this.check(page, [cx - 5, cy - 6, cx + 5, cy + 6]);
  }
  strike(page, x0, x1, y) {
    page.drawLine({ start: { x: x0, y: page.getHeight() - y }, end: { x: x1, y: page.getHeight() - y }, thickness: 1, color: INK });
  }
  async image(page, rect, bytes, type = 'png') {
    if (!bytes) return;
    const img = type === 'png' ? await this.doc.embedPng(bytes) : await this.doc.embedJpg(bytes);
    const [x0, y0, x1, y1] = rect, w = x1 - x0, h = y1 - y0;
    const k = Math.min(w / img.width, h / img.height);
    const iw = img.width * k, ih = img.height * k;
    page.drawImage(img, { x: x0 + (w - iw) / 2, y: page.getHeight() - y0 - (h + ih) / 2, width: iw, height: ih });
  }
}

function dataUrlBytes(u) {
  if (!u) return null;
  const b = atob(u.split(',')[1]);
  const a = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
  return a;
}


async function loadTplPages(out, name) {
  const res = await fetch(new URL(`templates/${name}.pdf`, document.baseURI));
  const src = await PDFLib.PDFDocument.load(await res.arrayBuffer());
  const pages = await out.copyPages(src, src.getPageIndices());
  pages.forEach(pg => out.addPage(pg));
  return pages;
}

async function fillF06(P, pg, d) {
  const c = L.f06, s = d.site;
  await P.text(pg, c.permitYear, s.permitYear, { align: 'center', wrap: false });
  await P.text(pg, c.permitNo, s.permitNo, { align: 'center', wrap: false });
  await P.text(pg, c.owner, s.owner, { size: 10 });
  await P.text(pg, c.contractor, s.contractor, { size: 10 });
  await P.text(pg, c.supervisor, s.supervisor, { size: 10 });
  await P.text(pg, c.progress, d.progress, { size: 11 });
  const dt = rocDate(d.date);
  if (dt) { await P.text(pg, c.dateY, dt.y, { align: 'center', wrap: false }); await P.text(pg, c.dateM, dt.m, { align: 'center', wrap: false }); await P.text(pg, c.dateD, dt.d, { align: 'center', wrap: false }); }
  await P.text(pg, c.district, s.district, { align: 'center', wrap: false });
  await P.text(pg, c.address, s.address, { size: 11 });
  await P.text(pg, c.sugg, d.sugg06 || d.sugg, { size: 13, valign: 'top', lineHeight: 1.6, pad: 4 });
  if (d.sigInsp) await P.image(pg, [162, 660, 330, 706], dataUrlBytes(d.sigInsp));
  else await P.text(pg, [c.insp[0], c.insp[1] + 10, c.insp[0] + 150, c.insp[3] - 8], d.inspName && d.typeNames ? d.inspName : '', { size: 13 });
  const dl = rocDate(d.deadline);
  if (dl) { await P.text(pg, c.dlY, dl.y, { align: 'center', wrap: false }); await P.text(pg, c.dlM, dl.m, { align: 'center', wrap: false }); await P.text(pg, c.dlD, dl.d, { align: 'center', wrap: false }); }
}

async function fillTwoPage(P, pages, d) {
  const f = STAGES[d.stage].form;
  const h = L.hdr2, s = d.site;
  const p0 = pages[0];
  await P.text(p0, h.permitYear, s.permitYear, { align: 'center', wrap: false });
  await P.text(p0, h.permitNo, s.permitNo, { align: 'center', wrap: false });
  await P.text(p0, h.owner, s.owner, { size: 11 });
  await P.text(p0, h.contractor, s.contractor, { size: 11 });
  await P.text(p0, h.supervisor, s.supervisor, { size: 11 });
  await P.text(p0, h.progress, d.progress, { size: 11 });
  await P.text(p0, h.district, s.district, { align: 'center', wrap: false, size: 10 });
  await P.text(p0, h.address, s.address, { size: 11 });
  const dt = rocDate(d.date);
  if (dt) { P.cover(p0, h.dateCover); await P.text(p0, h.dateCover, `${dt.y}年${dt.m}月${dt.d}日`, { size: 11, wrap: false, align: 'center' }); }
  for (const it of ITEMS[f]) {
    const r = ROWS[f][it.code], v = (d.items && d.items[it.code]) || {}, pg = pages[r.page];
    const T = r.top, B = r.bot;
    if (it.kind === 'ref') continue;
    if (v.point) await P.text(pg, [83, B - 22, 246, B - 1.5], v.point, { size: 10 });
    if (it.kind === 'judge' && !it.nodesign) {
      await P.text(pg, [248.5, T + 15, 296.5, B - 1.5], v.design, { size: 10, align: 'center' });
      await P.text(pg, [298, T + 15, 353.5, B - 1.5], v.check, { size: 10, align: 'center' });
    }
    if (it.kind === 'judge2') {
      const sub = r.sub;
      const d1 = sub.find(q => q[0] < 280 && q[4] === '(1)'), d2 = sub.find(q => q[0] < 280 && q[4] === '(2)');
      const c1 = sub.find(q => q[0] > 280 && q[4] === '(1)'), c2 = sub.find(q => q[0] > 280 && q[4] === '(2)');
      await P.text(pg, [d1[2] + 0.5, d1[1] - 2.5, 296.5, d1[3] + 2.5], v.design1, { size: 9, wrap: false });
      await P.text(pg, [d2[2] + 0.5, d2[1] - 2.5, 296.5, d2[3] + 2.5], v.design2, { size: 9, wrap: false });
      await P.text(pg, [c1[2] + 0.5, c1[1] - 2.5, 353.5, c1[3] + 2.5], v.check1, { size: 9, wrap: false });
      await P.text(pg, [c2[2] + 0.5, c2[1] - 2.5, 353.5, c2[3] + 2.5], v.check2, { size: 9, wrap: false });
    }
    if (it.kind === 'judge' || it.kind === 'judge2') { if (v.judge) P.check(pg, r.boxes[v.judge]); }
    if (it.kind === 'yn') { if (v.yn) P.check(pg, r.boxes[v.yn]); }
    if (it.kind === 'road') {
      const bx = Object.values(r.boxes).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      if (v.r1 === 'no') P.check(pg, bx[0]);
      if (v.r2 === 'no') P.check(pg, bx[1]);
      if (v.other) P.check(pg, bx[2]);
    }
    const top = (it.kind === 'yn' || it.kind === 'road') ? T + 14 : T + 1.5;
    await P.text(pg, [440.5, top, 573, B - 1.5], v.remark, { size: 11 });
  }
  const ft = L.foot2[f], pf = pages[ft.page];
  await P.text(pf, ft.sugg, d.sugg, { size: 13, valign: 'top', lineHeight: 1.6, pad: 4 });
  if (d.sigInsp) await P.image(pf, ft.insp, dataUrlBytes(d.sigInsp));
  else if (d.typeNames) await P.text(pf, ft.insp, d.inspName, { size: 12 });
  if (d.sigComp) await P.image(pf, ft.comp, dataUrlBytes(d.sigComp));
  else if (d.typeNames) await P.text(pf, ft.comp, d.compName, { size: 12 });
  await P.text(pf, ft.title, d.compTitle, { size: 11, wrap: false });
  const dl = rocDate(d.deadline);
  if (dl) { P.cover(pf, ft.dlCover); await P.text(pf, ft.dlCover, `於${dl.y}年${dl.m}月${dl.d}日`, { size: 11, minSize: 6.5, pad: 0, wrap: false, align: 'center' }); }
}

async function fillF07(P, pg, d) {
  const c = L.f07, s = d.site, lb = d.labor || {};
  await P.text(pg, c.no, lb.no, { size: 10 });
  const dt = rocDate(d.date);
  if (dt) { await P.text(pg, c.dateY, dt.y, { align: 'center', wrap: false }); await P.text(pg, c.dateM, dt.m, { align: 'center', wrap: false }); await P.text(pg, c.dateD, dt.d, { align: 'center', wrap: false }); }
  await P.text(pg, c.permitYear, s.permitYear, { align: 'center', wrap: false, size: 9 });
  await P.text(pg, c.permitNo, s.permitNo, { align: 'center', wrap: false, size: 9 });
  await P.text(pg, c.position, lb.position || d.progress, { size: 11, align: 'center' });
  await P.text(pg, c.owner, s.owner, { size: 10 });
  await P.text(pg, c.contractor, s.contractor, { size: 10 });
  if (d.sigInsp && lb.sigInInspector) await P.image(pg, c.inspector, dataUrlBytes(d.sigInsp));
  else await P.text(pg, c.inspector, d.inspName, { size: 10, align: 'center' });
  const res = lb.res || {}, notes = lb.notes || {};
  for (const grp of LABOR) for (const [code, , y0, y1] of grp.items) {
    const v = res[code];
    if (v === 'yes') P.vmark(pg, [c.colYes[0], y0, c.colYes[1], y1]);
    else if (v === 'fix') P.vmark(pg, [c.colFix[0], y0, c.colFix[1], y1]);
    else if (v === 'na') { P.strike(pg, c.itemX[0] + 2, c.itemX[1] - 2, (y0 + y1) / 2); }
    if (notes[code]) await P.text(pg, [c.colNote[0] + 1, y0 + 1, c.colNote[1] - 1, y1 - 1], notes[code], { size: 8 });
  }
  await P.text(pg, c.defects, lb.defects, { size: 9 });
  const dl = rocDate(lb.deadline);
  if (dl) { await P.text(pg, c.dlY, dl.y, { align: 'center', wrap: false, size: 9 }); await P.text(pg, c.dlM, dl.m, { align: 'center', wrap: false, size: 9 }); await P.text(pg, c.dlD, dl.d, { align: 'center', wrap: false, size: 9 }); }
}

async function fillPhotos(P, doc, d, photos) {
  const W = 595.32, perPage = 6, nPages = Math.max(1, Math.ceil(photos.length / perPage));
  const gx0 = 50, gx1 = 545, colW = (gx1 - gx0) / 2, capH = 20, imgH = 208, top0 = 118;
  const line = PDFLib.rgb(0, 0, 0);
  for (let p = 0; p < nPages; p++) {
    const pg = doc.addPage([W, PT_H]);
    await P.text(pg, [100, 40, 495, 72], '高雄市土木技師公會', { size: 22, align: 'center', wrap: false });
    await P.text(pg, [100, 72, 495, 96], '巡檢紀錄相片', { size: 16, align: 'center', wrap: false });
    await P.text(pg, [430, 96, 545, 114], `${p + 1}/${nPages} 頁`, { size: 11, align: 'right', wrap: false });
    for (let k = 0; k < perPage; k++) {
      const i = p * perPage + k; const col = k % 2, row = Math.floor(k / 2);
      const x0 = gx0 + col * colW, y0 = top0 + row * (capH + imgH);
      const H = pg.getHeight();
      pg.drawRectangle({ x: x0, y: H - (y0 + capH + imgH), width: colW, height: capH + imgH, borderColor: line, borderWidth: 0.7 });
      pg.drawLine({ start: { x: x0, y: H - (y0 + capH) }, end: { x: x0 + colW, y: H - (y0 + capH) }, thickness: 0.7, color: line });
      const ph = photos[i];
      if (!ph) continue;
      await P.text(pg, [x0 + 2, y0 + 1, x0 + colW - 2, y0 + capH - 1], ph.caption || '', { size: 11.5, align: 'center', wrap: false });
      const bytes = new Uint8Array(await ph.blob.arrayBuffer());
      await P.image(pg, [x0 + 2, y0 + capH + 2, x0 + colW - 2, y0 + capH + imgH - 2], bytes, 'jpg');
    }
  }
}

async function buildMerged(d0, photos) {
  const d = { ...d0, typeNames: false, sigInsp: d0.sigInsp || null, sigComp: d0.sigComp || null };
  const out = await PDFLib.PDFDocument.create();
  const P = await makePainter(out);
  const [p06] = await loadTplPages(out, 'f06');
  await fillF06(P, p06, d);
  await fillPhotos(P, out, d, photos);
  const two = await loadTplPages(out, STAGES[d.stage].form);
  await fillTwoPage(P, two, d);
  if (d.includeLabor !== false) {
    const [p07] = await loadTplPages(out, 'f07');
    await fillF07(P, p07, d);
  }
  out.setTitle(folderName(d)); out.setCreator('深開挖巡檢表單');
  return out.save();
}

function rocDate(iso) { // '2026-12-03' -> {y:'115', m:'12', d:'03'}
  if (!iso) return null;
  const [Y, M, D] = iso.split('-').map(Number);
  return { y: String(Y - 1911), m: String(M), d: String(D), m2: String(M).padStart(2, '0'), d2: String(D).padStart(2, '0') };
}

function folderName(d) {
  const dt = rocDate(d.date);
  const ymd = dt ? dt.y.padStart(3, '0') + dt.m2 + dt.d2 : '日期未填';
  const clean = x => String(x || '').replace(/[\\/:*?"<>|｜\s]+/g, '').trim();
  return [ymd, STAGES[d.stage].name, clean(d.site.short)].filter(Boolean).join('_');
}
