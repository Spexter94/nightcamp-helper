const $ = s => document.querySelector(s);
let S = { h: {}, f: {}, live: {}, routes: {}, hist: {}, hosts: {}, name: '', round: 30, scan: null }, sel = '';
const save = o => chrome.storage.local.set(o);
const esc = s => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const left = k => Math.max(0, TickRule.expiry(S, k) - Date.now());
const dbase = m => (m || '').split(/\s*[·›]\s*/)[0].replace(/ชั้น\s*\S+/g, '').replace(/\s*B\d+\b/g, '').trim();
// ทางเข้าดันเจี้ยน อ้างอิงจากหน้า "แผนที่" ของวิกิ (หัวข้อ "แผนที่ที่เชื่อมกัน") — ชื่อภูมิภาคใช้ตามแท็บในเกม
const DEF_HOSTS = {
  'เหมืองมด': { reg: 'ป่ากองไฟ', map: 'ไร่ฟักทอง' },
  'สุสานใต้ดิน': { reg: 'ป่ากองไฟ', map: 'เนินสุสานโบสถ์ร้าง' },
  'เหมืองหินริมทุ่ง': { reg: 'ป่ากองไฟ', map: 'ฟาร์มหิ่งห้อย' },
  'ปล่องภูเขาไฟ': { reg: 'แดนใต้สีแดง', map: 'ภูเขาไฟหลับ' },
  'ปล่องดาวตก': { reg: 'แดนใต้สีแดง', map: 'ภูเขาไฟหลับ' },
  'ถ้ำรากแม่พิษ': { reg: 'แดนใต้สีแดง', map: 'รากต้นแม่พิษ' },
  'หลุมดาว': { reg: 'ที่ราบสูง', map: 'ทุ่งลมหวีดหน้าผา' },
  'หอดูดาวนกฮูก': { reg: 'ดินแดนเหนือ', map: 'ยอดเขาหมอกเหนือ' },
  'หอบัญชีใต้วิหาร': { reg: 'เมืองหอระฆัง', map: 'ย่านริมคลอง' },
  'โรงหุ่นใต้วิหาร': { reg: 'เมืองหอระฆัง', map: 'ย่านวิหาร' },
  'หอระฆัง': { reg: 'เมืองหอระฆัง', map: 'ย่านวิหาร' },
  'รังราชาค้างคาว': { reg: 'ป่ากองไฟ', map: 'ถ้ำค้างคาวริมทุ่ง', note: 'ปราบค้างคาวในถ้ำครบ 100 ตัว ทางเปิด 3 นาที' }
};
const hostOf = b => b.reg === 'ดันเจี้ยน' ? ((S.hosts || {})[dbase(b.map)] || DEF_HOSTS[dbase(b.map)] || null) : null;
function mkTarget(b) { const h = hostOf(b); return { reg: h ? h.reg : b.reg, map: h ? h.map : b.map, n: b.n, t: Date.now() }; }
const done = k => TickRule.isDone(S, k, Date.now());

// รวมรายชื่อบอส: ชุดตั้งต้น + บอสที่อ่านเจอจากตารางในเกม (ข้อมูลสดทับของเดิม)
// ระดับความยาก: <80 ง่าย, 80–94 กลาง, 95+ ยาก (ตัวละครเรา Lv95)
const tier = lv => !lv ? { c: '', t: '' } : lv < 80 ? { c: 'lv1', t: 'ง่าย' } : lv < 95 ? { c: 'lv2', t: 'กลาง' } : { c: 'lv3', t: 'ยาก' };
// ภูมิภาคของบอสที่ไม่อยู่ในรายชื่อตั้งต้น (ตารางในเกมไม่บอกภูมิภาค)
const REG_OVR = { 'ราชาแมงป่องทราย': 'แดนใต้สีแดง' };
function merged() {
  const m = {};
  BOSSES.forEach(b => m[b.n] = { k: b.n, n: b.n, lv: b.lv, el: b.el, map: b.map, reg: b.reg });
  for (const n in S.live) {
    const l = S.live[n], b = m[n] || (m[n] = { k: n, n, el: '', reg: 'จากตารางเกม' });
    b.lv = l.lv || b.lv; b.map = l.map || b.map;
    if (b.reg === 'จากตารางเกม' && REG_OVR[n]) b.reg = REG_OVR[n];
    if (b.reg === 'จากตารางเกม' && DEF_HOSTS[dbase(b.map)]) b.reg = 'ดันเจี้ยน';  // บอสในตารางที่แมพเป็นดันเจี้ยนที่รู้จัก
    const est = (l.abs && !l.active) ? Math.max(0, (l.abs - Date.now()) / 1000) : (l.sec == null ? null : Math.max(0, l.sec - (Date.now() - l.at) / 1000));
    const el0 = (Date.now() - l.at) / 1000, stale = (l.abs && !l.active) ? Date.now() > l.abs + 90000 : (l.sec != null && el0 > l.sec + 90);  // ข้อมูลเก่าเกินเวลาที่บอกไว้ = ไม่รู้แล้วว่าเกิดเมื่อไหร่
    b.live = { active: !stale && l.active && (est == null || est > 0), est: stale ? null : est, st: l.st, age: Date.now() - l.at, stale };
  }
  return Object.values(m);
}
// โซน 0 = โฟกัส (ยังไม่ล่า และ กำลังเกิด หรือ จะเกิดใน ≤5 นาที): ★ ก่อน, กำลังเกิดก่อนใกล้เกิด, เรียงเวลาน้อย→มาก
// โซน 1 = ปกติ (ยังไม่ล่า): ไม่นับดาว เรียงตามเวลา (กำลังเกิด→ยังไม่เกิด→ไม่มีข้อมูล)
// โซน 2 = ล่าแล้ว: อยู่ล่างสุดเสมอ
const SOON = 300;
const UNKNOWN_ELEMENT = 'unknown';
const announcementClock = new Intl.DateTimeFormat('th-TH', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function announcementLine(a) {
  return a ? '<div class="m">📢 ' + esc(announcementClock.format(a.t) + ' ' +
    [a.spot, a.full || a.map].filter(Boolean).join(' · ')) + '</div>' : '';
}
const zone = b => {
  if (done(b.k)) return 2;
  const v = b.live;
  return v && (v.active || (v.est != null && v.est <= SOON)) ? 0 : 1;
};
const tkey = b => { const v = b.live; if (!v) return [3, 0]; if (v.active) return [0, v.est ?? 1e9]; return [v.est != null ? 1 : 2, v.est ?? 0]; };
function cmp(a, b) {
  const za = zone(a), zb = zone(b);
  if (za !== zb) return za - zb;
  if (za === 0) {
    const fa = S.f[a.k] ? 0 : 1, fb = S.f[b.k] ? 0 : 1;
    if (fa !== fb) return fa - fb;
  }
  const ra = tkey(a), rb = tkey(b);
  return ra[0] - rb[0] || ra[1] - rb[1] || a.lv - b.lv;
}
const ZN = ['🔥 โฟกัส (เกิดแล้ว / ใกล้เกิด)', 'ปกติ (ยังไม่ล่า)', '✓ ล่าแล้ว'];
const mm = s => Math.max(1, Math.ceil(s / 60));
function badge(b) {
  const v = b.live;
  if (!v) return '<span class="bd off">ไม่มีข้อมูลเวลา</span>';
  if (v.stale) { const a = Math.round(v.age / 60000); return '<span class="bd off">ข้อมูลเก่า (' + (a >= 120 ? Math.round(a / 60) + ' ชม.' : a + ' น.') + 'ก่อน) · เปิดตารางแข่งล่าบอสในเกมเพื่ออัปเดต</span>'; }
  const old = v.age > 180000 ? ` <small>(ข้อมูล ${Math.round(v.age / 60000)} น.ก่อน)</small>` : '';
  if (v.active) return `<span class="bd on">กำลังเกิด · เหลือ ${v.est == null ? '?' : mm(v.est)} น.${old}</span>`;
  return `<span class="bd wait">ยังไม่เกิด${v.est != null ? ' · อีก ~' + mm(v.est) + ' น.' : ' · ' + (v.st || '')}${old}</span>`;
}

function render() {
  if (document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('rt')) return; // กำลังพิมพ์เส้นทาง
  const reg = $('#reg').value, f = $('#flt').value, all = merged();
  [...new Set(all.map(b => b.reg))].forEach(r => { if (![...$('#reg').options].some(o => o.value === r)) $('#reg').insertAdjacentHTML('beforeend', `<option>${r}</option>`); });
  const elementSelect = $('#el'), elements = new Set(all.map(b => b.el || UNKNOWN_ELEMENT));
  for (const option of [...elementSelect.options].slice(1)) {
    if (!elements.delete(option.value)) option.remove();
  }
  for (const element of elements) {
    elementSelect.add(new Option(element === UNKNOWN_ELEMENT ? 'ไม่ทราบธาตุ' : element, element));
  }
  elementSelect.value = S.elFlt || '';
  if (elementSelect.selectedIndex < 0) elementSelect.value = '';
  const el = elementSelect.value;
  const names = all.map(b => b.n);
  if (names.length !== (S.bossNames || []).length) { S.bossNames = names; save({ bossNames: names }); }
  const q = (($('#q') || {}).value || '').trim().toLowerCase();
  const L = all.filter(b => (!reg || b.reg === reg) && (!el || (b.el || UNKNOWN_ELEMENT) === el) && (f !== 'todo' || !done(b.k)) && (f !== 'fav' || S.f[b.k]) && (!q || b.n.toLowerCase().includes(q))).sort(cmp);
  const now = Date.now(), announcementFor = b => Announcements.latest(S.ann, b.n, now);
  let lz = -1;
  $('#list').innerHTML = L.map(b => (zone(b) !== lz ? (lz = zone(b), `<div class="zh">${ZN[lz]}</div>`) : '') + `<div class="card ${done(b.k) ? 'done' : ''} ${sel === b.k ? 'sel' : ''} ${tier(b.lv).c}" data-k="${b.k}">
    <span class="star ${S.f[b.k] ? 'on' : ''}" data-s="1">★</span>
    <div class="t"><b>${b.n}</b> <span class="lvt ${tier(b.lv).c}">Lv${b.lv || '?'} · ${tier(b.lv).t}</span> <span class="m">${b.el || ''}</span>
      <div>${badge(b)}</div><div class="m">${esc(b.reg)} › ${esc(b.map || '—')}</div>${announcementLine(announcementFor(b))}${b.reg === 'ดันเจี้ยน' ? (hostOf(b) ? `<div class="m">🚪 ทางเข้า: ${hostOf(b).reg} › ${hostOf(b).map}${hostOf(b).note ? ' · ' + hostOf(b).note : ''}</div>` : '<div class="m">🚪 ทางเข้า: ยังไม่ระบุ</div>') + (sel === b.k ? `<input class="rt" data-hb="${encodeURIComponent(dbase(b.map))}" placeholder="ทางเข้า: ภูมิภาค > แมพ (เช่น ป่ากองไฟ > เนินสุสานโบสถ์ร้าง)" value="${hostOf(b) ? (hostOf(b).reg + ' > ' + hostOf(b).map) : ''}">` : '') : ''}${sel === b.k ? `<input class="rt" data-r="${encodeURIComponent(b.map || '')}" placeholder="เส้นทางไปแมพนี้ (จดเอง เช่น แท็บป่ากองไฟ > รายการที่ 3)" value="${((S.routes || {})[b.map] || '').replace(/"/g, '&quot;')}">` : ''}</div>
    <button data-d="1" class="${done(b.k) ? 'hunted' : ''}">${done(b.k) ? '✓ ล่าแล้ว (' + mm(left(b.k) / 1000) + ' น.)' : '☐ ยังไม่ล่า'}</button></div>`).join('');
  const nx = all.find(b => b.k === sel) || [...all].sort(cmp).find(b => !done(b.k));
  const nh = nx ? hostOf(nx) : null, announced = nx && announcementFor(nx);
  const map = announced?.map || (nh ? nh.map : nx?.map);
  const parent = announced ? Announcements.parentMap(announced) : '';
  const qualifier = announced ? parent : nh && ('ทางเข้า · ' + nh.reg);
  const destination = esc(map || 'ไม่ระบุแมพ') + (qualifier ? ' (' + esc(qualifier) + ')' : '');
  const note = announced ? 'ประกาศ ' + esc(announcementClock.format(announced.t)) +
    (announced.spot ? ' · แถว' + esc(announced.spot) : '') + '<br>' : '';
  $('#next').innerHTML = nx ? `จุดหมาย: ${destination}<small>${note}${nh && !announced ? 'ดันเจี้ยน: ' + esc(nx.map) + '<br>' : ''}${esc(nx.n)} Lv${esc(nx.lv || '?')} · ${nx.live ? (nx.live.active ? 'กำลังเกิด เหลือ ' + (nx.live.est == null ? '?' : mm(nx.live.est)) + ' น.' : 'ยังไม่เกิด') : ''} <button id="cp">คัดลอกชื่อแมพ</button>${(S.routes || {})[nx.map] ? '<br>เส้นทาง: ' + esc(S.routes[nx.map]) : ''}</small>` : 'ล่าครบทุกตัวแล้ว';
  const cp = $('#cp'); if (cp) cp.onclick = () => navigator.clipboard.writeText(map || '');
  $('#prog').textContent = `ล่าแล้ว ${all.filter(b => done(b.k)).length}/${all.length}`;
  const s = S.scan, nl = Object.keys(S.live).length;
  $('#diag').innerHTML = !s ? 'ยังไม่มีข้อมูลจากหน้าเกม (รีเฟรชแท็บเกมหนึ่งครั้งหลังติดตั้ง แล้วเปิดหน้าแข่งล่าบอส)' :
    `อัปเดตเมื่อ ${Math.round((Date.now() - s.at) / 1000)} วิที่แล้ว · ข้อความ ${s.textLen} ตัวอักษร · canvas ${s.canvases}<br>
     อ่านบอสจากตารางในเกมได้: <b>${nl}</b> ตัว<br>พบแผงอันดับ: <b>${s.hasRanking ? 'ใช่' : 'ไม่พบ'}</b> · ชื่อคุณอยู่ในอันดับ: ${s.playerInRanking ? 'ใช่' : 'ไม่'}<br>
     บอสที่เจอใกล้แผงอันดับ: ${(s.seen || []).join(', ') || '—'}<br>เฟรม: ${s.frame || '—'}${s.err ? '<br><b style="color:#f77">ข้อผิดพลาด: ' + s.err + '</b>' : ''}`;
  $('#sample').textContent = s && s.sample || '';
  renderStats();
}
function renderStats() {
  const hh = t => new Date(t).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
  const rows = Object.entries(S.hist || {}).filter(([, a]) => a.length).sort((x, y) => y[1][y[1].length - 1] - x[1][x[1].length - 1]).slice(0, 40).map(([n, a]) => {
    let g = '';
    if (a.length >= 2) { const gaps = a.slice(1).map((t, i) => t - a[i]).filter(x => x > 20 * 60000 && x < 5 * 3600000); if (gaps.length) { const avg = gaps.reduce((p, c) => p + c, 0) / gaps.length; g = ` · ห่างเฉลี่ย ~${Math.round(avg / 60000)} น. · คาดครั้งถัดไป ~${hh(a[a.length - 1] + avg)}`; } }
    return `<div><b>${n}</b> · เกิดล่าสุด ${hh(a[a.length - 1])} · ${a.length} ครั้ง${g}</div>`;
  });
  if (rows.length) $('#stats').innerHTML = rows.join('');
}
$('#list').onclick = e => {
  if (e.target.tagName === 'INPUT') return;
  const c = e.target.closest('.card'); if (!c) return; const k = c.dataset.k;
  if (e.target.dataset.s) { S.f[k] = S.f[k] ? 0 : 1; save({ f: S.f }); }
  else if (e.target.dataset.d) {
    chrome.runtime.sendMessage({ type: 'toggleTick', key: k }, () => void chrome.runtime.lastError);
  }
  else { sel = sel === k ? '' : k; const b = merged().find(x => x.k === sel); save({ target: b ? mkTarget(b) : null }); }
  render();
};
$('#list').onchange = e => {
  const hb = e.target.dataset && e.target.dataset.hb;
  if (hb !== undefined) { const base = decodeURIComponent(hb), v = e.target.value.split('>').map(x => x.trim()); S.hosts = S.hosts || {}; if (v.length >= 2 && v[0] && v[1]) S.hosts[base] = { reg: v[0], map: v.slice(1).join(' > ') }; else delete S.hosts[base]; save({ hosts: S.hosts }); const b = merged().find(x => x.k === sel); if (b) save({ target: mkTarget(b) }); return; }
  const r = e.target.dataset && e.target.dataset.r; if (r === undefined) return; const m = decodeURIComponent(r); S.routes = S.routes || {}; if (e.target.value.trim()) S.routes[m] = e.target.value.trim(); else delete S.routes[m]; save({ routes: S.routes }); };
$('#nt').onchange = e => save({ notifyOn: e.target.checked });
$('#hl').onchange = e => save({ hlOn: e.target.checked });
$('#name').onchange = e => save({ name: e.target.value.trim() });
$('#round').onchange = e => { S.round = Math.max(5, +e.target.value || 30); save({ round: S.round }); render(); };
$('#reg').onchange = $('#flt').onchange = render;
$('#el').onchange = e => {
  S.elFlt = e.target.value;
  save({ elFlt: S.elFlt });
  render();
};
$('#q').oninput = render;
$('#reset').onclick = () => {
  if (confirm('ล้างติ๊ก "ล่าแล้ว" ทั้งหมด?')) {
    chrome.runtime.sendMessage({ type: 'resetTicks' }, () => void chrome.runtime.lastError);
  }
};
chrome.storage.local.get(null, d => { Object.assign(S, d); sel = S.target?.n || ''; $('#name').value = S.name || ''; $('#round').value = S.round || 30; $('#nt').checked = S.notifyOn !== false; $('#hl').checked = S.hlOn !== false; render(); });
chrome.storage.onChanged.addListener(c => { for (const k in c) S[k] = c[k].newValue; if (c.target) sel = S.target?.n || ''; render(); });
setInterval(render, 15000);

// ===== ตัวนับ "ควรเปิดตารางบอสอัปเดต" =====
// ตารางในเกมให้เวลาเป็นนาทีเต็ม; นับถอยหลังเองคลาดได้ ~1 นาที และบอสที่ไม่มีข้อมูลจะโผล่เมื่อไหร่ไม่รู้
// กติกา: เปิดตารางทุก 10 นาที, ถ้ามีบอสที่ยังไม่ล่าจะเกิดภายใน 10 นาที -> ทุก 5 นาที
function freshTick() {
  const el = document.getElementById('fresh'); if (!el) return;
  const at = Math.max(0, ...Object.values(S.live || {}).map(l => l.at || 0));
  const sc = S.scan || {}, sa = sc.at ? Date.now() - sc.at : null; let rowsOk = false; try { rowsOk = String(sc.sample || '').charAt(0) === '{'; } catch (e) {}
  const hbS = sa == null ? '<div style="flex:0 0 100%;font-size:11px;font-weight:400;color:#ffb3b3">⚠ ยังไม่เคยได้สัญญาณจากหน้าเกม — F5 แท็บเกม 1 ครั้ง (หลังรีโหลด extension ต้อง F5 เสมอ)</div>'
    : sa > 20000 ? '<div style="flex:0 0 100%;font-size:11px;font-weight:400;color:#ffb3b3">⚠ ไม่ได้สัญญาณจากหน้าเกมมา ' + (sa > 120000 ? Math.round(sa / 60000) + ' นาที' : Math.round(sa / 1000) + ' วินาที') + ' — F5 แท็บเกม หรือเช็กว่าแท็บเกมยังเปิดอยู่</div>'
    : '<div style="flex:0 0 100%;font-size:11px;font-weight:400;color:#9fe8a8">● กำลังสแกนหน้าเกม · ' + (rowsOk ? 'เจอตารางบอส' : 'ยังไม่เจอตารางบอส (เปิดหน้าต่าง "แข่งล่าบอส" ค้างไว้)') + '</div>';
  if (!at) { el.className = 'due'; el.innerHTML = '<span>ยังไม่มีข้อมูลตาราง — เปิดตารางแข่งล่าบอสในเกม</span>' + hbS; return; }
  const near = merged().some(b => !done(b.k) && b.live && !b.live.active && b.live.est != null && b.live.est <= 600);
  const every = (near ? 5 : 10) * 60000, left = at + every - Date.now();
  const f = ms => { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  if (left <= 0) { el.className = 'due'; el.innerHTML = '<span>🔔 ถึงเวลาเปิดตารางบอสอัปเดต</span><span>เกิน ' + f(-left) + '</span>' + hbS; }
  else { el.className = ''; el.innerHTML = '<span>เปิดตารางอีก ' + f(left) + '</span><span>ข้อมูลอายุ ' + f(Date.now() - at) + '</span>' + hbS; }
}
setInterval(freshTick, 1000); freshTick();

// --- สแกนหน้าเกม (probe) ---
(() => {
  const btn = document.getElementById('probeBtn'), cp = document.getElementById('probeCopy'), out = document.getElementById('probeOut'), info = document.getElementById('probeInfo');
  if (!btn) return;
  const show = t => { out.value = t || ''; try { const o = JSON.parse(t); info.textContent = 'ได้ ' + o.n + ' รายการ เมื่อ ' + o.at; } catch (e) {} };
  btn.onclick = () => { out.value = ''; info.textContent = 'กำลังสแกน...'; chrome.storage.local.remove('probe', () => chrome.storage.local.set({ probeReq: Date.now() })); setTimeout(() => { if (!out.value) info.textContent = 'ไม่พบข้อมูล: รีโหลดส่วนขยายแล้ว F5 แท็บเกม แล้วลองใหม่'; }, 2500); };
  cp.onclick = () => { out.select(); try { navigator.clipboard.writeText(out.value); info.textContent = 'คัดลอกแล้ว'; } catch (e) { document.execCommand('copy'); } };
  chrome.storage.onChanged.addListener(c => { if (c.probe && c.probe.newValue) show(c.probe.newValue); });
})();

// --- จับข้อมูล WebSocket ---
(() => {
  const b = document.getElementById('wsBtn'), c = document.getElementById('wsCopy'), o = document.getElementById('wsOut'), i = document.getElementById('wsInfo');
  if (!b) return;
  b.onclick = () => { o.value = ''; i.textContent = 'กำลังจับ 20 วินาที...'; chrome.storage.local.remove('wsDump', () => chrome.storage.local.set({ wsReq: Date.now() })); setTimeout(() => { if (!o.value) i.textContent = 'ยังไม่ได้ข้อมูล: รีโหลดส่วนขยาย แล้ว F5 แท็บเกม แล้วลองใหม่ (ต้องรีเฟรชหลังติดตั้ง)'; }, 24000); };
  c.onclick = () => { o.select(); try { navigator.clipboard.writeText(o.value); i.textContent = 'คัดลอกแล้ว'; } catch (e) { document.execCommand('copy'); } };
  chrome.storage.onChanged.addListener(x => { if (x.wsDump && x.wsDump.newValue) { o.value = x.wsDump.newValue; try { const d = JSON.parse(o.value); i.textContent = 'จับได้ ' + d.n + ' ข้อความ / ' + d.bytes + ' ไบต์'; } catch (e) {} } });
})();

// --- บันทึกการฟาม ---
(() => {
  const $f = id => document.getElementById(id);
  if (!$f('fStart')) return;
  let F = null;
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const sg = n => (n >= 0 ? '+' : '') + fmt(n);
  const dur = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return [Math.floor(s / 3600), Math.floor(s % 3600 / 60), s % 60].map(x => String(x).padStart(2, '0')).join(':'); };
  const cmd = a => chrome.storage.local.set({ farmCmd: { a, ts: Date.now() } });
  const top = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n);
  function summary(noLoot) {
    if (!F || !F.h0) return '';
    const el = (F.stopped || Date.now()) - F.start, hr = el / 3.6e6, c = F.cur || F.h0;
    const ph = x => hr >= 1 / 60 ? ' (' + sg(x / hr) + '/ชม.)' : '';
    const gold = c.gold - F.h0.gold;
    const L = [];
    L.push('เวลา ' + dur(el) + ' · แมพ: ' + top(F.maps, 3).map(([k, v]) => k + ' ' + Math.round(v / 60000) + ' น.').join(', '));
    L.push('เลเวล ' + F.h0.lv + ' → ' + c.lv + (F.lvUp ? ' (อัป ' + F.lvUp + ' ครั้ง)' : '') + ' · Job ' + F.h0.job + ' → ' + c.job);
    L.push('เงินสุทธิ ' + sg(gold) + ph(gold) + (F.lootGold ? ' · เงินดรอป ' + fmt(F.lootGold) : ''));
    L.push('EXP ' + sg(F.expGain).replace(/\.0+$/, '') + '% ของเลเวล' + ph(F.expGain) + ' · Job EXP ' + F.jobGain.toFixed(2) + '%' + ph(F.jobGain));
    L.push('มอนที่ตายแถวนี้ ' + F.nKill + ph(F.nKill) + ' · ไอเทมที่ดรอป ' + F.nLoot + ' ชิ้น');
    const k = top(F.kills, 8).map(([key, v]) => key.replace('|', ' Lv') + ' ×' + v);
    if (k.length) L.push('มอน: ' + k.join(', '));
    const it = top(F.loot, 12).map(([key, v]) => key + ' ×' + v);
    if (it.length && !noLoot) L.push('ดรอป: ' + it.join(', '));
    const gnN = Object.keys(F.gearNew || {}).length, gu = META.gu || 10;
    const dw = wSum(F.loot) + gnN * gu;
    const dv = Object.entries(F.loot || {}).reduce((a, [k, v]) => a + pOf(k) * v, 0);
    L.push('อุปกรณ์/ชุดที่ได้ ' + gnN + ' ชิ้น · มูลค่าวัตถุดิบที่ดรอป (ราคาอ้างอิงในเกม) ≈ ' + fmt(dv) + (hr >= 1 / 60 ? ' (' + fmt(dv / hr) + '/ชม.)' : ''));
    L.push('น้ำหนักที่ดรอป ' + fmt(dw) + (c.cap ? ' = ' + (dw / c.cap * 100).toFixed(2) + '% ของที่ถือได้' : '') + (hr >= 1 / 60 ? ' (' + fmt(dw / hr) + '/ชม.)' : ''));
    L.push('น้ำหนัก ' + fmt(c.w) + '/' + fmt(c.cap) + (c.cap ? ' (' + (c.w / c.cap * 100).toFixed(1) + '%)' : ''));
    return L.join('\n');
  }
  const wOf = id => { const m = META.mm && META.mm[id]; return m ? m[2] : /^lf_/.test(id) ? 3 : 1; }; // น้ำหนักต่อชิ้นจากเกมเอง (ถ้ายังไม่ได้ ใช้ค่าที่วัดเอง)
  const pOf = id => { const m = META.mm && META.mm[id]; return m ? m[1] : 0; };
  const catOf = id => /^(fd_|sd_)/.test(id) ? 'อาหาร/ของใช้' : /^lf_/.test(id) ? 'แร่' : /^(leaf_|pt_|hp_|mp_)/.test(id) ? 'ยา' : /^t_/.test(id) ? 'เครื่องมือ' : /^bl_card/.test(id) ? 'การ์ด' : /^(eq_|wp_|ar_)/.test(id) ? 'อุปกรณ์' : /^ri_/.test(id) ? 'รูน' : 'วัสดุ/อื่นๆ';
  const wSum = o => Object.entries(o || {}).reduce((a, [k, v]) => a + wOf(k) * v, 0);
  let catSel = 'ทั้งหมด';
  const cand = id => ['assets/shop/' + id + '.png', 'assets/life/' + id + '.png', 'assets/ui/shop/' + id + '.webp', 'assets/ui/shop/' + id.replace(/^gx_/, '') + '.webp', 'assets/arts/card/' + id.replace(/^bl_card_/, '') + '.webp'];
  let META = {}; chrome.storage.local.get('meta', d => { META = d.meta || {}; }); chrome.storage.onChanged.addListener(c => { if (c.meta) META = c.meta.newValue || {}; });
  const nm = id => { const m = META.mm && META.mm[id]; const i = META.info && META.info[id]; return (m && m[0]) || (i && i.n) || ''; };
  const GBG = ['#eef1f6', ['rgb(95,211,106)', 'rgb(46,154,74)', 'rgb(23,82,42)'], ['rgb(92,176,255)', 'rgb(42,111,214)', 'rgb(22,58,122)'], ['rgb(195,155,255)', 'rgb(125,79,212)', 'rgb(61,31,120)'], ['rgb(255,215,102)', 'rgb(227,150,27)', 'rgb(122,74,6)'], ['rgb(255,138,176)', 'rgb(224,58,120)', 'rgb(122,16,64)']];
  const gbg = g => { const c = GBG[g || 0]; if (!c) return ''; if (typeof c === 'string') return 'background:' + c; return 'background:linear-gradient(135deg,#ffffff47 0,#ffffff14 32%,#fff0 50%),radial-gradient(circle at 50% 42%,' + c[0] + ' 0,' + c[1] + ' 52%,' + c[2] + ' 100%)'; };
  const nOpt = u => ((((META.det || {})[u]) || {}).rows || []).length;
  const full4 = u => nOpt(u) >= 4;
  const hl = u => full4(u) ? ';box-shadow:0 0 0 2px #ffd166,0 0 8px #ffd166' : '';
  const star = u => full4(u) ? '<span style="position:absolute;top:0;left:1px;font-size:13px;line-height:1;color:#ffd166;text-shadow:0 0 3px #000,0 0 2px #000">★</span>' : '';
  const rbar = r => '<span style="position:absolute;left:3px;right:3px;bottom:2px;height:4px;border-radius:2px;background:' + rc(r) + '"></span>';
  const rc = r => (META.rar || {})[r] || (r === 'legendary' ? (META.rar || {}).legend : '') || RC[r] || '#456';
  const arw = (v, base) => (v === 1 || v === 2 ? '<img src="https://play.nightcamp.app' + base + 'assets/kui/wc_bup.png" style="width:14px;height:14px" title="ดีกว่าที่ใส่อยู่">' : '') + (v === -1 || v === 2 ? '<img src="https://play.nightcamp.app' + base + 'assets/kui/wc_bdown.png" style="width:14px;height:14px" title="แย่กว่าที่ใส่อยู่">' : '');
  const RC = { common: '#9aa7b4', uncommon: '#6fcf6f', rare: '#6fb6ff', epic: '#c792ff', legendary: '#ffd166', mythic: '#ff7a7a' };
  const cap = () => (F && F.cur && F.cur.cap) || 0;
  const tipMat = (id, n) => {
    const m = (META.mm && META.mm[id]) || [], w = wOf(id), mk = F && F.mkt && F.mkt.prices && F.mkt.prices[id], L = [(m[0] || id) + '  ×' + n, id];
    if (m[3]) L.push(m[3]);
    L.push('น้ำหนัก ' + w + '/ชิ้น · รวม ' + fmt(w * n) + (cap() ? ' (' + (w * n / cap() * 100).toFixed(2) + '% ของที่ถือได้)' : ''));
    if (m[1]) L.push('ราคาอ้างอิงในเกม ' + fmt(m[1]) + '/ชิ้น · รวม ' + fmt(m[1] * n));
    if (mk != null) L.push('ตาราง market.prices ' + fmt(mk) + '/ชิ้น');
    return L.join('\n');
  };
  const tipGear = (u, id) => {
    const i = (META.info || {})[id] || {}, d = (META.det || {})[u] || {}, L = [(i.n || id) + (d.ref ? '  +' + d.ref : ''), id + ' · ' + (i.r || '') + (i.s ? ' · ช่อง ' + i.s : '') + (i.lv ? ' · เลเวล ' + i.lv : '')];
    if (i.st) L.push('ค่าพื้นฐาน: ' + Object.entries(i.st).map(([k, v]) => k + ' ' + v).join(', '));
    if (d.lines && d.lines.length) L.push('— ตามที่เกมแสดง —', ...d.lines);
    if (d.rows && d.rows.length) L.push('— ออปชัน —', ...d.rows);
    L.push('เกรด ' + (d.g || 0) + ' · ตีบวก ' + (d.ref || 0) + ' · sh ' + (d.sh || 0) + (d.tn ? ' · ' + d.tn : ''));
    L.push('น้ำหนัก ' + (META.gu || 10) + (cap() ? ' (' + ((META.gu || 10) / cap() * 100).toFixed(2) + '% ของที่ถือได้)' : ''));
    if (i.d) L.push(i.d);
    return L.join('\n');
  };
  const SL = { dmg: 'ดาเมจอาวุธ (เฉลี่ย)', watk: 'โจมตีกายภาพ', matk: 'โจมตีเวท', batk: 'พลังโจมตีพื้นฐาน', hit: 'HIT', flee: 'FLEE', crit: 'CRIT', def: 'DEF', mdef: 'MDEF', maxHp: 'HP สูงสุด', hp: 'HP', maxSp: 'SP สูงสุด', atkMul: 'ตัวคูณโจมตี', skillMul: 'ตัวคูณสกิล', pdodge: 'หลบ', str: 'STR', agi: 'AGI', vit: 'VIT', int: 'INT', dex: 'DEX', luk: 'LUK', aspd: 'ความเร็วโจมตี' };
  const MAINK = ['watk', 'matk', 'hit', 'flee', 'crit', 'def', 'mdef', 'maxHp', 'str', 'agi', 'vit', 'int', 'dex', 'luk'];
  const CLR = { 1: '#6fe36f', '-1': '#ff6b6b', 0: '#fff' };
  const idOfU = u => { const g = F && F.gearNew && F.gearNew[u]; if (g) return g[0]; if (F && F.bagNow) { const b = F.bagNow.find(x => String(x[0]) === String(u)); if (b) return b[1]; } if (F && F.wu && F.equip) for (const sl in F.wu) if (String(F.wu[sl]) === String(u)) return F.equip[sl]; return ''; };
  const numsOf = t => (String(t).match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  const lineHTML = l => {
    const r = numsOf(l.r), v = numsOf(l.v)[0]; let col = '#fff', mark = '';
    if (r.length >= 2 && v != null) { const lo = r[0], hi = r[1], pos = hi > lo ? (v - lo) / (hi - lo) : 1; if (v >= hi) { col = '#6fe36f'; mark = ' <span style="border:1px solid #6fe36f;border-radius:9px;padding:0 5px;font-size:10px">ตัน</span>'; } else col = pos >= 0.7 ? '#6fe36f' : pos >= 0.35 ? '#ffa94d' : '#ff6b6b'; }
    return '<tr><td style="color:#9ab;padding-right:8px">' + esc(l.l) + '</td><td style="color:' + col + ';font-weight:700;padding-right:6px">' + esc(l.v) + mark + '</td><td style="color:#789">' + (l.r ? esc(l.r) : '') + '</td></tr>';
  };
  const tipHTML = u => {
    const id = idOfU(u); if (!id) return '';
    const i = (META.info || {})[id] || {}, c = (META.cmp || {})[u], dt = (META.det || {})[u] || {};
    let h = '<div style="font-weight:700;color:' + (RC[i.r] || '#fff') + '">' + esc(i.n || id) + (dt.ref ? ' +' + dt.ref : '') + '</div><div style="color:#9ab;font-size:11px">' + esc(id + ' · ' + (i.r || '') + (i.s ? ' · ' + i.s : '') + (i.lv ? ' · เลเวล ' + i.lv : '')) + '</div>';
    if (full4(u)) h += '<div style="margin:3px 0;color:#ffd166;font-weight:700">★ ออปชัน ' + nOpt(u) + ' แถว (เต็ม)</div>';
    if (c) {
      const VT = { 1: ['▲ ดีกว่าที่สวมอยู่ (สแตตพื้นฐาน)', CLR[1]], '-1': ['▼ แย่กว่าที่สวมอยู่ (สแตตพื้นฐาน)', CLR[-1]], 0: ['＝ สแตตพื้นฐานเท่ากัน', CLR[0]], 2: ['◆ ดีบางอย่าง เสียบางอย่าง', '#ff9f43'] };
      h += '<div style="margin:3px 0;color:' + VT[c.v][1] + ';display:flex;align-items:center;gap:4px">' + arw(c.v, F.base || '') + '<span>' + VT[c.v][0] + '</span></div>';
      h += '<div style="font-size:11px;color:#9ab">เทียบกับ: ' + esc(nm(c.w) || c.w || '-') + ' (ไม่นับออปชัน/แปดเปื้อน/ตีบวก)</div>';
      h += '<table style="font-size:11px;border-collapse:collapse;margin-top:3px"><tr style="color:#789"><td></td><td style="padding:0 6px">ชิ้นนี้</td><td>ที่สวมอยู่</td></tr>' + Object.keys(c.d).map(k => '<tr><td style="color:#9ab;padding-right:8px">' + esc(SL[k] || k) + '</td><td style="padding:0 6px;color:' + CLR[c.d[k][2]] + '">' + esc(c.d[k][0]) + '</td><td style="color:#ccd">' + esc(c.d[k][1]) + '</td></tr>').join('') + '</table>';
    } else if (F.gearNew && F.gearNew[u]) h += '<div style="color:#9ab;font-size:11px;margin:3px 0">รอเทียบกับที่สวมอยู่…</div>';
    if (dt.lk) { const lc = dt.lk.k === 'top' || dt.lk.u >= 0.75 ? '#6fe36f' : dt.lk.k === 'low' || dt.lk.u <= 0.25 ? '#ff6b6b' : '#ffa94d'; h += '<div style="margin-top:4px;font-size:11px">ดวงการสุ่ม: <span style="color:' + lc + ';font-weight:700">' + esc(dt.lk.w || dt.lk.k) + '</span> <span style="color:#789">(' + Math.round(dt.lk.u * 100) + '%)</span></div>'; }
    if (dt.lines && dt.lines.length) h += '<table style="font-size:11px;border-collapse:collapse;margin-top:3px"><tr style="color:#789"><td></td><td>ค่าที่ได้</td><td>ช่วง min–max</td></tr>' + dt.lines.map(lineHTML).join('') + '</table>';
    if (dt.rows && dt.rows.length) h += '<div style="margin-top:5px;font-size:11px;color:#9ab">ออปชัน (' + dt.rows.length + ' แถว)</div>' + dt.rows.map(r0 => { let r = String(r0), sp = false, cap = false; if (/^◆\s*/.test(r)) { sp = true; r = r.replace(/^◆\s*/, ''); } if (/\s·\s*ตัน\s*$/.test(r)) { cap = true; r = r.replace(/\s·\s*ตัน\s*$/, ''); } return '<div style="display:flex;align-items:center;gap:5px;font-size:12px;color:#eef;line-height:1.5"><span style="color:' + (sp ? '#b18cff' : '#ffc94d') + '">◆</span><span style="flex:1">' + esc(r) + '</span>' + (cap ? '<span style="border:1px solid #6fe36f;color:#6fe36f;border-radius:9px;padding:0 5px;font-size:10px">ตัน</span>' : '') + '</div>'; }).join('');
    else if (!(META.det || {})[u]) h += '<div style="margin-top:5px;font-size:11px;color:#789">ยังไม่ได้รายละเอียดออปชันของชิ้นนี้ (รอหน้าเกมส่งมา)</div>';
    const gg = (META.gr || [])[dt.g || 0]; h += '<div style="font-size:11px;color:#9ab;margin-top:3px">ขัดเงา/เกรด <b style="color:' + esc(gg ? gg[1] : '#fff') + '">' + esc(gg ? gg[0] : (dt.g || 0)) + '</b>' + ' · ตีบวก ' + (dt.ref || 0) + ' · sh ' + (dt.sh || 0) + (dt.tn ? ' · ' + esc(dt.tn) : '') + ' · น้ำหนัก ' + (META.gu || 10) + (cap() ? ' (' + ((META.gu || 10) / cap() * 100).toFixed(2) + '%)' : '') + '</div>';
    return h;
  };
  let tipEl = null;
  const tipItemHTML = (id, n) => {
    const i = (META.info || {})[id], m = (META.mm || {})[id] || [], isG = !!(i && i.s && !m.length), cp = cap();
    const col = isG ? (RC[i.r] || '#fff') : '#fff', name = (m[0] || (i && i.n) || id);
    let h = '<div style="font-weight:700;color:' + col + '">' + esc(name) + '  <span style="color:#9ab;font-weight:400">×' + fmt(n) + '</span></div><div style="color:#9ab;font-size:11px">' + esc(id + (isG ? ' · ' + (i.r || '') + (i.s ? ' · ' + i.s : '') + (i.lv ? ' · เลเวล ' + i.lv : '') : '')) + '</div>';
    const desc = m[3] || (i && i.d) || ''; if (desc) h += '<div style="margin:4px 0;color:#cdd;font-size:11px;white-space:pre-wrap">' + esc(desc) + '</div>';
    if (isG && i.st) { const k = Object.keys(i.st).filter(k => typeof i.st[k] === 'number' && i.st[k]); if (k.length) h += '<table style="font-size:11px;border-collapse:collapse;margin-top:3px">' + k.map(x => '<tr><td style="color:#9ab;padding-right:8px">' + esc(SL[x] || x) + '</td><td>' + esc(i.st[x]) + '</td></tr>').join('') + '</table><div style="font-size:10px;color:#789">สแตตพื้นฐานของชนิดนี้ (ค่าจริงของแต่ละชิ้นขึ้นกับดวง/ออปชัน)</div>'; }
    const w = isG ? (META.gu || 10) : wOf(id);
    h += '<div style="font-size:11px;color:#9ab;margin-top:4px">น้ำหนัก ' + w + '/ชิ้น · รวม ' + fmt(w * n) + (cp ? ' (' + (w * n / cp * 100).toFixed(2) + '% ของที่ถือได้)' : '') + '</div>';
    if (m[1]) h += '<div style="font-size:11px;color:#ffd166">ราคาอ้างอิงในเกม ' + fmt(m[1]) + '/ชิ้น · รวม ' + fmt(m[1] * n) + '</div>';
    const mk = F && F.mkt && F.mkt.prices && F.mkt.prices[id]; if (mk != null) h += '<div style="font-size:11px;color:#9ab">ตาราง market.prices ' + fmt(mk) + '/ชิ้น</div>';
    return h;
  };
  document.addEventListener('mouseover', e => {
    const t = e.target.closest && e.target.closest('[data-u],[data-m]');
    if (!tipEl) { tipEl = document.createElement('div'); tipEl.style.cssText = 'position:fixed;z-index:99;max-width:300px;background:#0b1220f2;border:1px solid #567;border-radius:8px;padding:8px 10px;font-size:12px;color:#eef;pointer-events:none;display:none'; document.body.appendChild(tipEl); }
    if (!t) { tipEl.style.display = 'none'; return; }
    let h = ''; try { h = t.dataset.m ? tipItemHTML(t.dataset.m, +t.dataset.n || 1) : tipHTML(t.dataset.u); } catch (er) { h = '<div style="color:#ff6b6b">แสดงข้อมูลไม่ได้: ' + esc(er && er.message) + '</div>'; } if (!h) { tipEl.style.display = 'none'; return; }
    tipEl.style.maxHeight = Math.max(120, innerHeight - 8) + 'px'; tipEl.style.overflow = 'hidden';
    tipEl.innerHTML = h; tipEl.style.display = 'block';
    const r = t.getBoundingClientRect(), w = tipEl.offsetWidth, hh = tipEl.offsetHeight;
    tipEl.style.left = Math.max(4, Math.min(innerWidth - w - 4, r.left)) + 'px';
    tipEl.style.top = (r.bottom + hh + 6 < innerHeight ? r.bottom + 4 : Math.max(4, r.top - hh - 4)) + 'px';
  });
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-gm]'); if (!b) return; try { localStorage.setItem('nchGearAll', b.dataset.gm); } catch (er) {} render(); });
  document.addEventListener('mouseleave', () => { if (tipEl) tipEl.style.display = 'none'; });
  let GB = {}; chrome.storage.local.get('gearBag', d => { GB = d.gearBag || {}; }); chrome.storage.onChanged.addListener(c => { if (c.gearBag) GB = c.gearBag.newValue || {}; });
  let ICO = {}; chrome.storage.local.get('ico', d => { ICO = d.ico || {}; }); chrome.storage.onChanged.addListener(c => { if (c.ico) ICO = c.ico.newValue || {}; });
  function setIcon(img, base) {
    let i = 0; const id = img.dataset.id, L = cand(id);
    const ii = META.info && META.info[id], mp = META.mm && META.mm[id] && META.mm[id][4];
    if (ICO[id]) { img.src = ICO[id]; return; }
    if (ii && ii.i) { img.src = ii.i; return; }
    if (mp && base) L.unshift(mp.replace(/^assets\//, 'assets/'));
    const next = () => {
      if (!base || i >= L.length) { img.style.display = 'none'; const s = img.nextElementSibling; if (s) s.style.display = 'block'; return; }
      img.src = 'https://play.nightcamp.app' + base + L[i++];
    };
    img.onerror = next; next();
  }
  const isGearId = id => { const i = (META.info || {})[id], m = (META.mm || {})[id]; return !!(i && i.s && !(m && m.length)); };
  const gradeOfId = id => { let g = 0; Object.values((F && F.gearNew) || {}).forEach(v => { if (v[0] === id && (v[1] || 0) > g) g = v[1] || 0; }); return g; };
  const gearStyle = id => isGearId(id) ? ' style="' + gbg(gradeOfId(id)) + '"' : '';
  const gearBar = id => isGearId(id) ? rbar(((META.info || {})[id] || {}).r) : '';
  function grid(el, obj, prev, base, max) {
    const sig = JSON.stringify(obj) + base + (META.mm ? 1 : 0) + (F && F.mkt ? 1 : 0) + Object.keys(META.info || {}).length + Object.keys((F && F.gearNew) || {}).length + (META.gr ? 1 : 0);
    if (el.dataset.sig === sig) return;
    el.dataset.sig = sig;
    const rows = top(obj, max);
    el.className = 'ig';
    el.innerHTML = rows.map(([id, n]) => '<div class="it' + (prev && (prev[id] || 0) < n ? ' up' : '') + '" data-m="' + esc(id) + '" data-n="' + n + '"' + gearStyle(id) + '><img class="ic" data-id="' + esc(id) + '"><span style="display:none">' + esc((nm(id) || id.replace(/^(mat_|vp_|bl_|sd_|fd_)/, '')).slice(0, 14)) + '</span><b>' + fmt(n) + '</b>' + gearBar(id) + '</div>').join('');
    el.querySelectorAll('img.ic').forEach(im => setIcon(im, base));
  }
  let prevLoot = null, built = false;
  function render() {
    const st = $f('fStat'), body = $f('fBody');
    if (!F) { st.textContent = 'ยังไม่ได้เริ่ม: กด "เริ่มบันทึก" ตอนบอทเริ่มฟาม'; body.innerHTML = ''; built = false; prevLoot = null; return; }
    const el = (F.stopped || Date.now()) - F.start;
    st.innerHTML = (F.on ? '🟢 กำลังบันทึก ' : '⏹ หยุดแล้ว ') + '<b>' + dur(el) + '</b>' + (F.err ? ' · <span style="color:#f88">' + esc(F.err) + '</span>' : '') + (F.cur ? ' · ' + esc(F.cur.map) + ' (CH ' + esc(F.cur.ch) + ')' : '');
    if (!built) { body.innerHTML = '<pre id="fPre" style="font-size:12px;margin:6px 0"></pre><div style="font-weight:700;color:#ffd166;margin-top:6px">🎁 ไอเทมที่ดรอป <span id="fLootN" style="color:#9ab;font-weight:400"></span></div><div id="fLoot"></div><details open><summary id="fGearS">อุปกรณ์ที่ได้ใหม่</summary><div id="fGearT" style="margin:4px 0"></div><div id="fGear"></div></details><details open><summary>สวมอยู่ (เอาเมาส์ชี้ดูค่าที่ได้/min–max/ดวง) <span style="font-size:11px;font-weight:400;color:#9ab">พื้นหลัง=ระดับขัดเงา · แถบสีล่าง=ความหายาก</span></summary><div id="fEq"></div></details><details open><summary id="fMatsS">ไอเทมในตัว</summary><div id="fChips" style="margin:4px 0"></div><div id="fMats"></div></details>'; built = true; $f('fChips').onclick = e => { const b = e.target.closest('button'); if (b) { catSel = b.dataset.c; render(); } }; }
    $f('fPre').textContent = summary(true);
    $f('fLootN').textContent = '(' + F.nLoot + ' ชิ้น, ' + Object.keys(F.loot).length + ' ชนิด)';
    const before = $f('fLoot').dataset.sig;
    grid($f('fLoot'), F.loot, prevLoot, F.base || '', 80);
    if ($f('fLoot').dataset.sig !== before) prevLoot = Object.assign({}, F.loot);
    $f('fMatsS').textContent = 'ไอเทมในตัว (' + Object.keys(F.mats || {}).length + ' ชนิด)';
    let gAll = false; try { gAll = localStorage.getItem('nchGearAll') === '1'; } catch (er) {}
    const wornU = {}; Object.values(F.wu || {}).forEach(u => { wornU[u] = 1; });
    const gnNew = Object.entries(F.gearNew || {}).map(([u, v]) => [v[0], v[1], v[2], u]).sort((a, b) => b[2] - a[2]);
    const gnAll = (F.bagNow || []).filter(x => !wornU[x[0]]).map(x => [x[1], x[2], 0, x[0]]).reverse();
    const gn = gAll ? gnAll : gnNew;
    const bt = (on, k, t) => '<button data-gm="' + k + '" style="margin:2px;padding:2px 9px;border-radius:10px;border:1px solid #456;background:' + (on ? '#ffd166;color:#000' : '#223;color:#cde') + '">' + t + '</button>';
    $f('fGearT').innerHTML = bt(!gAll, '0', 'ได้ใหม่ตั้งแต่เริ่มบันทึก ' + gnNew.length) + bt(gAll, '1', 'ทั้งหมดในกระเป๋า ' + gnAll.length);
    $f('fGearS').innerHTML = (gAll ? 'อุปกรณ์/ชุดในกระเป๋า (' : 'อุปกรณ์/ชุดที่ได้ใหม่ (') + gn.length + ' ชิ้น) <span style="font-size:11px;font-weight:400">ลูกศรขึ้น=ดีกว่าที่สวม · ลง=แย่กว่า · ขึ้นลงคู่=ดีบางอย่างเสียบางอย่าง · ไม่มี=เท่ากัน/เทียบไม่ได้ (เทียบสแตตพื้นฐาน) · พื้นหลัง=ระดับขัดเงา (ด้าน→ราตรี) · แถบสีล่าง=ความหายาก</span>';
    const gsig = (gAll ? 'A' : 'N') + (META.gr ? 'G' : '') + (META.rar ? 'R' : '') + gn.map(x => x[3]).join('|') + Object.keys(META.info || {}).length + Object.keys(META.det || {}).length + gn.map(x => { const c = (META.cmp || {})[x[3]]; return c ? c.v : 'x'; }).join('');
    if ($f('fGear').dataset.sig !== gsig) { $f('fGear').dataset.sig = gsig; $f('fGear').className = 'ig'; $f('fGear').innerHTML = gn.slice(0, 200).map(x => { const u = x[3], i = (META.info || {})[x[0]] || {}; return '<div class="it" data-u="' + esc(u) + '" style="' + gbg(x[1]) + hl(u) + '">' + star(u) + (((META.cmp || {})[u] && META.cmp[u].v) ? '<span style="position:absolute;top:0;right:0;display:flex;background:#000a;border-radius:0 0 0 4px">' + arw(META.cmp[u].v, F.base || '') + '</span>' : '') + (i.i ? '<img class="ic" src="' + i.i + '">' : '<img class="ic" data-id="' + esc(x[0]) + '">') + '<b style="font-size:9px">' + esc((i.n || x[0]).slice(0, 10)) + '</b>' + rbar(i.r) + '</div>'; }).join(''); $f('fGear').querySelectorAll('img.ic[data-id]').forEach(im => setIcon(im, F.base || '')); }
    const eq = {}; Object.values(F.equip || {}).forEach(v => { if (v && typeof v === 'string') eq[v] = 1; });
    const ws = Object.keys(F.equip || {}).filter(sl => F.equip[sl] && F.wu && F.wu[sl]);
    const wsig = (META.gr ? 'G' : '') + (META.rar ? 'R' : '') + ws.map(sl => F.wu[sl]).join('|') + Object.keys(META.info || {}).length + Object.keys(META.det || {}).length;
    if ($f('fEq').dataset.sig !== wsig) { $f('fEq').dataset.sig = wsig; $f('fEq').className = 'ig'; $f('fEq').innerHTML = ws.map(sl => { const u = F.wu[sl], id = F.equip[sl], i = (META.info || {})[id] || {}, d = (META.det || {})[u] || {}; return '<div class="it" data-u="' + esc(u) + '" style="' + gbg(d.g) + hl(u) + '">' + star(u) + (i.i ? '<img class="ic" src="' + i.i + '">' : '<img class="ic" data-id="' + esc(id) + '">') + '<b style="font-size:9px">' + esc((i.n || id).slice(0, 10)) + '</b>' + rbar(i.r) + '</div>'; }).join(''); $f('fEq').querySelectorAll('img.ic[data-id]').forEach(im => setIcon(im, F.base || '')); }
    const M = F.mats || {}, cc = { 'ทั้งหมด': 0 };
    Object.keys(M).forEach(k => { const c = catOf(k); cc[c] = (cc[c] || 0) + 1; cc['ทั้งหมด']++; });
    if (!cc[catSel]) catSel = 'ทั้งหมด';
    $f('fChips').innerHTML = Object.keys(cc).map(c => '<button data-c="' + esc(c) + '" style="margin:2px;padding:2px 7px;border-radius:10px;border:1px solid #456;background:' + (c === catSel ? '#ffd166;color:#000' : '#223;color:#cde') + '">' + esc(c) + ' ' + cc[c] + '</button>').join('');
    const sub = {}; Object.keys(M).forEach(k => { if (catSel === 'ทั้งหมด' || catOf(k) === catSel) sub[k] = M[k]; });
    $f('fMatsS').textContent += ' · หนักรวม ' + fmt(wSum(M)) + (F.cur && F.cur.cap ? ' (' + (wSum(M) / F.cur.cap * 100).toFixed(1) + '% ของที่ถือได้)' : '');
    grid($f('fMats'), sub, null, (F.base || '') , 200);
  }
  $f('fStart').onclick = () => { cmd('start'); setTimeout(() => $f('fStat').textContent = F ? $f('fStat').textContent : 'ส่งคำสั่งแล้ว: ถ้าไม่ขยับ รีเฟรชแท็บเกมหนึ่งครั้ง', 3000); };
  $f('fStop').onclick = () => cmd('stop');
  $f('fReset').onclick = () => { cmd('reset'); setTimeout(() => chrome.storage.local.remove('farm'), 400); };
  $f('fCopy').onclick = () => { const s = summary(); if (s) { try { navigator.clipboard.writeText(s); $f('fStat').textContent = 'คัดลอกสรุปแล้ว'; } catch (e) {} } };
  const load = v => { try { F = v ? JSON.parse(v) : null; } catch (e) { F = null; } render(); };
  chrome.storage.local.get('farm', d => load(d.farm));
  chrome.storage.onChanged.addListener(c => { if (c.farm) load(c.farm.newValue); });
  setInterval(() => { if (F && F.on) render(); }, 1000);
})();
