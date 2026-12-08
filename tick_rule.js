const TickRule = (() => {
  const MINUTE_MS = 60000;
  const FALLBACK_MS = 130 * MINUTE_MS;

  const offKey = key => 'tickOff:' + key;

  function expiry(state, key) {
    const markedAt = state.h?.[key];
    if (!markedAt) return 0;
    // Older ticks without a stored expiry used the panel's round setting.
    return state.he?.[key] ?? markedAt + (state.round || 30) * MINUTE_MS;
  }

  function newExpiry(now, live) {
    return live?.active === false && Number.isFinite(live.abs) && live.abs > now
      ? live.abs
      : now + FALLBACK_MS;
  }

  function cooldownEvidence(live) {
    let expectedAt = null;
    if (Number.isFinite(live.abs) && live.abs >= live.at) expectedAt = live.abs;
    else if (Number.isFinite(live.sec) && live.sec >= 0) expectedAt = live.at + live.sec * 1000;
    return { at: live.at, expectedAt };
  }

  function hasNewRound(markedAt, off, live) {
    // Older versions stored only an observation time; wait for fresh cooldown evidence.
    if (!markedAt || !(off?.at > markedAt) || live?.source !== 'table' ||
        live.active !== true || !(live.at > off.at)) return false;
    const earliest = Number.isFinite(off.expectedAt)
      ? off.expectedAt - 3 * MINUTE_MS
      : off.at + 10 * MINUTE_MS;
    return live.at >= earliest;
  }

  function isDone(state, key, now) {
    return expiry(state, key) > now &&
      !hasNewRound(state.h[key], state[offKey(key)], state.live?.[key]);
  }

  return { expiry, newExpiry, offKey, cooldownEvidence, hasNewRound, isDone };
})();
