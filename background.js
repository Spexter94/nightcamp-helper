// Night Camp Helper — background (ไม่ติดต่อเซิร์ฟเวอร์เกมใดๆ)
// กดไอคอน = เปิดหน้าต่างแยก (จำตำแหน่ง/ขนาดล่าสุด ถ้าเปิดอยู่แล้วให้ดึงขึ้นมาข้างหน้า)
importScripts('tick_rule.js');

try { chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {}); } catch (e) {}
function openWin() {
  chrome.storage.local.get(['winId', 'winB'], (d) => {
    const open = () => {
      const b = d.winB || {};
      chrome.windows.create({
        url: chrome.runtime.getURL('panel.html'), type: 'popup',
        width: b.width || 440, height: b.height || 780,
        ...(b.left != null && b.top != null ? { left: b.left, top: b.top } : {})
      }, (w) => { if (w) chrome.storage.local.set({ winId: w.id }); });
    };
    if (!d.winId) return open();
    chrome.windows.get(d.winId, (w) => {
      if (chrome.runtime.lastError || !w) return open();
      chrome.windows.update(d.winId, { focused: true, drawAttention: true });
    });
  });
}
// โหมดแสดงผล: 'window' = หน้าต่างแยก (ค่าเริ่มต้น) | 'side' = แถบด้านขวาของเบราว์เซอร์ — สลับได้จากปุ่มบนหัวแท็บของหน้ารายงาน
chrome.action.onClicked.addListener((tab) => {
  chrome.storage.local.get('mode', (d) => {
    if (d.mode === 'side' && tab && tab.windowId != null) { try { chrome.sidePanel.open({ windowId: tab.windowId }).catch(openWin); } catch (e) { openWin(); } }
    else openWin();
  });
});
chrome.runtime.onMessage.addListener((msg) => { if (msg && msg.type === 'openWin') openWin(); });
chrome.windows.onBoundsChanged.addListener((w) => {
  chrome.storage.local.get('winId', (d) => {
    if (d.winId === w.id && w.state === 'normal') chrome.storage.local.set({ winB: { left: w.left, top: w.top, width: w.width, height: w.height } });
  });
});
chrome.windows.onRemoved.addListener((id) => {
  chrome.storage.local.get('winId', (d) => { if (d.winId === id) chrome.storage.local.remove('winId'); });
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === 'killed') {  // ประกาศ "แชนแนลนี้ล้ม X แล้ว" = บอสตายในแชนแนลนี้ → ติ๊กล่าแล้วจนกว่าจะเกิดใหม่
    chrome.storage.local.get(['live', 'h', 'he', 'hn', 'bossNames'], (d) => {
      const names = new Set([...Object.keys(d.live || {}), ...(d.bossNames || [])]), first = String(msg.boss || '').split(' ')[0];
      const key = [...names].find(k => k === msg.boss) || [...names].find(k => first.length >= 3 && k.split(/[\s·]/)[0] === first);
      if (!key) return;
      const now = Date.now(), h = d.h || {}, he = d.he || {}, hn = d.hn || {};
      h[key] = now; he[key] = TickRule.newExpiry(now, d.live?.[key]); hn[key] = 'k';
      chrome.storage.local.set({ h, he, hn });
    });
    return;
  }
  if (msg && msg.type === 'anchor') {  // เวลาจากประกาศในแชท (ข้อความใหม่เท่านั้น)
    chrome.storage.local.get(['live'], (d) => {
      const live = d.live || {}, first = String(msg.boss || '').split(' ')[0];
      const key = Object.keys(live).find(k => k === msg.boss) || Object.keys(live).find(k => first.length >= 3 && k.split(/[\s·]/)[0] === first);
      if (!key) return;
      const old = live[key], now = Date.now();
      live[key] = msg.kind === 'soon'
        ? { ...old, active: false, sec: msg.min * 60, abs: now + msg.min * 60000, at: now, st: 'คูลดาวน์ (ประกาศ)' }
        : { ...old, active: true, sec: msg.sec == null ? null : msg.sec, abs: null, at: now, st: 'กำลังเกิด (ประกาศ)' };
      chrome.storage.local.set({ live });
    });
    return;
  }
  if (!msg || msg.type !== 'scan') return;
  chrome.storage.local.get(['h', 'he', 'hn', 'live', 'scan', 'hist', 'f', 'round', 'notified', 'notifyOn'], (d) => {
    const h = d.h || {}, he = d.he || {}, live = d.live || {}, hist = d.hist || {}, now = Date.now();
    const state = { ...d, h, he, live }, out = {};
    if (msg.rows && msg.rows.length) {
      for (const r of msg.rows) {
        const l = live[r.n] = { lv: r.lv, map: r.map, st: r.st, active: r.active, sec: r.sec, abs: r.abs || null, at: now };
        // Persist expiry so a later cooldown row cannot revive this tick.
        if (TickRule.expiry(state, r.n) > now && TickRule.hasNewRound(h[r.n], l, now)) {
          he[r.n] = now;
          out.he = he;
        }
        // สถิติ: ประมาณเวลาที่บอสเริ่มเกิด จากเวลาที่เหลือของรอบ
        if (r.active && r.sec != null) {
          const start = Math.round(TickRule.roundStart(now, r.sec) / 60000) * 60000;
          const a = hist[r.n] || (hist[r.n] = []), last = a[a.length - 1];
          if (!last || Math.abs(start - last) > 10 * 60000) { a.push(start); if (a.length > 40) a.shift(); out.hist = hist; }
        }
      }
      out.live = live;
    }
    if (msg.autoTick && msg.autoTick.length === 1) {
      const nm = msg.autoTick[0], l = live[nm], hn = d.hn || {};
      h[nm] = now; he[nm] = TickRule.newExpiry(now, l); hn[nm] = !l?.active;
      out.h = h; out.he = he; out.hn = hn;
    }
    const prev = d.scan || {};
    if (msg.err || msg.textLen >= (prev.textLen || 0) * 0.5 || now - (prev.at || 0) > 6000 || (msg.rows && msg.rows.length)) {
      const scan = { ...msg, at: now }; delete scan.type; delete scan.rows; out.scan = scan;
    }
    if (Object.keys(out).length) chrome.storage.local.set(out);
    runCheck(state);
  });
});

// แจ้งเตือน: เฉพาะบอสที่ติดดาว ยังไม่ล่า และ (กำลังเกิด หรือ เหลือ ≤5 นาทีก่อนเกิด)
function runCheck(d) {
  if (d.notifyOn === false) return;
  const now = Date.now(), f = d.f || {}, live = d.live || {}, nt = d.notified || {};
  let ch = false;
  for (const n in f) {
    if (!f[n]) continue;
    const l = live[n];
    if (TickRule.isDone(d, n, now)) continue;
    if (!l || now - l.at > 10 * 60000) continue;
    const est = l.sec == null ? null : l.sec - (now - l.at) / 1000;
    let kind = null;
    if (l.active && (est == null || est > 0)) kind = 'on';
    else if (!l.active && est != null && est > 0 && est <= 300) kind = 'soon';
    if (!kind) continue;
    const p = nt[n]; if (p && p.kind === kind && now - p.t < 25 * 60000) continue;
    nt[n] = { kind, t: now }; ch = true;
    const m = est == null ? '' : ' · ' + Math.max(1, Math.ceil(est / 60)) + ' น.';
    chrome.notifications.create('nc-' + n + '-' + now, {
      type: 'basic', iconUrl: 'icon.png', priority: 2,
      title: kind === 'on' ? '🔥 บอสเกิดแล้ว: ' + n : '⏰ ใกล้เกิด: ' + n,
      message: (l.map || '') + m
    });
  }
  if (ch) chrome.storage.local.set({ notified: nt });
}
function ensureAlarm() { chrome.alarms.get('chk', a => { if (!a) chrome.alarms.create('chk', { periodInMinutes: 1 }); }); }
ensureAlarm(); chrome.runtime.onInstalled.addListener(ensureAlarm); chrome.runtime.onStartup.addListener(ensureAlarm);
// ใส่สคริปต์อ่านหน้าจอกลับเข้าแท็บเกมที่เปิดค้างไว้ (หลังรีโหลด/อัปเดตส่วนขยาย สคริปต์เก่าในแท็บจะหยุดเอง ทำให้เวลาบอสค้าง)
// แต่ละไฟล์มีตัวกันรันซ้ำอยู่แล้ว จึงใส่ซ้ำได้อย่างปลอดภัย (อ่านอย่างเดียวเหมือนเดิม ไม่ส่งคำขอถึงเซิร์ฟเวอร์เกม)
const CS_FILES = ['content.js', 'probe.js', 'farm.js', 'icons.js'];
function reinject() {
  if (!chrome.scripting) return;
  chrome.tabs.query({ url: 'https://play.nightcamp.app/*' }, (tabs) => {
    for (const t of tabs || []) chrome.scripting.executeScript({ target: { tabId: t.id, allFrames: true }, files: CS_FILES }).catch(() => {});
  });
}
chrome.runtime.onInstalled.addListener(reinject); chrome.runtime.onStartup.addListener(reinject);
chrome.alarms.onAlarm.addListener(a => {
  if (a.name !== 'chk') return;
  chrome.storage.local.get(null, (d) => {
    runCheck(d);
    if (!d.scan || Date.now() - (d.scan.at || 0) > 90000) reinject();  // ไม่มีผลสแกนเกิน 1.5 นาที = สคริปต์ในแท็บเกมหลุด → ใส่ใหม่
  });
});
