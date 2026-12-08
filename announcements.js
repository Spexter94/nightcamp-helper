globalThis.Announcements ??= (() => {
  const MAX_AGE_MS = 30 * 60 * 1000;
  const norm = text => text.replace(/\s+/g, ' ').trim();
  const bossName = name => norm(name.split(/[·›]/)[0]).replace(/^(ปีศาจ|บอส)\s*/, '');

  function latest(ann, name, now = Date.now()) {
    const base = bossName(name || '');
    if (!base) return null;

    const first = base.split(' ')[0];
    const numbers = base.match(/\p{Decimal_Number}+/gu)?.join(' ');
    let exact = null;
    const fallbacks = new Map();
    for (const [name, entry] of Object.entries(ann || {})) {
      if (!entry?.map || !Number.isFinite(entry.t) || entry.t > now || now - entry.t > MAX_AGE_MS) continue;
      const candidate = bossName(name);
      if (!candidate) continue;
      if (candidate === base) {
        if (!exact || entry.t > exact.t) exact = entry;
        continue;
      }

      if (candidate.split(' ')[0] !== first) continue;
      const candidateNumbers = candidate.match(/\p{Decimal_Number}+/gu)?.join(' ');
      if (numbers && candidateNumbers && numbers !== candidateNumbers) continue;

      const previous = fallbacks.get(candidate);
      if (!previous || entry.t > previous.t) fallbacks.set(candidate, entry);
    }
    return exact || (fallbacks.size === 1 ? fallbacks.values().next().value : null);
  }

  function parentMap(entry) {
    if (!entry.full || entry.full === entry.map) return '';
    return entry.full.split('·').slice(0, -1).map(norm).filter(Boolean).join(' · ');
  }

  function matchesMap(entry, title) {
    const map = norm(entry.map), pin = norm(title);
    if (pin === map || (entry.full && pin === norm(entry.full))) return true;
    const parts = pin.split(/[·›]/).map(norm);
    if (parts.length < 2 || parts.pop() !== map) return false;
    const parent = parentMap(entry);
    return !parent || parts.join(' · ') === parent;
  }

  return { latest, parentMap, matchesMap };
})();
