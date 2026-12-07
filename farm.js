// บันทึกการฟาม (อ่านอย่างเดียว): ตัวเลขจากหน้าจอเกม (เลเวล เงิน EXP% Job% น้ำหนัก แมพ) + ดรอป/มอนที่ตาย/กระเป๋าจากตัวถอดข้อความ (ws_hook.js)
(() => {
  if (window.top !== window || window.__ncFarm) return; window.__ncFarm = 1;
  const num = s => +String(s).replace(/,/g, '');
  const now = () => Date.now();
  let S = null, lastSave = 0, META = {};
  try { chrome.storage.local.get('meta', d => { META = d.meta || {}; }); } catch (e) {}

  function hud() {
    const t = document.body ? document.body.innerText.replace(/\s+/g, ' ') : '';
    const a = t.match(/Lv\s*(\d+)\s*\|\s*Job Lv\s*(\d+)\s+([\d,]+)\s+([\d,]+)\s*\/\s*([\d,]+)/);
    const b = t.match(/EXP\s*([\d.]+)%\s*[·|]\s*Job\s*([\d.]+)%/);
    const c = t.match(/\d{1,2}:\d{2}\s*[AP]M\s+(.+?)\s+CH\s*\d+/);
    if (!a || !b) return null;
    return { lv: +a[1], job: +a[2], gold: num(a[3]), w: num(a[4]), cap: num(a[5]), exp: +b[1], jexp: +b[2], map: c ? c[1].slice(0, 60) : '?', ch: (t.match(/CH\s*(\d+)/) || [])[1] || '' };
  }
  const blank = () => ({ on: true, start: now(), last: now(), h0: null, cur: null, expGain: 0, jobGain: 0, lvUp: 0, jobUp: 0, maps: {}, loot: {}, kills: {}, mats: {}, lootGold: 0, nKill: 0, nLoot: 0, stopped: null, hist: [] });
  const sendFarm = on => window.postMessage({ __nc_cmd: 'farm', on }, '*');
  const save = (force) => { if (!S) return; if (!force && now() - lastSave < 1500) return; lastSave = now(); try { chrome.storage.local.set({ farm: JSON.stringify(S) }); } catch (e) {} };

  function tick() {
    if (!S || !S.on) return;
    const h = hud(); const t = now(), dt = Math.min(t - S.last, 6000); S.last = t;
    if (!h) { S.err = 'อ่านหน้าเกมไม่เจอ'; save(); return; }
    S.err = '';
    if (!S.h0) { S.h0 = h; S.cur = h; }
    const p = S.cur;
    let d = h.exp - p.exp; if (d < -30) { d += 100; S.lvUp++; } S.expGain += d;
    let j = h.jexp - p.jexp; if (j < -30) { j += 100; S.jobUp++; } S.jobGain += j;
    S.maps[h.map] = (S.maps[h.map] || 0) + dt;
    S.cur = h;
    if (!S.hist.length || t - S.hist[S.hist.length - 1][0] > 60000) { S.hist.push([t, h.gold, +S.expGain.toFixed(3), S.nKill]); if (S.hist.length > 400) S.hist.shift(); }
    save();
  }
  setInterval(tick, 2000);

  window.addEventListener('message', e => {
    const m = e.data;
    if (e.source === window && m && m.__nc && m.t === 'mkt' && S && S.on) { S.mkt = { prices: m.prices, weekly: m.weekly, day: m.day, stack: m.stack }; save(true); return; }
    if (e.source === window && m && m.__nc && m.t === 'state') {
      if (m.cmp) { META.cmp = Object.assign(META.cmp || {}, m.cmp); const ks = Object.keys(META.cmp); if (ks.length > 300) ks.slice(0, ks.length - 300).forEach(k => delete META.cmp[k]); try { chrome.storage.local.set({ meta: META }); } catch (er) {} }
      if (m.det) { META.det = Object.assign(META.det || {}, m.det); const ks = Object.keys(META.det); if (ks.length > 500) ks.slice(0, ks.length - 500).forEach(k => delete META.det[k]); try { chrome.storage.local.set({ meta: META }); } catch (er) {} }
      if (m.mm || m.info || m.rar) { META.mm = Object.assign(META.mm || {}, m.mm || {}); META.info = Object.assign(META.info || {}, m.info || {}); if (m.gu) META.gu = m.gu; if (m.rar) META.rar = m.rar; if (m.gr) META.gr = m.gr; try { chrome.storage.local.set({ meta: META }); } catch (er) {} }
      if (m.wu && S && S.on && JSON.stringify(m.wu) !== JSON.stringify(S.wu)) { S.wu = m.wu; save(true); }
      if (m.bag && S && S.on) {
        S.bagNow = m.bag;
        const sg = m.bag.map(x => x[0]).join(',');
        if (!S.bag0) { if (m.bag.length && sg === S.bsg) { S.bag0 = {}; m.bag.forEach(x => S.bag0[x[0]] = 1); S.gearNew = {}; } S.bsg = sg; }
        else m.bag.forEach(x => { if (!S.bag0[x[0]] && !S.gearNew[x[0]]) S.gearNew[x[0]] = [x[1], x[2], now()]; });
        save(true);
      }
      return;
    }
    if (e.source === window && m && m.__nc && m.t === 'gear' && S && S.on) { S.equip = m.equip; save(true); return; }
    if (e.source !== window || !m || !m.__nc || m.t !== 'ev' || !S || !S.on) return;
    for (const [it, c, g] of m.loot || []) { S.loot[it] = (S.loot[it] || 0) + c; S.lootGold += g; S.nLoot += c; }
    for (const [ty, lv] of m.kills || []) { const k = ty + '|' + lv; S.kills[k] = (S.kills[k] || 0) + 1; S.nKill++; }
    if (m.mats) Object.assign(S.mats, m.mats);
    save();
  });

  function cmd(c) {
    if (!c || !c.a) return;
    if (c.a === 'start') {
      const h = hud();
      S = blank();
      S.base = (document.documentElement.innerHTML.match(/\/game-[\d-]+\//) || [])[0] || '';
      if (h) { S.h0 = h; S.cur = h; } else S.err = 'อ่านหน้าเกมไม่เจอ (ต้องอยู่ในหน้าเกมที่เข้าตัวละครแล้ว)';
      sendFarm(true); save(true);
    } else if (c.a === 'stop' && S) {
      tick(); S.on = false; S.stopped = now(); sendFarm(false); save(true);
    } else if (c.a === 'reset') {
      S = null; sendFarm(false); try { chrome.storage.local.remove('farm'); } catch (e) {}
    }
  }
  chrome.storage.onChanged.addListener(c => { if (c.farmCmd && c.farmCmd.newValue) cmd(c.farmCmd.newValue); });
  // กลับมาทำต่อถ้าเพิ่งรีเฟรชหน้าเกมระหว่างบันทึก
  chrome.storage.local.get('farm', d => {
    try { const f = d.farm && JSON.parse(d.farm); if (f && f.on) { S = f; S.last = now(); if (!S.base) S.base = (document.documentElement.innerHTML.match(/\/game-[\d-]+\//) || [])[0] || ''; setTimeout(() => sendFarm(true), 1500); } } catch (e) {}
  });
})();
