// อ่านข้อความบนหน้าเกมแบบอ่านอย่างเดียว: ไม่แก้ DOM ไม่คลิก ไม่ส่งคำขอ
(() => {
  if (window.__ncHelper) return; window.__ncHelper = 1;
  const MARK = 'อันดับสดรวมทุกแชนแนล';
  let bossNames = [], player = '';
  const load = () => chrome.storage.local.get(['name', 'bossNames'], d => { player = (d.name || '').trim(); bossNames = d.bossNames || []; });
  load(); chrome.storage.onChanged.addListener(load);

  const toSec = s => {
    let t = 0, ok = false;
    for (const m of s.matchAll(/(\d+)\s*(ชั่วโมง|ชม\.?|นาที|วินาที|วิ)/g)) {
      ok = true; const n = +m[1], u = m[2];
      t += /ชม|ชั่วโมง/.test(u) ? n * 3600 : /นาที/.test(u) ? n * 60 : n;
    }
    return ok ? t : null;
  };

  // อ่านตาราง "แข่งล่าบอส": ทุกแถวลงท้ายด้วยปุ่ม "ดูอันดับ" จึงตัดตามนั้น
  // แต่ละแถว = ชื่อ Lv N แมพ [กำลังแข่ง|ยังไม่เกิด] เหลือ N นาที  (ไม่พึ่งการขึ้นบรรทัดใหม่)
  function parseRows(txt) {
    const flat = txt.replace(/[\s\u00a0]+/g, ' ');
    const segs = flat.split('ดูอันดับ');
    const rows = [];
    for (let i = 0; i < segs.length - 1; i++) {
      let seg = segs[i];
      if (i === 0) { const h = seg.search(/สถานะ\s*:?(?!.*สถานะ)/); if (h >= 0) seg = seg.slice(h).replace(/^สถานะ\s*:?/, ''); }
      seg = seg.trim();
      if (seg.length > 300) continue;
      const m = seg.match(/^(.+?)\s+Lv\.?\s*(\d+)\s*(.*)$/);
      if (!m) continue;
      const name = m[1].trim(), lv = +m[2]; let rest = m[3].trim();
      const cm = rest.match(/เกิด\s*(\d{1,2}):(\d{2})/);  // เวลานาฬิกาที่บอสจะเกิด เช่น "เกิด 20:54 (อีก 50 นาที)"
      if (cm) rest = rest.replace(/เกิด\s*\d{1,2}:\d{2}\s*\(?/, ' ').replace(/\)\s*$/, '').replace(/\s+/g, ' ').trim();
      const k = rest.search(/กำลังแข่ง|กำลัง|ยังไม่เกิด|รอเกิด|เหลือ|อีก/);
      const map = (k > 0 ? rest.slice(0, k) : rest).trim();
      const st = k >= 0 ? rest.slice(k).trim() : '';
      if (!st && !/นาที|วินาที|ชม/.test(rest)) continue;
      const active = /กำลัง/.test(st), sec = toSec(st || rest);
      let abs = null;
      if (cm && !active && sec != null) {
        const d = new Date(); d.setHours(+cm[1], +cm[2], 0, 0); let t = d.getTime(); if (t < Date.now() - 60000) t += 864e5;
        if (Math.abs((t - Date.now()) / 1000 - sec) <= 180) abs = t;  // ใช้เมื่อสอดคล้องกับ "อีก N นาที" เท่านั้น
      }
      rows.push({ n: name, lv, map, st, active, sec, abs });
    }
    return rows;
  }


  // ===== ไฮไลท์ (วาดกรอบทับเท่านั้น: คลิกทะลุ ไม่แก้เกม ไม่ส่งคำขอ ไม่คลิกแทน) =====
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = '<style>.b{position:fixed;border:3px solid #ff4d4d;border-radius:8px;box-shadow:0 0 0 2px #fff8,0 0 14px #ff4d4d;animation:p 1s infinite alternate;box-sizing:border-box}.b.r{border-color:#ffd166;box-shadow:0 0 0 2px #fff8,0 0 14px #ffd166}.l{position:fixed;font:700 12px system-ui;color:#111;background:#ffd166;padding:1px 6px;border-radius:6px}.l.m{background:#ff4d4d;color:#fff}@keyframes p{from{opacity:.55}to{opacity:1}}</style><div id="c"></div>';
  const layer = root.getElementById('c');
  let target = null, hlOn = true, ann = {}, annLoaded = false;
  const loadT = () => chrome.storage.local.get(['target', 'hlOn', 'ann'], d => {
    target = d.target || null; hlOn = d.hlOn !== false; ann = d.ann || {}; annLoaded = true; draw();
  });
  loadT(); chrome.storage.onChanged.addListener(loadT);
  const norm = s => s.replace(/[\s ]+/g, ' ').trim();
  // เรียนรู้แมพจริงจากประกาศในแชท (อ่านข้อความที่แสดงอยู่เท่านั้น) แล้วจำไว้ แม้ข้อความจะหายไปแล้ว
  function parseAnn(text) {
    const out = Object.create(null);
    for (const line of String(text || '').split('\n')) {
      const t = norm(line);
      const sighting = t.match(/(?:มีข่าวว่า|มีคนเห็น)\s*(.+?)\s+(?:กำลังเดิน\s*อยู่\s*แถว|แถว)\s*([^()]*)\(([^()]+)\)/);
      const spawn = !sighting && t.match(/บอส\s*(.+?)\s*\(Lv\s*\d+\)\s*จะเกิดที่\s*(.+?)\s*ทุกแชนแนล/);
      if (!sighting && !spawn) continue;

      const [, name, location] = sighting || spawn;
      const full = norm(sighting ? sighting[3] : location);
      const spot = sighting ? norm(location) : '';
      const map = norm(full.split('·').pop());
      if (!map) continue;
      const clock = t.match(/^(\d{1,2}:\d{2}(?::\d{2})?)(?!\d)/)?.[1];
      out[norm(name)] = { map, full, spot, ...(clock && { clock }) };
    }
    return out;
  }

  function announcementTime(clock, now) {
    if (!clock) return now;
    const [hours, minutes, seconds = 0] = clock.split(':').map(Number);
    if (hours >= 24 || minutes >= 60 || seconds >= 60) return now;
    const date = new Date(now);
    date.setHours(hours, minutes, seconds, 0);
    if (date.getTime() > now) date.setDate(date.getDate() - 1);
    return date.getTime();
  }

  function learn(text) {
    if (!annLoaded || !chrome.runtime?.id) return;
    const found = parseAnn(text), entries = Object.entries(found);
    if (!entries.length) return;
    let changed = false;
    const now = Date.now();
    for (const [name, value] of entries) {
      const previous = ann[name], t = announcementTime(value.clock, now);
      const sameLocation = previous?.map === value.map && previous.full === value.full && previous.spot === value.spot;
      // A chat line can remain visible across scans long after its original announcement.
      if (sameLocation && (!value.clock || (value.clock === previous.clock && t === previous.t))) continue;
      if (previous?.clock && value.clock && t < previous.t) continue;
      ann[name] = { ...value, t };
      changed = true;
    }
    if (changed) {
      for (const name of Object.keys(ann)) {
        if (!Object.hasOwn(found, name) && now - ann[name].t > 3600000) delete ann[name];
      }
      try { chrome.storage.local.set({ ann }); } catch (e) {}
      draw();
    }
  }
  const t0 = Date.now(), seenA = new Set();
  function anchors(text) {
    if (Date.now() - t0 < 6000) return;  // ข้ามประวัติแชทที่โหลดตอนเปิดหน้า
    for (const line of String(text || '').split('\n')) {
      const t = norm(line); if (!t) continue;
      let m = null, msg = null;
      if ((m = t.match(/ปราบ\s*(.+?)\s*สำเร็จ.*?กลับมาอีกใน\s*(\d+)\s*(นาที|ชม|ชั่วโมง)/))) msg = { type: 'anchor', kind: 'soon', boss: norm(m[1]), min: +m[2] * (m[3] === 'นาที' ? 1 : 60) };
      else if ((m = t.match(/(?:แชนแนลนี้ล้ม|หลุดออกจากร่างของ)\s*(.+?)\s*แล้ว/))) msg = { type: 'killed', boss: norm(m[1]) };
      else if ((m = t.match(/อีก\s*(\d+)\s*นาที\s*บอส\s*(.+?)\s*\(Lv\s*\d+\)\s*จะเกิดที่/))) msg = { type: 'anchor', kind: 'soon', boss: norm(m[2]), min: +m[1] };
      else if ((m = t.match(/(?:มีข่าวว่า|มีคนเห็น)\s*(.+?)\s+(?:กำลังเดินอยู่แถว|แถว)/))) msg = { type: 'anchor', kind: 'on', boss: norm(m[1]) };
      if (!msg) continue;
      const k = t + '|' + Math.floor(Date.now() / 20000); if (seenA.has(k)) continue; seenA.add(k);
      try { chrome.runtime.sendMessage(msg, () => void chrome.runtime.lastError); } catch (e) {}
    }
  }
  let moT = 0;
  try {
    new MutationObserver(muts => {
      let tx = '';
      for (const m of muts) {
        for (const n of m.addedNodes) { if (host.contains(n)) continue; const t = n.textContent || ''; if (t.length < 600) tx += t.replace(/(ระบบ)/g, '\n$1') + '\n'; }
        if (m.type === 'characterData' && m.target.parentElement && !host.contains(m.target)) tx += (m.target.parentElement.textContent || '') + '\n';
      }
      if (tx.includes('กำลังเดินอยู่แถว') || tx.includes('มีคนเห็น') || tx.includes('จะเกิดที่') || tx.includes('ล้ม') || tx.includes('หลุดออกจากร่าง') || tx.includes('กลับมาอีกใน')) { anchors(tx); learn(tx); }
    }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  } catch (e) {}
  function excluded(el) {
    let a = el;
    for (let i = 0; i < 10 && a; i++, a = a.parentElement) {
      const t = a.textContent || '';
      if (t.length < 4000 && (t.includes('ดูอันดับ') || t.includes('อันดับสดรวม') || t.includes('แข่งล่าบอส'))) return true;
    }
    return false;
  }
  function findRect(str, exact, scope) {
    if (!str || !document.body || !scope) return null;
    const w = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    let best = null, ba = 1e12, n;
    while ((n = w.nextNode())) {
      const t = norm(n.nodeValue); if (!t) continue;
      if (exact ? t !== str : !t.includes(str)) continue;
      const el = n.parentElement; if (!el || host.contains(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) continue;
      const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
      if (excluded(el)) continue;
      const a = r.width * r.height; if (a < ba) { ba = a; best = r; }
    }
    return best;
  }
  function box(r, cls, label) {
    const d = document.createElement('div'); d.className = 'b ' + cls;
    Object.assign(d.style, { left: r.left - 4 + 'px', top: r.top - 4 + 'px', width: r.width + 8 + 'px', height: r.height + 8 + 'px' });
    const l = document.createElement('div'); l.className = 'l ' + (cls === 'r' ? '' : 'm'); l.textContent = label;
    Object.assign(l.style, { left: r.left - 4 + 'px', top: Math.max(0, r.top - 24) + 'px' });
    layer.append(d, l);
  }
  let mwEl = null, mwT = 0;
  function mapWin() {
    const ok = el => el && el.isConnected && (() => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 4 && r.height > 4 && cs.visibility !== 'hidden' && cs.display !== 'none'; })();
    if (ok(mwEl)) return mwEl;
    mwEl = null;
    if (Date.now() - mwT < 1500) return null;  // ค้นหาไม่ถี่ ลดภาระ
    mwT = Date.now();
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) {
      if (norm(n.nodeValue) !== 'เมืองหอระฆัง') continue;
      let a = n.parentElement; if (!a || host.contains(a) || excluded(a)) continue;
      while (a.parentElement && a !== document.body && !((a.textContent || '').includes('ที่ราบสูง') && (a.textContent || '').includes('ดินแดนเหนือ'))) a = a.parentElement;
      if (ok(a) && a !== document.body) { mwEl = a; return a; }
    }
    return null;
  }
  function draw() {
    layer.textContent = '';
    if (!host.isConnected) document.documentElement.appendChild(host);
    // ป้ายสถานะ (ชั่วคราว): ให้รู้ว่าสคริปต์ของส่วนเสริมทำงานอยู่ไหมและติดที่ขั้นไหน
    const st = document.createElement('div'); st.className = 'l'; st.style.cssText = 'left:8px;bottom:22px;top:auto;font-size:11px;background:#0a3;color:#fff;max-width:70vw';
    const scope0 = (target && hlOn) ? mapWin() : null;
    st.textContent = 'NCH ✓ เป้า=' + (target ? target.n : 'ไม่มี') + ' | ไฮไลท์=' + (hlOn ? 'เปิด' : 'ปิด') + ' | หน้าต่างแผนที่=' + (scope0 ? 'เจอ' : 'ไม่เจอ') + ' | ช่องแมพ=' + document.querySelectorAll('.mw-pin').length;
    layer.append(st);
    if (!target || !hlOn) return;
    // วาดเฉพาะตอนหน้าต่างแผนที่เปิดอยู่จริง (เห็นช่องแมพบนจอ) และค้นหาเฉพาะภายในหน้าต่างนั้น
    const scope = mapWin();   // แถบแท็บภูมิภาคของหน้าต่างแผนที่ (มีทุกแท็บ รวมถึง "แมพนี้")
    if (!scope) return;
    const vp = document.querySelector('.mw-pin');  // ช่องแมพมีเฉพาะแท็บภูมิภาค
    const skip = ['', 'จากตารางเกม', 'ไม่ระบุแมพ', 'ดันเจี้ยน'];  // วิกิไม่ระบุภูมิภาคของดันเจี้ยน
    const rname = target.reg === 'ทางเหนือ' ? 'ดินแดนเหนือ' : target.reg;  // ชื่อแท็บในเกม
    if (rname && !skip.includes(rname)) {
      const r = findRect(norm(rname), true, scope);
      if (r) box(r, 'r', '① ' + rname);
    }
    const announcement = vp ? Announcements.latest(ann, target.n) : null;
    const am = announcement?.map || '';
    const tmaps = [am, target.map].filter(Boolean);   // ชื่อจากประกาศก่อน, ไม่เจอช่องค่อยลองทางเข้า/แมพจากตาราง
    if (tmaps.length) {
      const strip = x => norm(x.replace(/ชั้น\s*\S+/g, ''));
      const cands = [];
      for (const tm of tmaps) {
        const full = norm(tm), parts = full.split(/\s*[·›>|\/]\s*/).map(norm).filter(Boolean).reverse();
        for (const c of [full, ...parts]) for (const v of [c, strip(c), norm(c.split(' ')[0])]) if (v && v.length >= 3 && !cands.includes(v)) cands.push(v);
      }
      // ช่องแมพในหน้าต่างแผนที่ = button.mw-pin[title=ชื่อแมพ] (อ่านอย่างเดียว วาดวงทับ)
      const pins = [...document.querySelectorAll('.mw-pin[title]')].map(el => ({ el, t: norm(el.getAttribute('title') || '') }));
      const vis = el => { const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
      const announcedPin = announcement && pins.find(p => vis(p.el) && Announcements.matchesMap(announcement, p.t));
      let hit = announcedPin?.el || null, hc = am;
      if (!hit) {
        for (const c of cands) {
          const m = pins.find(p => p.t === c && vis(p.el)) || pins.find(p => p.t && (p.t.includes(c) || c.includes(p.t)) && p.t.length >= 3 && vis(p.el));
          if (m) { hit = m.el; hc = c; break; }
        }
      }
      const dbg = document.createElement('div'); dbg.className = 'l'; dbg.style.cssText = 'left:8px;bottom:8px;top:auto;font-size:11px;background:#222;color:#fff;max-width:60vw';
      dbg.textContent = 'ช่วยดีบัก ② บอส=' + (target.n || '-') + ' | ประกาศ=' + (am || 'ไม่พบ') + ' | ช่องทั้งหมด=' + pins.length + ' | เจอ=' + (hit ? hit.getAttribute('title') : 'ไม่เจอ') + ' | ตัวอย่าง=' + pins.slice(0, 4).map(p => p.t).join(',');
      layer.append(dbg);
      if (hit?.classList.contains('here') && (!announcement || hit === announcedPin?.el)) {
        try { chrome.storage.local.remove('target'); } catch (e) {}
        target = null;
        return;
      }
      if (hit) {
        const r = hit.getBoundingClientRect(), d = Math.max(r.width, r.height) + 14;
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const o = document.createElement('div'); o.className = 'b m';
        Object.assign(o.style, { left: cx - d / 2 + 'px', top: cy - d / 2 + 'px', width: d + 'px', height: d + 'px', borderRadius: '50%' });
        const l = document.createElement('div'); l.className = 'l m'; l.textContent = '② ' + (hit.getAttribute('title') || hc);
        Object.assign(l.style, { left: cx - d / 2 + 'px', top: Math.max(0, cy - d / 2 - 22) + 'px' });
        layer.append(o, l);
      } else {
        // ไม่เจอช่องแมพ: ไม่วาดอะไร (กันวงขึ้นผิดที่)
      }
    }
  }
  setInterval(() => { if (!chrome.runtime || !chrome.runtime.id) { host.remove(); return; } try { draw(); } catch (e) { try { layer.textContent = ''; const x = document.createElement('div'); x.className = 'l'; x.style.cssText = 'left:8px;bottom:8px;top:auto;background:#900;color:#fff'; x.textContent = 'ERR ' + (e && e.message || e); layer.append(x); } catch (e2) {} } }, 1000);

  let timer;
  function scan() {
    // ส่วนขยายถูกรีโหลด: สคริปต์เก่าในแท็บนี้หยุดเอง (รีเฟรชแท็บเพื่อใช้ตัวใหม่)
    if (!chrome.runtime || !chrome.runtime.id) { clearInterval(timer); return; }
    try { scan2(); } catch (e) { report(String(e && e.message || e)); }
  }
  function report(err) {
    try { chrome.runtime.sendMessage({ type: 'scan', textLen: 0, canvases: 0, hasRanking: false, seen: [], playerInRanking: false, autoTick: [], rows: [], sample: '', err }, () => void chrome.runtime.lastError); } catch (e) {}
  }
  function scan2() {
    const txt = document.body ? document.body.innerText || '' : '';
    try { learn(txt); } catch (e) {}
    const canvases = document.querySelectorAll('canvas').length;
    if (!txt.length && !canvases) return;
    let rows = [], perr = '';
    try { rows = parseRows(txt); } catch (e) { perr = String(e && e.message || e); }
    const pi = txt.indexOf('ดูอันดับ');
    const probe = pi >= 0 ? txt.slice(Math.max(0, pi - 140), pi + 20).replace(/\n/g, '⏎').replace(/\t/g, '⇥') : '';
    const i = txt.indexOf(MARK);
    const hasRanking = i >= 0;
    let autoTick = [], seen = [], playerInRanking = false;
    if (hasRanking) {
      // บอสของแผงอันดับ = ชื่อบอสที่อยู่ใกล้หัวแผงที่สุด (ก่อนข้อความ "อันดับสด...") ไม่ใช่ทุกชื่อในรายการ
      const before = txt.slice(Math.max(0, i - 300), i);
      let best = null, bend = -1;
      for (const n of bossNames) {
        const k = before.lastIndexOf(n);
        if (k < 0) continue;
        const end = k + n.length;
        if (end > bend || (end === bend && n.length > best.length)) { best = n; bend = end; }
      }
      seen = best ? [best] : [];
      // ดูชื่อเฉพาะรอบปัจจุบัน (ก่อนหัวข้อ "ผลรอบ...") ไม่นับรอบก่อนหน้า
      const after = txt.slice(i + MARK.length, i + 2500);
      const j = after.indexOf('ผลรอบ');
      const section = j >= 0 ? after.slice(0, j) : after.slice(0, 700);
      playerInRanking = !!player && section.includes(player);
      if (playerInRanking && best) autoTick = [best];
    }
    chrome.runtime.sendMessage({
      type: 'scan', textLen: txt.length, canvases, hasRanking, seen, playerInRanking, autoTick,
      rows, err: perr, frame: (window === window.top ? 'top' : 'iframe') + ' ' + location.host, sample: rows.length ? JSON.stringify(rows[0]) : probe
    }, () => void chrome.runtime.lastError);
  }
  timer = setInterval(scan, 3000); scan();
})();
