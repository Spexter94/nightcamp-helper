// Night Camp Helper — background (ไม่ติดต่อเซิร์ฟเวอร์เกมใดๆ)
// กดไอคอน = เปิดหน้าต่างแยก (จำตำแหน่ง/ขนาดล่าสุด ถ้าเปิดอยู่แล้วให้ดึงขึ้นมาข้างหน้า)
importScripts('tick_rule.js', 'bosses.js');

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

const ROUND_MS = 30 * 60000; // Used only for spawn statistics.

function setTick(state, key, now, kind) {
  const h = state.h ??= {}, he = state.he ??= {}, hn = state.hn ??= {};
  h[key] = now;
  he[key] = TickRule.newExpiry(now, state.live?.[key]);
  hn[key] = kind;
  const offKey = TickRule.offKey(key);
  const out = { h, he, hn };
  if (state[offKey]) state[offKey] = out[offKey] = 0;
  return out;
}

function recordCooldown(state, out, key, now) {
  const live = state.live[key], markedAt = state.h?.[key];
  if (live.active !== false || !(live.at > markedAt) || TickRule.expiry(state, key) <= now) return;
  const offKey = TickRule.offKey(key), previous = state[offKey];
  const evidence = TickRule.cooldownEvidence(live);
  if (previous?.at > markedAt) {
    if (previous.expectedAt != null || evidence.expectedAt == null) return;
    evidence.at = previous.at;
  }
  state[offKey] = out[offKey] = evidence;
}

const bossBase = name => String(name || '').normalize().split('·')[0]
  .trim().replace(/^(?:(?:บอส|ปีศาจ)\s*)+/, '').replace(/\s+/g, ' ').trim();

function findBoss(liveNames, bossNames, boss) {
  const query = bossBase(boss);
  if (!query) return undefined;
  const liveExact = [...new Set(liveNames.filter(name => bossBase(name) === query))];
  if (liveExact.length) return liveExact.length === 1 ? liveExact[0] : undefined;

  const baseExact = [...new Set(bossNames.filter(name => !name.includes('·') && bossBase(name) === query))];
  if (baseExact.length) return baseExact.length === 1 ? baseExact[0] : undefined;

  const first = query.split(' ')[0];
  if (first.length < 3) return undefined;
  const matches = new Map();
  for (const name of [...liveNames, ...bossNames]) {
    const base = bossBase(name);
    if (base.split(' ')[0] === first && !matches.has(base)) matches.set(base, name);
  }
  // Short form labels must not compete with a full name already present in the table or catalog.
  if (matches.size > 1 && matches.get(first)?.includes('·')) matches.delete(first);
  return matches.size === 1 ? matches.values().next().value : undefined;
}

async function updateTicks(msg, now) {
  const storage = chrome.storage.local;
  if (msg.type === 'resetTicks') {
    const { h = {} } = await storage.get('h');
    const out = { h: {}, he: {}, hn: {} };
    for (const key of Object.keys(h)) out[TickRule.offKey(key)] = 0;
    await storage.set(out);
    return;
  }
  if (msg.type === 'toggleTick') {
    const key = msg.key, offKey = TickRule.offKey(key);
    const state = await storage.get(['h', 'he', 'hn', 'live', 'round', offKey]);
    const live = state.live?.[key];
    if (!TickRule.isDone(state, key, now)) {
      const active = live?.active && (live.sec == null || live.at + live.sec * 1000 > now);
      await storage.set(setTick(state, key, now, !active));
    } else {
      const { h, he = {}, hn = {} } = state;
      delete h[key]; delete he[key]; delete hn[key];
      await storage.set({ h, he, hn, [offKey]: 0 });
    }
    return;
  }
  if (msg.type === 'killed' || msg.type === 'anchor') {
    const { live = {}, bossNames = [] } = await storage.get(['live', 'bossNames']);
    const names = [...new Set([...bossNames, ...BOSSES.map(b => b.n)])];
    const key = findBoss(Object.keys(live), names, msg.boss);
    if (!key) return;
    const state = await storage.get(['h', 'he', 'hn', 'round', TickRule.offKey(key)]);
    state.live = live;
    if (msg.type === 'killed') {
      await storage.set(setTick(state, key, now, 'k'));
    } else {
      const old = live[key];
      const soon = msg.kind === 'soon';
      live[key] = {
        ...old, source: 'chat', at: now, active: !soon,
        sec: soon ? msg.min * 60 : msg.sec ?? null,
        abs: soon ? now + msg.min * 60000 : null,
        st: soon ? 'คูลดาวน์ (ประกาศ)' : 'กำลังเกิด (ประกาศ)'
      };
      const out = { live };
      if (soon) recordCooldown(state, out, key, now);
      await storage.set(out);
    }
    return;
  }

  const rows = msg.rows || [], autoKey = msg.autoTick?.length === 1 ? msg.autoTick[0] : null;
  const keys = ['h', 'he', 'hn', 'live', 'scan', 'hist', 'f', 'round', 'notified', 'notifyOn'];
  for (const r of rows) keys.push(TickRule.offKey(r.n));
  if (autoKey) keys.push(TickRule.offKey(autoKey));
  const state = await storage.get(keys), out = {};
  const live = state.live ??= {}, hist = state.hist || {};
  const autoWasDone = autoKey && TickRule.isDone(state, autoKey, now);
  for (const r of rows) {
    const row = live[r.n] = {
      lv: r.lv, map: r.map, st: r.st, active: r.active, sec: r.sec, abs: r.abs || null, at: now, source: 'table'
    };
    if (row.active === false) recordCooldown(state, out, r.n, now);
    else if (TickRule.expiry(state, r.n) > now &&
        TickRule.hasNewRound(state.h[r.n], state[TickRule.offKey(r.n)], row)) {
      // Keep the old tick expired even after the next cooldown arrives.
      const he = state.he ??= {};
      he[r.n] = now;
      out.he = he;
    }
    // Spawn statistics still estimate start time, independently of tick resets.
    if (r.active && r.sec != null) {
      const start = Math.round((now + r.sec * 1000 - ROUND_MS) / 60000) * 60000;
      const a = hist[r.n] || (hist[r.n] = []), last = a[a.length - 1];
      if (!last || Math.abs(start - last) > 10 * 60000) { a.push(start); if (a.length > 40) a.shift(); out.hist = hist; }
    }
  }
  if (rows.length) out.live = live;
  // A standing ranking must not overwrite a valid tick or revive it in the scan that expires it.
  if (autoKey && !autoWasDone) {
    Object.assign(out, setTick(state, autoKey, now, !live[autoKey]?.active));
  }
  const prev = state.scan || {};
  if (msg.err || msg.textLen >= (prev.textLen || 0) * 0.5 || now - (prev.at || 0) > 6000 || rows.length) {
    const scan = { ...msg, at: now }; delete scan.type; delete scan.rows; out.scan = scan;
  }
  if (Object.keys(out).length) await storage.set(out);
  runCheck(state, now);
}

// Serialize reads and writes for scans, announcements and panel tick controls.
let tickUpdates = Promise.resolve();
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!['killed', 'anchor', 'scan', 'toggleTick', 'resetTicks'].includes(msg?.type)) return;
  const now = Date.now();
  tickUpdates = tickUpdates.then(() => updateTicks(msg, now)).then(
    () => sendResponse({ ok: true }),
    error => {
      console.error('Could not update boss ticks:', error);
      sendResponse({ ok: false });
    }
  );
  return true;
});

// แจ้งเตือน: เฉพาะบอสที่ติดดาว ยังไม่ล่า และ (กำลังเกิด หรือ เหลือ ≤5 นาทีก่อนเกิด)
function runCheck(d, now = Date.now()) {
  if (d.notifyOn === false) return;
  const f = d.f || {}, live = d.live || {}, nt = d.notified || {};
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
const CS_FILES = ['announcements.js', 'content.js', 'probe.js', 'farm.js', 'icons.js'];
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
