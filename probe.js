// ตัวสำรวจหน้าเกม (อ่านอย่างเดียว): ทำงานเมื่อกดปุ่ม "สแกนหน้าเกม" ในแผงข้าง ไม่แก้ DOM ไม่ส่งคำขอ
(() => {
  if (window.__ncProbe) return; window.__ncProbe = 1;
  const CAP = 70;
  const tag = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/).slice(0, 3).join('.') : '');
  const path = e => { const a = []; for (let n = e, i = 0; n && n.nodeType === 1 && i < 4; n = n.parentElement, i++) a.push(tag(n)); return a.join(' < '); };
  const PAT = [
    ['num', /^\d{1,3}(,\d{3})+$|^\d{4,}$/],
    ['frac', /^[\d,]+\s*\/\s*[\d,]+$/],
    ['lv', /^(Lv|LV)\s*\d+|Job\s*Lv|^Lv \d+/],
    ['exp', /EXP|Job\s*\d|\d+(\.\d+)?\s*%/],
    ['plus', /\+\s*\d+\s*$/],
    ['map', /ชั้น|พื้นแก้ว|·/],
    ['auto', /AUTO/],
    ['kill', /ปราบ|ล้ม|ได้รับ|เก็บ|ดรอป|ได้\s*\d/]
  ];
  function run() {
    const out = [], seen = new Set();
    for (const e of document.querySelectorAll('body *')) {
      if (out.length >= CAP) break;
      if (e.closest('#nch-label,[data-nch]')) continue;
      const own = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
      const txt = (e.children.length === 0 ? e.textContent : own).trim().replace(/\s+/g, ' ');
      if (!txt || txt.length > 70) continue;
      const hit = PAT.find(p => p[1].test(txt));
      if (!hit) continue;
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const key = hit[0] + '|' + txt + '|' + path(e);
      if (seen.has(key)) continue; seen.add(key);
      out.push({ k: hit[0], t: txt, p: path(e), x: Math.round(r.left), y: Math.round(r.top), h: (e.parentElement ? e.parentElement.outerHTML : '').slice(0, 220) });
    }
    return out;
  }
  function go() {
    const items = run();
    if (!items.some(i => i.k === 'num' || i.k === 'plus')) return;
    const text = JSON.stringify({ at: new Date().toISOString(), url: location.pathname, top: window === window.top, n: items.length, items }, null, 0);
    chrome.storage.local.set({ probe: text.slice(0, 14000) });
  }
  chrome.storage.onChanged.addListener(c => {
    if (c.probeReq) go();
    if (c.wsReq) window.postMessage({ __nc_cmd: 'rec', ms: 20000 }, '*');
  });
  window.addEventListener('message', e => {
    const m = e.data;
    if (e.source !== window || !m || !m.__nc) return;
    if (m.t === 'wsdump') chrome.storage.local.set({ wsDump: JSON.stringify(m.data).slice(0, 15000) });
  });
})();
