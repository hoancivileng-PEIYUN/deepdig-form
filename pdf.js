'use strict';
// 用官方空白 PDF 套印。文字先畫在 canvas 再嵌成圖，免帶中文字型。
const FONT_STACK = '"BiauKai","DFKai-SB","Kaiti TC","STKaiti","TW-Kai","Noto Serif CJK TC","PingFang TC","Heiti TC",serif';
const PT_H = 841.92;
const SCALE = 3;
const INK = [0.05, 0.12, 0.45]; // 藍黑色，接近手寫原子筆

function rocDate(iso) { // '2026-12-03' -> {y:'115', m:'12', d:'03'}
  if (!iso) return null;
  const [Y, M, D] = iso.split('-').map(Number);
  return { y: String(Y - 1911), m: String(M), d: String(D), m2: String(M).padStart(2, '0'), d2: String(D).padStart(2, '0') };
}

function wrapLines(ctx, text, maxW) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const ch of para) {
      if (ctx.measureText(line + ch).width > maxW && line) { out.push(line); line = ch; } else line += ch;
    }
    out.push(line);
  }
  return out;
}

function textToPng(text, wPt, hPt, opt = {}) {
  const size0 = opt.size || 11, minSize = opt.minSize || 5, lh = opt.lineHeight || (opt.wrap === false ? 1.05 : 1.3);
  const pad = opt.pad ?? 1.5;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(wPt * SCALE)); c.height = Math.max(1, Math.round(hPt * SCALE));
  const ctx = c.getContext('2d');
  let size = size0, lines;
  for (; size >= minSize; size -= 0.5) {
    ctx.font = `${size * SCALE}px ${FONT_STACK}`;
    lines = opt.wrap === false ? [String(text)] : wrapLines(ctx, text, (wPt - pad * 2) * SCALE);
    const tooWide = opt.wrap === false && ctx.measureText(String(text)).width > (wPt - pad * 2) * SCALE;
    if (!tooWide && lines.length * size * lh <= hPt - pad * 2 + 0.01) break;
  }
  size = Math.max(size, minSize);
  ctx.font = `${size * SCALE}px ${FONT_STACK}`;
  ctx.fillStyle = opt.color || 'rgb(13,31,115)';
  ctx.textBaseline = 'middle';
  const blockH = lines.length * size * lh;
  let y0 = opt.valign === 'top' ? pad : (hPt - blockH) / 2;
  lines.forEach((ln, i) => {
    const w = ctx.measureText(ln).width / SCALE;
    let x = pad;
    if (opt.align === 'center') x = (wPt - w) / 2; else if (opt.align === 'right') x = wPt - pad - w;
    ctx.fillText(ln, x * SCALE, (y0 + (i + 0.5) * size * lh) * SCALE);
  });
  return dataUrlBytes(c.toDataURL('image/png')); // 同步，避免 toBlob 偶發不回呼
}

class Painter {
  constructor(doc) { this.doc = doc; }
  async text(page, rect, text, opt = {}) {
    if (text === undefined || text === null || String(text).trim() === '') return;
    const [x0, y0, x1, y1] = rect;
    const png = textToPng(String(text), x1 - x0, y1 - y0, opt);
    const img = await this.doc.embedPng(png);
    page.drawImage(img, { x: x0, y: page.getHeight() - y1, width: x1 - x0, height: y1 - y0 });
  }
  cover(page, rect) {
    const [x0, y0, x1, y1] = rect;
    page.drawRectangle({ x: x0, y: page.getHeight() - y1, width: x1 - x0, height: y1 - y0, color: PDFLib.rgb(1, 1, 1) });
  }
  check(page, box) { // box: 「□」字形的範圍
    const H = page.getHeight();
    const s = Math.min(box[2] - box[0], 10);
    const x = box[0] + 0.6, cy = (box[1] + box[3]) / 2 + 0.6;
    const col = PDFLib.rgb(...INK);
    const p = (dx, dy) => ({ x: x + dx * s, y: H - (cy + dy * s) });
    page.drawLine({ start: p(0.05, 0.0), end: p(0.4, 0.38), thickness: 1.4, color: col });
    page.drawLine({ start: p(0.4, 0.38), end: p(1.05, -0.62), thickness: 1.4, color: col });
  }
  vmark(page, rect) { // 在格子中央打勾（附表二）
    const cx = (rect[0] + rect[2]) / 2, cy = (rect[1] + rect[3]) / 2;
    this.check(page, [cx - 5, cy - 6, cx + 5, cy + 6]);
  }
  strike(page, x0, x1, y) {
    page.drawLine({ start: { x: x0, y: page.getHeight() - y }, end: { x: x1, y: page.getHeight() - y }, thickness: 1, color: PDFLib.rgb(...INK) });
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

async function loadTpl(name) {
  const res = await fetch(`templates/${name}.pdf`);
  return PDFLib.PDFDocument.load(await res.arrayBuffer());
}

async function buildF06(d) {
  const doc = await loadTpl('f06'); const P = new Painter(doc); const pg = doc.getPage(0); const c = L.f06, s = d.site;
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
  return doc;
}

async function buildTwoPage(d) {
  const f = STAGES[d.stage].form;
  const doc = await loadTpl(f); const P = new Painter(doc); const pages = doc.getPages(); const h = L.hdr2, s = d.site;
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
      const bx = Object.values(r.boxes).sort((a, b) => a[0] - b[0] || a[1] - b[1]); // 依 x 再依 y：(1)否、(2)否、其他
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
  if (dl) { P.cover(pf, ft.dlCover); await P.text(pf, ft.dlCover, `於${dl.y}年${dl.m}月${dl.d}日`, { size: 11, minSize: 6.5, pad: 0, wrap: false, align: 'center', color: '#000' }); }
  return doc;
}

async function buildF07(d) {
  const doc = await loadTpl('f07'); const P = new Painter(doc); const pg = doc.getPage(0); const c = L.f07, s = d.site, lb = d.labor || {};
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
  return doc;
}

async function buildPhotos(d, photos) {
  const doc = await PDFLib.PDFDocument.create(); const P = new Painter(doc);
  const W = 595.32, perPage = 6, nPages = Math.max(1, Math.ceil(photos.length / perPage));
  const gx0 = 50, gx1 = 545, colW = (gx1 - gx0) / 2, capH = 20, imgH = 208, top0 = 118;
  const line = PDFLib.rgb(0, 0, 0);
  for (let p = 0; p < nPages; p++) {
    const pg = doc.addPage([W, PT_H]);
    await P.text(pg, [100, 40, 495, 72], '高雄市土木技師公會', { size: 22, align: 'center', wrap: false, color: '#000' });
    await P.text(pg, [100, 72, 495, 96], '巡檢紀錄相片', { size: 16, align: 'center', wrap: false, color: '#000' });
    await P.text(pg, [430, 96, 545, 114], `${p + 1}/${nPages} 頁`, { size: 11, align: 'right', wrap: false, color: '#000' });
    for (let k = 0; k < perPage; k++) {
      const i = p * perPage + k; const col = k % 2, row = Math.floor(k / 2);
      const x0 = gx0 + col * colW, y0 = top0 + row * (capH + imgH);
      const H = pg.getHeight();
      pg.drawRectangle({ x: x0, y: H - (y0 + capH + imgH), width: colW, height: capH + imgH, borderColor: line, borderWidth: 0.7 });
      pg.drawLine({ start: { x: x0, y: H - (y0 + capH) }, end: { x: x0 + colW, y: H - (y0 + capH) }, thickness: 0.7, color: line });
      const ph = photos[i];
      if (!ph) continue;
      await P.text(pg, [x0 + 2, y0 + 1, x0 + colW - 2, y0 + capH - 1], ph.caption || '', { size: 11.5, align: 'center', wrap: false, color: '#000' });
      const bytes = new Uint8Array(await ph.blob.arrayBuffer());
      await P.image(pg, [x0 + 2, y0 + capH + 2, x0 + colW - 2, y0 + capH + imgH - 2], bytes, 'jpg');
    }
  }
  return doc;
}

async function buildMerged(d0, photos) {
  const d = { ...d0, typeNames: false, sigInsp: d0.sigInsp || null, sigComp: d0.sigComp || null };
  const out = await PDFLib.PDFDocument.create();
  const parts = [await buildF06(d), await buildPhotos(d, photos), await buildTwoPage(d)];
  if (d.includeLabor !== false) parts.push(await buildF07(d));
  for (const p of parts) {
    const pages = await out.copyPages(p, p.getPageIndices());
    pages.forEach(x => out.addPage(x));
  }
  out.setTitle(folderName(d)); out.setCreator('深開挖巡檢表單');
  return out.save();
}

function folderName(d) {
  const dt = rocDate(d.date);
  const ymd = dt ? dt.y.padStart(3, '0') + dt.m2 + dt.d2 : '日期未填';
  const clean = x => String(x || '').replace(/[\\/:*?"<>|｜\s]+/g, '').trim();
  return [ymd, STAGES[d.stage].name, clean(d.site.short)].filter(Boolean).join('_');
}
