const TickRule = (() => {
  const MINUTE_MS = 60000;
  const ROUND_MS = 30 * MINUTE_MS;
  const FALLBACK_MS = 130 * MINUTE_MS;

  const roundStart = (at, sec) => at + sec * 1000 - ROUND_MS;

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

  function hasNewRound(markedAt, live, now) {
    if (!markedAt || !live?.active || live.at <= markedAt || !Number.isFinite(live.sec)) return false;
    // Chat countdowns can provide an expiry, but only the boss table can confirm a new round.
    if (live.st === 'กำลังเกิด (ประกาศ)') return false;
    return live.at + live.sec * 1000 > now && roundStart(live.at, live.sec) > markedAt;
  }

  function isDone(state, key, now) {
    return expiry(state, key) > now && !hasNewRound(state.h[key], state.live?.[key], now);
  }

  return { expiry, newExpiry, roundStart, hasNewRound, isDone };
})();
