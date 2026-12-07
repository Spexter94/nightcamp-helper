// ฟังข้อความขาเข้าของ WebSocket แบบอ่านอย่างเดียว (ไม่แตะขาออก ไม่ส่งอะไร ไม่แก้ข้อมูล)
// 1) โหมดจับตัวอย่าง (ปุ่ม "จับข้อมูลเกม") 2) โหมดฟาม: ถอดข้อความสถานะ (JSON) เก็บดรอป/มอนที่ตาย/กระเป๋า
// ไม่เก็บ URL ส่วน query (มีโทเคน)
(() => {
  if (window.__ncWS) return; window.__ncWS = 1;
  const W = window.WebSocket; if (!W) return;
  let rec = null, farm = null;
  const post = d => window.postMessage(Object.assign({ __nc: 1 }, d), '*');
  const rvar = (u, i) => { let v = 0, sh = 0, b; do { b = u[i++]; v += (b & 127) * 2 ** sh; sh += 7; } while (b & 128 && i < u.length + 1); return [v, i]; };
  // ซองข้อความ: 'r' + ความยาว(varint) + protobuf {f1=ห้อง, f3=ชนิด, f4=เนื้อหา}
  function env(u) {
    if (u[0] !== 0x72) return null;
    let l, i; [l, i] = rvar(u, 1);
    const end = Math.min(u.length, i + l); let ty = null, pl = null;
    while (i < end) {
      let k; [k, i] = rvar(u, i); const f = k >> 3, w = k & 7;
      if (w === 0) { let v; [v, i] = rvar(u, i); if (f === 3) ty = v; }
      else if (w === 2) { let n; [n, i] = rvar(u, i); if (f === 4) pl = u.subarray(i, i + n); i += n; }
      else break;
    }
    return { ty, pl };
  }
  async function inflate(u) {
    const ds = new DecompressionStream('deflate'); const w = ds.writable.getWriter(); w.write(u); w.close();
    return new Uint8Array(await new Response(ds.readable).arrayBuffer());
  }

  // ---------- โหมดฟาม ----------
  async function farmMsg(d) {
    if (!farm || !(d instanceof ArrayBuffer)) return;
    const e = env(new Uint8Array(d));
    if (!e || !e.pl || (e.ty !== 101 && e.ty !== 201)) return;
    let p = e.pl; if (p[0] === 0x78) p = await inflate(p);
    const jl = p[1] | (p[2] << 8) | (p[3] << 16) | (p[4] << 24);
    const j = JSON.parse(new TextDecoder().decode(p.subarray(5, 5 + jl)));
    if (!farm) return;
    const warm = Date.now() - farm.t0 < 4000;
    if (Array.isArray(j.loot)) {
      for (const l of j.loot) {
        if (!l || farm.loot.has(l.id)) continue;
        farm.loot.add(l.id);
        try { const LS = window.__ncLootS = window.__ncLootS || {}, sg = Object.keys(l).sort().join(','); if (!LS[sg] && Object.keys(LS).length < 20) LS[sg] = JSON.stringify(l).slice(0, 400); } catch (e) {}
        if (!warm) farm.q.loot.push([l.itemId || l.material || '?', l.count || 1, l.gold || 0]);
      }
    }
    if (Array.isArray(j.monsters)) {
      for (const m of j.monsters) {
        if (!m) continue;
        if (m.type) farm.mon[m.id] = { t: m.type, lv: m.lv || 0 };
        if ((m.dead === 1 || m.dead === true) && m.respawnAt) {
          const key = m.id + '|' + m.respawnAt;
          if (farm.dead.has(key)) continue;
          farm.dead.add(key);
          if (!warm) { const i = farm.mon[m.id] || {}; farm.q.kills.push([i.t || '?', i.lv || 0]); }
        }
      }
    }
    if (j.self) { try { const o = {}; for (const k in j.self) { const v = j.self[k]; o[k] = Array.isArray(v) ? 'arr' + v.length + ' ' + JSON.stringify(v[0]).slice(0, 160) : v && typeof v === 'object' ? 'obj' + Object.keys(v).length + ' ' + JSON.stringify(v).slice(0, 120) : String(v).slice(0, 40); } window.__ncSelf = o; const A = window.__ncSelfAll = window.__ncSelfAll || {}; Object.assign(A, o); } catch (e) {} }
    try { const M = window.__ncMkt = window.__ncMkt || {}, re = /market|mkt|price|listing|watch|mail|shop|npc/i; for (const k in j) if (re.test(k)) M['top.' + k] = JSON.stringify(j[k]).slice(0, 1500); if (j.self) for (const k in j.self) if (re.test(k)) M['self.' + k] = JSON.stringify(j.self[k]).slice(0, 1500); } catch (e) {}
    if (j.self && j.self.market && j.self.market.prices) { try { const mk = j.self.market; window.__ncMarket = { market: mk, stack: j.self.marketStack }; const sg = mk.day + '|' + mk.week + '|' + (mk.weekly || []).join(','); if (sg !== farm.mkSig || Date.now() - (farm.mkT || 0) > 60000) { farm.mkSig = sg; farm.mkT = Date.now(); post({ t: 'mkt', prices: mk.prices, weekly: mk.weekly || [], day: mk.day, stack: j.self.marketStack || {} }); } } catch (e) {} }
    try { const T = window.__ncTop = window.__ncTop || {}; for (const k in j) if (k !== 'self') { const v = j[k]; T[k] = Array.isArray(v) ? 'arr' + v.length + ' ' + JSON.stringify(v[0]).slice(0, 140) : v && typeof v === 'object' ? 'obj' + Object.keys(v).length + ' ' + JSON.stringify(v).slice(0, 120) : String(v).slice(0, 40); } } catch (e) {}
    if (j.self && j.self.equip) { try { const sg = JSON.stringify(j.self.equip); if (sg !== farm.eqSig) { farm.eqSig = sg; post({ t: 'gear', equip: j.self.equip }); } } catch (e) {} }
    if (j.self && j.self.mats) Object.assign(farm.q.mats, j.self.mats);
    if (farm.loot.size > 4000) farm.loot.clear();
    if (farm.dead.size > 4000) farm.dead.clear();
  }
  setInterval(() => {
    if (!farm) return;
    const q = farm.q;
    if (q.loot.length || q.kills.length || Object.keys(q.mats).length) {
      post({ t: 'ev', loot: q.loot, kills: q.kills, mats: q.mats });
      farm.q = { loot: [], kills: [], mats: {} };
    }
  }, 1000);

  // ---------- โหมดจับตัวอย่าง ----------
  function finish() {
    if (!rec) return;
    const r = rec; rec = null;
    if (r.n) post({ t: 'wsdump', data: { ms: r.ms, n: r.n, bytes: r.bytes, hosts: r.hosts, cnt: r.cnt, samples: r.s } });
    else post({ t: 'wsnone' });
  }
  function sample(d, host) {
    if (!rec) return;
    if (Date.now() > rec.until) { finish(); return; }
    rec.n++;
    if (!rec.hosts.includes(host)) rec.hosts.push(host);
    const len = typeof d === 'string' ? d.length : (d.byteLength || d.size || 0);
    rec.bytes += len;
    let keep = true, ty = '';
    if (d instanceof ArrayBuffer) { const e = env(new Uint8Array(d)); ty = e ? e.ty : '?'; rec.cnt[ty] = (rec.cnt[ty] || 0) + 1; keep = rec.cnt[ty] <= 4 || rec.cnt[ty] % 50 === 0; }
    if (!keep || rec.s.length >= 220) return;
    const t = Math.round((Date.now() - rec.t0) / 100) / 10;
    if (typeof d === 'string') rec.s.push({ t, k: 'str', len, v: d.slice(0, 400) });
    else if (d instanceof ArrayBuffer) { const u = new Uint8Array(d); let b = ''; if (len <= 6000) { for (let i = 0; i < u.length; i += 8192) b += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); } rec.s.push({ t, k: 'bin', ty, len, b64: b ? btoa(b) : '' }); }
  }
  class NCWS extends W {
    constructor(...a) {
      super(...a);
      let host = '';
      try { const u = new URL(this.url); host = u.origin + u.pathname; } catch (e) {}
      this.addEventListener('message', ev => {
        try { sample(ev.data, host); } catch (e) {}
        try { if (farm) farmMsg(ev.data).catch(() => {}); } catch (e) {}
      });
    }
  }
  window.WebSocket = NCWS;
  window.addEventListener('message', e => {
    const m = e.data;
    if (e.source !== window || !m) return;
    if (m.__nc_cmd === 'rec') {
      rec = { t0: Date.now(), until: Date.now() + m.ms, ms: m.ms, n: 0, bytes: 0, hosts: [], s: [], cnt: {} };
      setTimeout(finish, m.ms + 400);
    } else if (m.__nc_cmd === 'farm') {
      farm = m.on ? { t0: Date.now(), loot: new Set(), dead: new Set(), mon: {}, q: { loot: [], kills: [], mats: {} } } : null;
    }
  });
})();
