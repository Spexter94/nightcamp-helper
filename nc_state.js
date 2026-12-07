// อ่านอย่างเดียว: ข้อมูลที่เกมถือไว้ในหน้าเว็บอยู่แล้ว (window.NC) — กระเป๋าอุปกรณ์ ชื่อ/ราคา/น้ำหนักไอเทม ไอคอน
// ไม่แก้ข้อมูล ไม่สั่งเกม ไม่ส่งอะไรออกนอกเครื่อง (ส่งเข้า extension ผ่าน window.postMessage เท่านั้น)
(() => {
  if (window.top !== window || window.__ncState) return; window.__ncState = 1;
  const post = d => window.postMessage(Object.assign({ __nc: 1 }, d), '*');
  let metaSent = false, sentIco = {}, icoTry = {}, sentU = {}, rollI = 0;
  function tick() {
    try {
      const NC = window.NC, P = NC && NC.game && NC.game.player;
      if (!P || !NC.ITEMS) return;
      const out = { t: 'state' };
      if (!metaSent && NC.MATERIALS) {
        const mm = {};
        for (const id in NC.MATERIALS) {
          const m = NC.MATERIALS[id]; if (!m) continue;
          let w = 1; try { if (NC.Weight && NC.Weight.matUnit) w = NC.Weight.matUnit(id); } catch (e) {}
          let pic = ''; try { pic = String(NC.matIcon(id) || ''); } catch (e) {}
          mm[id] = [String(m.name || ''), +m.price || 0, +w || 1, String(m.desc || '').slice(0, 140), pic];
        }
        out.mm = mm; out.gu = (NC.Weight && NC.Weight.gearUnit) || 10; metaSent = true;
        try { const rar = {}; for (const k in NC.RARITY) rar[k] = NC.RARITY[k].color; out.rar = rar; out.gr = (NC.Grade && NC.Grade.GRADES || []).map(g => [g.name, g.color]); } catch (e) {}
      }
      const bag = Array.isArray(P.bag) ? P.bag : Object.values(P.bag || {});
      const list = bag.filter(x => x && x.id).map(x => [x.u, x.id, x.g || 0]);
      out.bag = list; out.wu = P.wu || {};
      const info = {}; let n = 0;
      const ids = list.map(x => x[1]).concat(Object.keys(P.mats || {}).filter(k => NC.ITEMS[k]));
      for (const id of ids) {
        if (sentIco[id] || n > 40) continue;
        const it = NC.ITEMS[id] || {}; const o = { n: String(it.name || ''), r: it.rarity || '', s: it.slot || '', lv: it.lvReq || 0, st: it.stats || null, d: String(it.desc || '').slice(0, 220) };
        let okIco = false;
        try { const c = NC.itemIcon(id, 56, false); if (c && c.width) { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let a = 0; for (let k = 3; k < d.length; k += 4) if (d[k] > 10) a++; if (a >= 20) { o.i = c.toDataURL('image/webp', 0.85); okIco = true; } } } catch (e) {}
        info[id] = o; n++;
        if (okIco || (icoTry[id] = (icoTry[id] || 0) + 1) > 30) sentIco[id] = 1;  // ไอคอนยังไม่โหลด (โปร่งใส) → ลองใหม่รอบหน้า ไม่ล็อกว่าส่งแล้ว
      }
      if (n) out.info = info;
      const det = {}; let nd = 0;
      for (const x of bag) {
        if (!x || !x.u || sentU[x.u] || nd > 30) continue; sentU[x.u] = 1; nd++;
        const it = NC.ITEMS[x.id] || {}, d = { g: x.g || 0, ref: x.ref || 0, sh: x.sh || 0, tn: x.taint || '', rows: [], lines: [] };
        try { d.rows = (x.rows || []).map(r => String(NC.rowText(r) || '').replace(/<[^>]*>/g, '')); } catch (e) {}
        try { if (NC.ItemRoll) d.lines = (NC.ItemRoll.lines(it, x) || []).map(l => ({ l: String(l.label || ''), v: String(l.value || ''), r: String(l.range || '') })); } catch (e) {}
        try { if (NC.ItemRoll && NC.ItemRoll.luck) { const k = NC.ItemRoll.luck(it, x); if (k) d.lk = { w: String(k.word || ''), k: String(k.key || ''), u: +k.u || 0, c: String(k.color || '') }; } } catch (e) {}
        det[x.u] = d;
      }
      if (nd) out.det = det;
      // เทียบ "สแตตพื้นฐาน" กับชิ้นที่สวมอยู่ในช่องเดียวกัน (ไม่นับออปชัน/แปดเปื้อน/ตีบวก)
      try {
        const W = NC.WCmp, worn = new Set(Object.values(P.wu || {})), cand = bag.filter(x => x && x.id && !worn.has(x.u) && NC.ITEMS[x.id] && NC.ITEMS[x.id].slot && !/^(fashion|hair|fhat|frobe|tail|pet)$/.test(NC.ITEMS[x.id].slot));
        const base = it => { const o = Object.assign({}, it.stats || {}); if (Array.isArray(it.dmg)) { o.dmg = (it.dmg[0] + it.dmg[1]) / 2; if (it.aspd) o.aspd = it.aspd; } return o; };
        const cmp = {};
        for (const x of cand) {
          const it = NC.ITEMS[x.id]; let key = it.slot; try { if (W && W.rivalKey) key = W.rivalKey(P, it) || key; } catch (e) {}
          const wid = (P.equip || {})[key], wi = wid && NC.ITEMS[wid]; if (!wi) continue;
          const A = base(it), B = base(wi), d = {}; let up = 0, dn = 0;
          for (const k of new Set(Object.keys(A).concat(Object.keys(B)))) { const a = A[k] || 0, b = B[k] || 0, sg = a > b + 1e-9 ? 1 : a < b - 1e-9 ? -1 : 0; if (sg > 0) up++; if (sg < 0) dn++; d[k] = [+a.toFixed(3), +b.toFixed(3), sg]; }
          cmp[x.u] = { w: wid, v: up && dn ? 2 : up ? 1 : dn ? -1 : 0, d };
        }
        out.cmp = cmp;
      } catch (e) {}
      if (out.mm || out.bag) post(out);
    } catch (e) {}
  }
  setInterval(tick, 3000);
})();
