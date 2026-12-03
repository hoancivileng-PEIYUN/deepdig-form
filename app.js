'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const TABS = ['basic', 'items', 'sugg', 'labor', 'photos', 'export'];
let cur = null, photos = [], tab = 'basic', saveTimer = null, built = null;

function toast(msg, ms = 2200) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.add('hidden'), ms); }
function todayISO() { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); }
function rocText(iso) { const r = rocDate(iso); return r ? `民國 ${r.y} 年 ${r.m} 月 ${r.d} 日` : ''; }
const getP = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
function setP(o, p, v) { const ks = p.split('.'); let a = o; ks.slice(0, -1).forEach(k => { a[k] = a[k] || {}; a = a[k]; }); a[ks.at(-1)] = v; }

function newInsp(base) {
  const stage = 'dw1';
  return {
    id: 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), created: Date.now(), updated: Date.now(),
    stage, date: todayISO(), progress: STAGES[stage].progress,
    site: base ? { ...base.site } : { permitYear: '', permitNo: '', owner: '', contractor: '', supervisor: '', district: '', address: '', short: '' },
    items: {}, sugg: '', sugg06Same: true, sugg06: '', inspName: localStorage.inspName || '', compName: '', compTitle: '工地主任',
    applyInspSig: true, signCompPad: false, sigComp: null, deadline: '',
    labor: { no: '', position: '', res: {}, notes: {}, defects: '', deadline: '' }, includeLabor: true,
  };
}

function save(now) {
  if (!cur) return;
  clearTimeout(saveTimer); $('#saveState').textContent = '…';
  const run = async () => { cur.updated = Date.now(); await DB.put('insp', cur); built = null; $('#saveState').textContent = '已存'; };
  if (now) return run(); saveTimer = setTimeout(run, 500);
}

// ---------- 列表 ----------
async function showHome() {
  if (cur) await save(true);
  cur = null; photos = [];
  $('#home').classList.remove('hidden'); $('#edit').classList.add('hidden'); $('#settings').classList.add('hidden');
  $('#hdrTitle').textContent = '深開挖巡檢'; $('#hdrSub').textContent = ''; $('#saveState').textContent = '';
  const st = await getSettings();
  const hint = $('#sigHint');
  if (hint) hint.textContent = st.sigInsp ? `已設定電子簽名${st.inspName ? '（' + st.inspName + '）' : ''}，匯出時會套到巡檢人員欄。` : '還沒有電子簽名：先到右上角「設定」手寫或上傳一次，之後每筆都會自動帶入。';
  const all = (await DB.all('insp')).sort((a, b) => b.updated - a.updated);
  $('#list').innerHTML = all.length ? all.map(i => `
    <li class="card">
      <div class="li-main" data-open="${i.id}"><b>${esc(folderName(i))}</b>
      <small>${esc(i.site.owner || '（未填起造人）')}・更新 ${new Date(i.updated).toLocaleString('zh-TW', { hour12: false })}</small></div>
      <div class="li-act"><button data-open="${i.id}" class="primary">開啟</button><button data-next="${i.id}">沿用工地資料新增</button><button data-del="${i.id}" class="danger">刪除</button></div>
    </li>`).join('') : '<li class="muted">還沒有巡檢紀錄。</li>';
}

async function openInsp(id) {
  cur = await DB.get('insp', id);
  photos = (await DB.photosOf(id)).sort((a, b) => a.idx - b.idx);
  $('#home').classList.add('hidden'); $('#settings').classList.add('hidden'); $('#edit').classList.remove('hidden');
  showTab('basic');
}

// ---------- 編輯 ----------
function hint(text) { return text ? `<details class="hint"><summary>💡 怎麼填</summary><p>${esc(text)}</p></details>` : ''; }
function field(path, label, opt = {}) {
  const v = getP(cur, path) ?? '';
  const input = opt.area
    ? `<textarea data-k="${path}" rows="${opt.rows || 3}" placeholder="${esc(opt.ph || '')}">${esc(v)}</textarea>`
    : `<input data-k="${path}" type="${opt.type || 'text'}" value="${esc(v)}" placeholder="${esc(opt.ph || '')}" ${opt.list ? `list="${opt.list}"` : ''} ${opt.mode ? `inputmode="${opt.mode}"` : ''}>`;
  const chips = (opt.chips || []).map(c => `<button type="button" class="chip" data-chip="${path}" data-v="${esc(c)}">${esc(c)}</button>`).join('');
  return `<label class="fld ${opt.cls || ''}"><span>${esc(label)}${opt.req ? ' <i class="req">*</i>' : ''}</span>${input}${chips ? `<div class="chips">${chips}</div>` : ''}${opt.note ? `<small class="muted">${esc(opt.note)}</small>` : ''}${hint(opt.hint)}</label>`;
}
function seg(path, options) {
  const v = getP(cur, path);
  return `<div class="seg">${options.map(([val, lab]) => `<button type="button" data-seg="${path}" data-v="${val}" class="${v === val ? 'on' : ''}">${esc(lab)}</button>`).join('')}</div>`;
}
function headerUpdate() {
  $('#hdrTitle').textContent = folderName(cur);
  $('#hdrSub').textContent = `${STAGES[cur.stage].name}｜${rocText(cur.date)}`;
}

function showTab(t) {
  tab = t; $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  headerUpdate();
  const i = TABS.indexOf(t);
  $('#prevTab').style.visibility = i ? 'visible' : 'hidden';
  $('#nextTab').style.visibility = i < TABS.length - 1 ? 'visible' : 'hidden';
  ({ basic: renderBasic, items: renderItems, sugg: renderSugg, labor: renderLabor, photos: renderPhotos, export: renderExport })[t]();
  window.scrollTo(0, 0);
}

let othersCache = [];
function renderBasic() {
  const others = othersCache.filter(x => x.id !== cur.id);
  DB.all('insp').then(all => { // 背景更新「帶入工地」清單，不重畫整頁
    othersCache = all.filter(x => x.site.owner).sort((a, b) => b.updated - a.updated);
    const sel = $('#copySite'); const list = othersCache.filter(x => x.id !== cur.id);
    if (tab === 'basic' && list.length && !sel) { const w = $('#copyWrap'); if (w) { w.innerHTML = copySel(list); bindCopy(); } }
  });
  $('#pane').innerHTML = `
  <section class="card"><h3>巡檢階段</h3>
    ${seg('stage', Object.entries(STAGES).map(([k, s]) => [k, s.name]))}
    <p class="muted small">會用：06 一頁巡檢紀錄表＋<b>${esc(FORM_TITLES[STAGES[cur.stage].form])}</b>＋附表二（114.4.1 版）＋巡檢照片。</p>
    ${hint('連續壁閉合（最後一單元完成）→ 連續壁第一次；鋼板樁閉合 → 鋼板樁第一次；開挖到底部以上第二或第三層支撐完成 → 第二層／第三層支撐（同一張第二次巡檢表）。看通報單「巡檢階段」勾哪一個。')}
    ${field('date', '巡檢日期', { type: 'date', note: rocText(cur.date), req: true })}
    ${field('site.short', '工地簡稱（資料夾名用，可空白）', { ph: '例：左營', hint: '只用在資料夾和檔名，例如 1151203_連續壁第一次_左營。不會印在表上。' })}
    ${field('progress', '工程進度', { chips: [STAGES[cur.stage].progress, '連續壁最後單元完成', '鋼板樁施工階段', '第二支撐完成', '第三支撐完成'], hint: '寫目前施工到哪個階段，範例寫「連續壁最後單元完成」「第三支撐完成」「鋼板樁施工階段」。按下方按鈕可直接帶入。' })}
  </section>
  <section class="card"><h3>工地資料（黑框內，通常廠商已先填，可照抄）</h3>
    <div id="copyWrap">${others.length ? copySel(others) : ''}</div>
    <div class="fld"><span>建照字號 <i class="req">*</i></span>
      <div class="permit">(<input data-k="site.permitYear" value="${esc(cur.site.permitYear)}" inputmode="numeric" placeholder="106" class="w4">)高市工建築字第<input data-k="site.permitNo" value="${esc(cur.site.permitNo)}" inputmode="numeric" placeholder="02397" class="w6">號</div>
      ${hint('看工程告示牌或通報單的「建照號碼」，如 (106)高市工建築字第02397號：括號填 106，號碼填 02397。雜項執照可在號碼前加「雜」。')}</div>
    ${field('site.owner', '起造人', { req: true, hint: '照告示牌或通報單寫全名，可加負責人，如「台灣積體電路製造股份有限公司 負責人：劉德音」。' })}
    ${field('site.contractor', '承造人', { req: true, hint: '營造廠全名，可加負責人。' })}
    ${field('site.supervisor', '監造人', { req: true, hint: '建築師事務所全名，可加建築師姓名。' })}
    <div class="row2">${field('site.district', '行政區', { ph: '三民', list: 'districts', hint: '只填區名，不用寫「區」。' })}
    ${field('site.address', '建築地點（地段地號或門牌）', { ph: '新都段132地號等2筆' })}</div>
  </section>
  <datalist id="districts">${'楠梓 左營 鼓山 三民 鹽埕 前金 新興 苓雅 前鎮 旗津 小港 鳳山 大寮 鳥松 林園 仁武 大樹 大社 岡山 路竹 橋頭 梓官 彌陀 永安 燕巢 田寮 阿蓮 茄萣 湖內 旗山 美濃 內門 杉林 甲仙 六龜 茂林 桃源 那瑪夏'.split(' ').map(x => `<option value="${x}">`).join('')}</datalist>`;
  bindCopy();
}
function copySel(list) { return `<label class="fld"><span>從之前的巡檢帶入</span><select id="copySite"><option value="">— 選擇工地 —</option>${list.map(o => `<option value="${o.id}">${esc(folderName(o))}｜${esc(o.site.owner)}</option>`).join('')}</select></label>`; }
function bindCopy() {
  const cs = $('#copySite');
  if (cs) cs.onchange = async () => { const o = await DB.get('insp', cs.value); if (o) { cur.site = { ...o.site }; save(); renderBasic(); toast('已帶入工地資料'); } };
}

function itemCard(f, it) {
  const v = cur.items[it.code] = cur.items[it.code] || {};
  const p = `items.${it.code}`;
  let body = '';
  if (it.kind === 'ref') return `<section class="card item done"><div class="ih"><b>${it.code}</b> ${esc(it.label)}</div>${hint(it.hint)}</section>`;
  body += field(`${p}.point`, '項目欄補充（點位、抽查位置，可空白）', { ph: '例：SIS-8、北側各抽1處' });
  if (it.kind === 'judge' && !it.nodesign) body += `<div class="row2">${field(`${p}.design`, it.dlabel, { chips: ['N.A.'] })}${field(`${p}.check`, '檢查值', { chips: ['N.A.', 'OK'] })}</div>`;
  if (it.kind === 'judge2') body += `<div class="row2">${field(`${p}.design1`, it.dlabel + '(1) 區內', { chips: ['N.A.'] })}${field(`${p}.check1`, '檢查值(1) 區內', { chips: ['N.A.'] })}</div>
    <div class="row2">${field(`${p}.design2`, it.dlabel + '(2) 區外', { chips: ['N.A.'] })}${field(`${p}.check2`, '檢查值(2) 區外', { chips: ['N.A.'] })}</div>`;
  if (it.kind === 'judge' || it.kind === 'judge2') body += `<div class="fld"><span>研判</span>${seg(`${p}.judge`, [['ok', '尚符合'], ['ng', '不符合'], ['other', '其他適當處置']])}</div>`;
  if (it.kind === 'yn') {
    const yesLab = (f === 'f05' && it.code === '1-2') ? '是（背填確實）' : '是';
    body += `<div class="fld"><span>檢查情形</span>${seg(`${p}.yn`, [['no', '否'], ['yes', yesLab], ['other', '其他適當處置']])}</div>`;
  }
  if (it.kind === 'road') body += `<div class="fld"><span>檢查情形</span><div class="seg">
    <button type="button" data-tog="${p}.r1" data-v="no" class="${v.r1 === 'no' ? 'on' : ''}">(1)下陷：否</button>
    <button type="button" data-tog="${p}.r2" data-v="no" class="${v.r2 === 'no' ? 'on' : ''}">(2)裂縫：否</button>
    <button type="button" data-tog="${p}.other" data-v="1" class="${v.other ? 'on' : ''}">其他適當處置</button></div></div>`;
  const remarkLab = (it.kind === 'yn' || it.kind === 'road') ? '備註：請簡述（深度）位置或範圍' : '備註（內容量化）';
  body += field(`${p}.remark`, remarkLab, { area: true, rows: 2, chips: ['尚未建置', '尚未開挖', '尚未設置', '無設置', '同上', '正常'] });
  if (it.kind === 'judge' && !it.nodesign) body += `<button type="button" class="chip na" data-na="${it.code}">一鍵 N.A.（數值 N.A.＋勾其他適當處置）</button>`;
  const done = it.kind === 'road' ? (v.r1 || v.r2 || v.other) : (v.judge || v.yn);
  return `<section class="card item ${done ? 'done' : ''}" id="it-${it.code}"><div class="ih"><b>${it.code}</b> ${esc(it.label)}</div>${hint(it.hint)}${body}</section>`;
}

function renderItems() {
  const f = STAGES[cur.stage].form;
  let g = '', html = `<section class="card"><h3>${esc(FORM_TITLES[f])}</h3><p class="muted small">對照官方表的項次。每題右上「💡 怎麼填」有抽查頻率與範例寫法（依公會「抽查檢驗項目與內容」）。</p>
    <button type="button" id="allOk" class="chip">把還沒勾的題目設為正常</button></section>`;
  for (const it of ITEMS[f]) {
    if (it.group !== g) { g = it.group; html += `<h4 class="grp">${esc(g)}</h4>`; }
    html += itemCard(f, it);
  }
  $('#pane').innerHTML = html;
  $('#allOk').onclick = () => {
    if (!confirm('把還沒勾選的題目設成正常？（研判→尚符合；是否題→否；圍令背填→是；路面→兩個否）。已勾的不會改。')) return;
    for (const it of ITEMS[f]) {
      const v = cur.items[it.code] = cur.items[it.code] || {};
      if ((it.kind === 'judge' || it.kind === 'judge2') && !v.judge) v.judge = 'ok';
      if (it.kind === 'yn' && !v.yn) v.yn = (f === 'f05' && it.code === '1-2') ? 'yes' : 'no';
      if (it.kind === 'road' && !v.r1 && !v.r2 && !v.other) { v.r1 = 'no'; v.r2 = 'no'; }
    }
    save(); renderItems(); toast('已設定，請再逐題確認數值');
  };
}

async function renderSugg() {
  const st = await getSettings();
  const hasSig = !!st.sigInsp;
  if (!cur.inspName && st.inspName) cur.inspName = st.inspName;
  $('#pane').innerHTML = `
  <section class="card"><h3>建議事項</h3>
    ${field('sugg', '建議事項（印在二頁表；預設也印在 06 一頁表）', { area: true, rows: 6, ph: '以下僅針對前述檢查內容建議如下：…', hint: '寫針對本次檢查的建議。沒有缺失也要寫一兩句提醒，例如提早建置監測、持續觀測。範例中 06 一頁表與二頁表寫同一段。按下面的常用句可加到最後，再自行修改。' })}
    <div class="chips">${SUGG_TEMPLATES.map((s, i) => `<button type="button" class="chip" data-tpl="${i}">${esc(s.slice(0, 16))}…</button>`).join('')}</div>
    <label class="chk"><input type="checkbox" data-kb="sugg06Same" ${cur.sugg06Same ? 'checked' : ''}> 06 一頁巡檢紀錄表用同一段建議</label>
    ${cur.sugg06Same ? '' : field('sugg06', '06 一頁表的建議事項', { area: true, rows: 5 })}
    ${field('deadline', '改善期限（有缺失要廠商改善才填）', { type: 'date', note: rocText(cur.deadline), hint: '印在備註「請承造廠商依建議事項於　年　月　日前改善完成」。沒有缺失就留空。' })}
  </section>
  <section class="card"><h3>巡檢人員簽名</h3>
    ${field('inspName', '巡檢人員（你的名字）', { hint: '預設帶入「設定」裡的姓名，可在這一筆改。' })}
    ${hasSig ? `<div class="sigprev"><img src="${st.sigInsp}" alt="已儲存的電子簽名"><small>這是「設定」裡儲存的簽名，會套到 06 與二頁表。</small></div>
      <label class="chk"><input type="checkbox" data-kb="applyInspSig" ${cur.applyInspSig !== false ? 'checked' : ''}> 這筆套用我的電子簽名</label>`
      : `<p class="muted">還沒有電子簽名。<button type="button" class="chip" id="goSettings">到設定手寫或上傳</button>存一次之後，之後每筆都會自動帶入。</p>`}
    ${hint('不想印電子簽名時，取消上面的勾選，欄位會留空，方便印出後手簽。')}
  </section>
  <section class="card"><h3>陪同人員簽名</h3>
    <p class="muted small">預設留空，印出後再請陪同人員手簽。需要的話也可以在手機上請對方簽。</p>
    <div class="row2">${field('compName', '陪同人員姓名')}${field('compTitle', '陪同人員職稱', { chips: ['工地主任', '工地負責人', '專任工程人員', '監造'] })}</div>
    <label class="chk"><input type="checkbox" data-kb="signCompPad" ${cur.signCompPad ? 'checked' : ''}> 在手機上請陪同人員簽名</label>
    ${cur.signCompPad ? `<div class="fld"><span>陪同人員簽名</span>
      <div class="sigprev">${cur.sigComp ? `<img src="${cur.sigComp}" alt="陪同人員簽名">` : '<p class="muted small">尚未簽名</p>'}</div>
      <div class="chips">
        <button type="button" class="chip primary" id="btnOpenCompSig">全螢幕手寫簽名</button>
        <button type="button" class="chip" data-clr="sigComp">清除</button>
      </div>
    </div>` : ''}
  </section>`;
  const go = $('#goSettings'); if (go) go.onclick = showSettings;
  const openComp = $('#btnOpenCompSig');
  if (openComp) openComp.onclick = () => openSigPad({
    existing: cur.sigComp,
    onDone: data => { cur.sigComp = data; save(); renderSugg(); }
  });
}

function isLandscape() { return window.innerWidth > window.innerHeight; }

let sigPadCb = null, sigPadRot = false, sigPadDirty = false, sigPadExisting = null, sigPadCleared = false;

function openSigPad({ existing, onDone }) {
  const ov = $('#sigOverlay'), cv = $('#sigPadCanvas');
  sigPadCb = onDone;
  sigPadDirty = false;
  sigPadExisting = existing || null;
  sigPadCleared = false;
  ov.classList.remove('hidden');
  document.body.classList.add('sigopen');
  layoutSigPad(existing);
  const onResize = () => { if (!$('#sigOverlay').classList.contains('hidden')) layoutSigPad(cv.toDataURL('image/png')); };
  ov._onResize = onResize;
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);
}

function layoutSigPad(existing) {
  const ov = $('#sigOverlay'), cv = $('#sigPadCanvas');
  sigPadRot = !isLandscape();
  ov.classList.toggle('rot', sigPadRot);
  $('#sigPadHint').textContent = sigPadRot
    ? '請將手機橫過來簽名（較寬比較好簽）。沿螢幕長邊寫，簽完按完成。'
    : '請在空白處簽名，簽完按完成。';
  requestAnimationFrame(() => {
    const dw = cv.clientWidth, dh = cv.clientHeight;
    const k = Math.min(3, window.devicePixelRatio || 2);
    cv.width = Math.max(1, Math.round(dw * k));
    cv.height = Math.max(1, Math.round(dh * k));
    const ctx = cv.getContext('2d');
    ctx.lineWidth = Math.max(3, 2.6 * k);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = '#000';
    if (existing) {
      const im = new Image();
      im.onload = () => ctx.drawImage(im, 0, 0, cv.width, cv.height);
      im.src = existing;
    }
    bindSigCanvas(cv);
  });
}

function bindSigCanvas(cv) {
  const ctx = cv.getContext('2d');
  let down = false, last;
  const pos = e => {
    const b = cv.getBoundingClientRect();
    if (!sigPadRot) return [(e.clientX - b.left) / b.width * cv.width, (e.clientY - b.top) / b.height * cv.height];
    // CSS rotate(-90deg)：螢幕上方向對應畫布 x（左→右），螢幕向右對應畫布 y
    const sx = e.clientX - b.left, sy = e.clientY - b.top;
    return [(1 - sy / b.height) * cv.width, (sx / b.width) * cv.height];
  };
  cv.onpointerdown = e => { down = true; last = pos(e); cv.setPointerCapture(e.pointerId); e.preventDefault(); };
  cv.onpointermove = e => {
    if (!down) return;
    const p = pos(e);
    ctx.beginPath(); ctx.moveTo(...last); ctx.lineTo(...p); ctx.stroke();
    last = p; sigPadDirty = true; e.preventDefault();
  };
  cv.onpointerup = cv.onpointercancel = () => { down = false; };
}

function canvasHasInk(cv) {
  try {
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 10) return true;
  } catch (e) { return sigPadDirty; }
  return false;
}

function exportSigLandscape(cv) {
  if (cv.width >= cv.height) return cv.toDataURL('image/png');
  const out = document.createElement('canvas');
  out.width = cv.height; out.height = cv.width;
  const c = out.getContext('2d');
  c.translate(out.width, 0); c.rotate(Math.PI / 2); c.drawImage(cv, 0, 0);
  return out.toDataURL('image/png');
}

function closeSigPad(save) {
  const ov = $('#sigOverlay'), cv = $('#sigPadCanvas');
  if (ov._onResize) {
    window.removeEventListener('resize', ov._onResize);
    window.removeEventListener('orientationchange', ov._onResize);
    ov._onResize = null;
  }
  let data = null;
  if (save) {
    if (canvasHasInk(cv)) data = exportSigLandscape(cv);
    else if (!sigPadCleared && sigPadExisting) data = sigPadExisting;
  }
  ov.classList.add('hidden');
  document.body.classList.remove('sigopen');
  const cb = sigPadCb; sigPadCb = null;
  if (save && cb) cb(data);
}

function updateSetSigPrev() {
  const img = $('#setSigPrev'), empty = $('#setSigEmpty');
  if (!img) return;
  if (setSigData) { img.src = setSigData; img.classList.remove('hidden'); if (empty) empty.classList.add('hidden'); }
  else { img.removeAttribute('src'); img.classList.add('hidden'); if (empty) empty.classList.remove('hidden'); }
}

function renderLabor() {
  const lb = cur.labor, res = lb.res;
  let html = `<section class="card"><h3>附表二 工地勞工安全設施(抽)檢紀錄表 <span class="badge">114.4.1 版</span></h3>
    <p class="muted small">新版多了「4 起重機」，不要用舊表。日期、執照號碼、起造人、承造人、抽檢人員會自動帶入。</p>
    <label class="chk"><input type="checkbox" data-kb="includeLabor" ${cur.includeLabor ? 'checked' : ''}> 這次要附附表二</label>
    <div class="row2">${field('labor.no', '編號（可空白）')}${field('labor.position', '抽檢位置（樓層）', { ph: cur.progress, chips: [cur.progress], hint: '範例寫施工階段（如「連續壁最後單元完成」「鋼板樁施作位置」）。空白就自動用工程進度。' })}</div>
    ${hint(LABOR_HINT)}
    <button type="button" class="chip" id="laborAllYes">還沒選的都設為「有」</button></section>`;
  for (const grp of LABOR) {
    html += `<h4 class="grp">${esc(grp.g)}</h4>`;
    for (const [code, text] of grp.items) {
      html += `<section class="card item ${res[code] ? 'done' : ''}"><div class="ih small"><b>${code.replace("_", ".")}</b> ${esc(text)}</div>
      ${seg(`labor.res.${code}`, [['yes', '有'], ['fix', '待改善'], ['na', '不適用（劃線）']])}
      ${res[code] === 'fix' || (lb.notes && lb.notes[code]) ? field(`labor.notes.${code}`, '備註', { ph: '缺失說明' }) : ''}</section>`;
    }
  }
  html += `<section class="card">${field('labor.defects', '列管缺失改善情形（需檢附改善完成照片）', { area: true, rows: 2 })}
    ${field('labor.deadline', '待改善限期', { type: 'date', note: rocText(lb.deadline) })}</section>`;
  $('#pane').innerHTML = html;
  $('#laborAllYes').onclick = () => { for (const g of LABOR) for (const [c] of g.items) if (!res[c]) res[c] = 'yes'; save(); renderLabor(); };
}

const CAP_SUGG = {
  common: ['工程告示牌', '巡檢人員入鏡', '工程告示牌巡檢人員入鏡', '工區大門', '現況照片-正面', '現況照片-東側道路', '現況照片-西側道路', '現況照片-南側', '現況照片-北側', '工區鄰房與公溝', '工區鄰路與公溝', '工區前沉陷釘', '鄰房傾度盤', '水位觀測井', '洗車台'],
  dw1: ['地下連續壁-公母單元', '地下連續壁現況', '地下連續壁與壁體內傾斜管', '連續壁頂部打除'],
  sp1: ['鋼板樁', '鋼板樁閉合處', 'SIS 傾度管', '觀測井'],
  sup2: ['水平支撐', '圍令背填查驗', '支撐應變計觀測點', '支撐荷重計', '地下室開挖現況', '施工構台'],
  sup3: ['水平支撐', '圍令背填查驗', '支撐應變計觀測點', '支撐荷重計', '地下室開挖現況', '施工構台'],
};
function renderPhotos() {
  const list = [...CAP_SUGG.common, ...(CAP_SUGG[cur.stage] || [])];
  $('#pane').innerHTML = `<section class="card"><h3>巡檢照片（公會巡檢紀錄相片）</h3>
    <p class="muted small">前兩張依公會表固定：工程告示牌、巡檢人員入鏡。範例每頁 6 張、通常 6～12 張；人入鏡並指著儀器、裂縫或告示牌。照片會自動縮小（長邊 1600px）。</p>
    ${hint('建議拍：告示牌、本人入鏡、工區大門與周邊道路、本階段重點（連續壁公母單元／傾斜管、鋼板樁、支撐與圍令背填、荷重計）、沉陷釘、鄰房傾度盤、公溝。說明文字就是表上照片標題，可從建議清單挑。')}
    <div class="row2"><label class="filebtn primary">📷 拍照<input id="camIn" type="file" accept="image/*" capture="environment"></label>
    <label class="filebtn">🖼 從相簿選（可多選）<input id="libIn" type="file" accept="image/*" multiple></label></div></section>
    <datalist id="caps">${list.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    <div id="plist">${photos.map((p, i) => `<section class="card ph"><img src="${URL.createObjectURL(p.blob)}" alt="">
      <div class="phr"><small>第 ${Math.floor(i / 6) + 1} 頁・${i + 1}</small>
      <input data-cap="${p.id}" value="${esc(p.caption)}" list="caps" placeholder="照片說明">
      <div class="phb"><button data-up="${i}" ${i ? '' : 'disabled'}>↑</button><button data-dn="${i}" ${i < photos.length - 1 ? '' : 'disabled'}>↓</button><button data-pdel="${p.id}" class="danger">刪除</button></div></div></section>`).join('')}</div>`;
  const add = async e => { const fs = [...e.target.files]; e.target.value = ''; for (const f of fs) await addPhoto(f); renderPhotos(); };
  $('#camIn').onchange = add; $('#libIn').onchange = add;
}
async function compress(file, maxSide = 1600, q = 0.82) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { bmp = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(file); }); }
  const w = bmp.width, h = bmp.height, k = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(r => {
    let done = false;
    const fb = setTimeout(() => { if (done) return; done = true; const u = c.toDataURL('image/jpeg', q); r(new Blob([dataUrlBytes(u)], { type: 'image/jpeg' })); }, 8000);
    c.toBlob(b => { if (done) return; done = true; clearTimeout(fb); r(b); }, 'image/jpeg', q);
  });
}
async function addPhoto(file, caption) {
  const blob = await compress(file);
  const n = photos.length;
  const defCap = caption ?? (n === 0 ? '工程告示牌' : n === 1 ? '巡檢人員入鏡' : '');
  const p = { id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), inspId: cur.id, idx: n, caption: defCap, blob };
  photos.push(p); await DB.put('photos', p); built = null;
}
async function reindex() { for (let i = 0; i < photos.length; i++) { photos[i].idx = i; await DB.put('photos', photos[i]); } built = null; }

// ---------- 匯出 ----------
function missing() {
  const m = [], s = cur.site, f = STAGES[cur.stage].form;
  if (!cur.date) m.push('巡檢日期');
  if (!s.permitYear || !s.permitNo) m.push('建照字號');
  if (!s.owner) m.push('起造人'); if (!s.contractor) m.push('承造人'); if (!s.supervisor) m.push('監造人');
  for (const it of ITEMS[f]) { const v = cur.items[it.code] || {};
    if (it.kind === 'ref') continue;
    if (it.kind === 'road' ? !(v.r1 || v.r2 || v.other) : !(v.judge || v.yn)) m.push(`檢查 ${it.code} 未勾`); }
  if (!cur.sugg) m.push('建議事項');
  if (cur.includeLabor) { const n = LABOR.flatMap(g => g.items).filter(([c]) => !cur.labor.res[c]).length; if (n) m.push(`附表二 ${n} 項未選`); }
  if (photos.length < 2) m.push('照片（至少告示牌＋入鏡）');
  return m;
}
const safeName = s => String(s || '').replace(/[\\/:*?"<>|｜\s]+/g, '').slice(0, 30);
function fileSet() {
  const pre = folderName(cur);
  const files = [new File([built.pdf], `${pre}_巡檢紀錄.pdf`, { type: 'application/pdf' })];
  photos.forEach((p, i) => files.push(new File([p.blob], `${pre}_相片${String(i + 1).padStart(2, '0')}${p.caption ? '_' + safeName(p.caption) : ''}.jpg`, { type: 'image/jpeg' })));
  const draft = { app: 'deepdig-form', ver: 1, exported: new Date().toISOString(), data: cur, photos: files.slice(1).map((f, i) => ({ idx: i, caption: photos[i].caption, file: f.name })) };
  const js = JSON.stringify(draft);
  const dj = new File([js], `${pre}_草稿.json`, { type: 'application/json' });
  return { pre, files, dj, djTxt: new File([js], `${pre}_草稿.txt`, { type: 'text/plain' }) };
}
function renderExport() {
  const m = missing(), fn = folderName(cur);
  $('#pane').innerHTML = `
  <section class="card"><h3>pCloud 資料夾名稱</h3>
    <div class="folder"><code id="fname">${esc(fn)}</code><button id="copyName" class="chip">複製</button></div>
    <p class="muted small">放在 pCloud：<b>/02｜Work/公會事務/07_巡檢/</b>（電腦上是 P:\\02｜Work\\公會事務\\07_巡檢）。檔名都用同樣的開頭。</p></section>
  <section class="card"><h3>檢查清單</h3>${m.length ? `<ul class="warn">${m.map(x => `<li>${esc(x)}</li>`).join('')}</ul><p class="muted small">沒填完也可以先產生 PDF 看看。</p>` : '<p class="ok">✔ 必填都完成了</p>'}</section>
  <section class="card"><h3>① 產生 PDF</h3>
    <p class="muted small">合併順序：06 巡檢紀錄表 → 巡檢紀錄相片 → ${esc(FORM_TITLES[STAGES[cur.stage].form])}${cur.includeLabor ? ' → 附表二（114.4.1 版）' : ''}</p>
    <button id="btnBuild" class="primary big">產生 PDF</button><div id="buildOut"></div></section>
  <section class="card"><h3>② 分享到 pCloud</h3>
    <ol class="small"><li>先在 pCloud App 的 07_巡檢 裡建立上面那個資料夾（按「複製」再貼上名稱）。</li>
    <li>按下面「分享到 pCloud」，在分享選單選 <b>pCloud</b>，存到剛剛建的資料夾。</li>
    <li>分享內容：合併 PDF、每張照片、草稿 JSON（之後可匯入繼續改）。</li></ol>
    <button id="btnShare" class="primary big" disabled>分享到 pCloud</button>
    <button id="btnShareDraft" class="big" disabled>只分享草稿</button>
    <details class="hint"><summary>分享選單沒有出現？</summary><p>電腦或不支援分享的瀏覽器，可以用下方的連結逐一下載，再拖到 P:\\02｜Work\\公會事務\\07_巡檢\\ 的資料夾。</p><div id="dl"></div></details>
  </section>`;
  $('#copyName').onclick = async () => { try { await navigator.clipboard.writeText(fn); toast('已複製資料夾名稱'); } catch { prompt('複製這個名稱', fn); } };
  $('#btnBuild').onclick = doBuild;
  $('#btnShare').onclick = () => doShare(false);
  $('#btnShareDraft').onclick = () => doShare(true);
  if (built) showBuilt();
}
async function doBuild() {
  const b = $('#btnBuild'); b.disabled = true; b.textContent = '產生中…';
  const out = $('#buildOut'); if (out) out.innerHTML = '<p class="muted">產生中…</p>';
  try {
    const t0 = performance.now();
    const st = await getSettings();
    const payload = { ...cur, inspName: cur.inspName || st.inspName || '', sigInsp: (cur.applyInspSig !== false) ? (st.sigInsp || null) : null, sigComp: cur.signCompPad ? cur.sigComp : null };
    const pdf = await buildMerged(payload, photos);
    built = { pdf, ms: Math.round(performance.now() - t0) };
    showBuilt();
  } catch (e) { console.error(e); toast('產生失敗：' + e.message, 5000); }
  b.disabled = false; b.textContent = '重新產生 PDF';
}
function showBuilt() {
  const { files, dj } = fileSet();
  const url = URL.createObjectURL(files[0]);
  $('#buildOut').innerHTML = `<p class="ok">✔ 已產生 ${(built.pdf.length / 1048576).toFixed(1)} MB（${(built.ms / 1000).toFixed(1)} 秒）</p><a class="chip" href="${url}" target="_blank" rel="noopener">預覽 PDF</a>`;
  $('#btnShare').disabled = false; $('#btnShareDraft').disabled = false;
  $('#dl').innerHTML = [...files, dj].map(f => `<a class="dl" download="${esc(f.name)}" href="${URL.createObjectURL(f)}">${esc(f.name)}</a>`).join('');
}
async function doShare(draftOnly) {
  if (!built) return toast('請先產生 PDF');
  const { pre, files, dj, djTxt } = fileSet();
  let set = draftOnly ? [dj] : [...files, dj];
  if (!navigator.canShare) return toast('這個瀏覽器不支援分享，請用下載連結', 4000);
  if (!navigator.canShare({ files: set })) {
    set = draftOnly ? [djTxt] : [...files, djTxt];
    if (!navigator.canShare({ files: set })) set = draftOnly ? [djTxt] : files;
  }
  try { await navigator.share({ files: set, title: pre }); toast('已送出分享'); }
  catch (e) { if (e.name !== 'AbortError') toast('分享失敗：' + e.message, 5000); }
}

// ---------- 匯入 ----------
async function importFiles(fs) {
  const jsonF = fs.find(f => /\.(json|txt)$/i.test(f.name));
  if (!jsonF) return toast('請選草稿 .json 檔');
  let d; try { d = JSON.parse(await jsonF.text()); } catch { return toast('草稿檔讀不到'); }
  if (d.app !== 'deepdig-form') return toast('這不是本表單的草稿');
  const exists = await DB.get('insp', d.data.id);
  if (exists && !confirm('手機上已有同一筆巡檢，要用草稿覆蓋嗎？（取消＝另存一筆）')) d.data.id = 'i' + Date.now().toString(36);
  cur = d.data; await DB.put('insp', cur);
  for (const old of await DB.photosOf(cur.id)) await DB.del('photos', old.id);
  photos = []; let n = 0;
  for (const meta of d.photos || []) {
    const f = fs.find(x => x.name === meta.file);
    if (f) { await addPhoto(f, meta.caption); n++; }
  }
  toast(`已匯入草稿${d.photos?.length ? `，照片 ${n}/${d.photos.length} 張` : ''}`, 3500);
  openInsp(cur.id);
}

// ---------- 事件 ----------
document.addEventListener('input', e => {
  const k = e.target.dataset.k; if (!k || !cur) return;
  setP(cur, k, e.target.value);
  if (k === 'inspName') localStorage.inspName = e.target.value;
  if (k === 'date' || k === 'site.short') headerUpdate();
  save();
  if (e.target.type === 'date') { const n = e.target.parentElement.querySelector('small'); if (n) n.textContent = rocText(e.target.value); }
});
document.addEventListener('change', async e => {
  const kb = e.target.dataset.kb; if (kb && cur) { cur[kb] = e.target.checked; save(); showTab(tab); }
  const cap = e.target.dataset.cap; if (cap) { const p = photos.find(x => x.id === cap); p.caption = e.target.value; await DB.put('photos', p); built = null; }
  if (e.target.id === 'importFiles') { const fs = [...e.target.files]; e.target.value = ''; importFiles(fs); }
});
document.addEventListener('click', async e => {
  const t = e.target.closest('button,[data-open]'); if (!t) return;
  const d = t.dataset;
  if (d.open) return openInsp(d.open);
  if (d.next) { const o = await DB.get('insp', d.next); const n = newInsp(o); n.inspName = o.inspName || n.inspName; await DB.put('insp', n); return openInsp(n.id); }
  if (d.del) { if (confirm('確定刪除這筆巡檢和照片？（pCloud 上已存的不受影響）')) { await DB.del('insp', d.del); for (const p of await DB.photosOf(d.del)) await DB.del('photos', p.id); showHome(); } return; }
  if (d.tab) return showTab(d.tab);
  if (d.seg) {
    const old = getP(cur, d.seg); const sticky = ['stage', 'signMode'].includes(d.seg); setP(cur, d.seg, (old === d.v && !sticky) ? '' : d.v);
    if (d.seg === 'stage') { cur.progress = STAGES[cur.stage].progress; }
    save(); return showTab(tab);
  }
  if (d.tog) { const old = getP(cur, d.tog); setP(cur, d.tog, old ? '' : d.v); save(); t.classList.toggle('on', !old); return; }
  if (d.chip) {
    const inp = $(`[data-k="${d.chip}"]`); const cv = getP(cur, d.chip) || '';
    const nv = inp.tagName === 'TEXTAREA' && cv && !cv.includes(d.v) ? cv + '，' + d.v : d.v;
    setP(cur, d.chip, nv); inp.value = nv; save(); return;
  }
  if (d.na) { const v = cur.items[d.na]; v.design = 'N.A.'; v.check = 'N.A.'; v.judge = 'other'; if (!v.remark) v.remark = '尚未建置'; save(); const y = window.scrollY; renderItems(); window.scrollTo(0, y); return; }
  if (d.tpl !== undefined) { const s = SUGG_TEMPLATES[+d.tpl]; cur.sugg = cur.sugg ? cur.sugg + '\n' + s : s; $('[data-k="sugg"]').value = cur.sugg; save(); return; }
  if (d.clr) { cur[d.clr] = null; save(); return showTab('sugg'); }
  if (d.up !== undefined || d.dn !== undefined) { const i = +(d.up ?? d.dn), j = d.up !== undefined ? i - 1 : i + 1; [photos[i], photos[j]] = [photos[j], photos[i]]; await reindex(); return renderPhotos(); }
  if (d.pdel) { if (!confirm('刪除這張照片？')) return; await DB.del('photos', d.pdel); photos = photos.filter(p => p.id !== d.pdel); await reindex(); return renderPhotos(); }
});
$('#btnHome').onclick = showHome;
$('#btnSettings').onclick = showSettings;
$('#btnSaveSettings').onclick = saveSettingsFromForm;
$('#btnOpenSetSig').onclick = () => openSigPad({
  existing: setSigData,
  onDone: data => { setSigData = data; updateSetSigPrev(); }
});
$('#sigPadClear').onclick = () => {
  const cv = $('#sigPadCanvas');
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, cv.width, cv.height);
  sigPadDirty = false;
  sigPadCleared = true;
  sigPadExisting = null;
};
$('#sigPadDone').onclick = () => closeSigPad(true);

$('#btnClearSetSig').onclick = () => { setSigData = null; updateSetSigPrev(); };
$('#setSigFile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) await loadSetSigFile(f); };
$('#btnNew').onclick = async () => { const n = newInsp(); const st = await getSettings(); if (st.inspName) n.inspName = st.inspName; await DB.put('insp', n); openInsp(n.id); };
$('#prevTab').onclick = () => showTab(TABS[Math.max(0, TABS.indexOf(tab) - 1)]);
$('#nextTab').onclick = () => showTab(TABS[Math.min(TABS.length - 1, TABS.indexOf(tab) + 1)]);
document.addEventListener('visibilitychange', () => { if (document.hidden && cur) save(true); });

if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register(new URL('sw.js', document.baseURI), { scope: new URL('./', document.baseURI).href }).catch(() => {});
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

let setSigData = null;
async function showSettings() {
  if (cur) await save(true);
  $('#home').classList.add('hidden'); $('#edit').classList.add('hidden'); $('#settings').classList.remove('hidden');
  $('#hdrTitle').textContent = '設定'; $('#hdrSub').textContent = '電子簽名與姓名'; $('#saveState').textContent = '';
  const st = await getSettings();
  $('#setName').value = st.inspName || '';
  setSigData = st.sigInsp || null;
  updateSetSigPrev();
  window.scrollTo(0, 0);
}
async function saveSettingsFromForm() {
  const name = $('#setName').value.trim();
  await saveSettings({ inspName: name, sigInsp: setSigData });
  toast(setSigData ? '已儲存姓名與電子簽名' : '已儲存姓名（尚未設定簽名）');
  showHome();
}
async function loadSetSigFile(file) {
  const blob = await compress(file, 800, 0.9);
  const url = URL.createObjectURL(blob);
  const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const cv = document.createElement('canvas');
  const maxW = 1200, maxH = 500;
  const scale = Math.min(1, maxW / im.width, maxH / im.height);
  cv.width = Math.max(1, Math.round(im.width * scale));
  cv.height = Math.max(1, Math.round(im.height * scale));
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(im, 0, 0, cv.width, cv.height);
  setSigData = cv.toDataURL('image/png');
  updateSetSigPrev();
  URL.revokeObjectURL(url);
}

showHome();
