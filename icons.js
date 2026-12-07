// เก็บรูปไอคอนที่เกมวาดบนจออยู่แล้ว (canvas[data-icon]) แยกตามรหัสแบบ ไว้ใช้ในรายงาน (อ่านอย่างเดียว ไม่ส่งคำขอ)
(() => {
  if (window.top !== window || window.__ncIco) return; window.__ncIco = 1;
  const MAX = 800; let cache = null, pend = {}, dirty = false;
  chrome.storage.local.get('ico', d => { cache = d.ico || {}; });
  function scan() {
    if (!cache) return;
    document.querySelectorAll('canvas[data-icon]').forEach(c => {
      const id = c.dataset.icon;
      if (!id || cache[id] || pend[id] || !c.offsetParent || !c.width) return;
      try {
        const t = document.createElement('canvas'); t.width = t.height = 56;
        t.getContext('2d').drawImage(c, 0, 0, 56, 56);
        const u = t.toDataURL('image/webp', 0.85);
        if (u.length > 200 && Object.keys(cache).length + Object.keys(pend).length < MAX) { pend[id] = u; dirty = true; }
      } catch (e) {}
    });
  }
  function flush() {
    if (!dirty || !cache) return; dirty = false;
    Object.assign(cache, pend); pend = {};
    try { chrome.storage.local.set({ ico: cache }); } catch (e) {}
  }
  // อุปกรณ์ในกระเป๋า (อ่านจากช่องที่เกมแสดงบนจอตอนเปิดกระเป๋า): รหัสชิ้น → ไอคอน ชื่อ เกรด
  let G = null, gdirty = false;
  chrome.storage.local.get('gearBag', d => { G = d.gearBag || {}; });
  function scanGear() {
    if (!G) return;
    document.querySelectorAll('button.sl[data-k^="c:"]').forEach(e => {
      const k = e.dataset.k; if (!e.offsetParent) return;
      const cv = e.querySelector('canvas'), ic = cv && cv.dataset.icon; if (!ic) return;
      const lab = e.getAttribute('aria-label') || '', gd = e.querySelector('.g');
      const n = lab.split(' · ')[0].replace(/\s+(สวมอยู่|ล็อกไว้.*)$/, '').slice(0, 40);
      const cur = G[k];
      if (!cur) { if (Object.keys(G).length < 1500) { G[k] = { i: ic, n, g: gd ? gd.style.background : '', t: Date.now() }; gdirty = true; } }
    });
  }
  function flushG() { if (gdirty && G) { gdirty = false; try { chrome.storage.local.set({ gearBag: G }); } catch (e) {} } }
  setInterval(scanGear, 2500); setInterval(flushG, 6000);
  setInterval(scan, 2500); setInterval(flush, 6000);
})();
