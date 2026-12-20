// Rank hosts by weighted score. Pure: never mutates inputs.
// score = ram*(headroom-need)/1024 + slots*slots + cpu*(1-cpu/100)
// headroom and need are MiB; /1024 converts to GiB.

const WEIGHT_KEYS = ['ram', 'slots', 'cpu'];

function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

export function rank(hosts, need, weights) {
  if (!Array.isArray(hosts)) throw new TypeError('hosts must be an array');
  if (!isFiniteNumber(need)) throw new TypeError('need must be a finite number');
  if (weights === null || typeof weights !== 'object') {
    throw new TypeError('weights must be an object');
  }

  let anyPositive = false;
  for (const key of WEIGHT_KEYS) {
    const w = weights[key];
    if (!isFiniteNumber(w) || w < 0) {
      throw new RangeError(`weights.${key} must be a nonnegative finite number`);
    }
    if (w > 0) anyPositive = true;
  }
  if (!anyPositive) throw new RangeError('at least one weight must be positive');

  const seen = new Set();
  const scored = hosts.map((h, i) => {
    if (h === null || typeof h !== 'object') {
      throw new TypeError(`hosts[${i}] must be an object`);
    }
    const { id, headroom, slots, cpu } = h;
    if (typeof id !== 'string' || id.length === 0) {
      throw new TypeError(`hosts[${i}].id must be a non-empty string`);
    }
    if (seen.has(id)) throw new RangeError(`duplicate host id: ${id}`);
    seen.add(id);
    if (!isFiniteNumber(headroom)) throw new TypeError(`hosts[${i}].headroom must be a finite number`);
    if (!isFiniteNumber(slots) || slots < 0) {
      throw new RangeError(`hosts[${i}].slots must be a nonnegative finite number`);
    }
    if (!isFiniteNumber(cpu)) throw new TypeError(`hosts[${i}].cpu must be a finite number`);

    const score =
      (weights.ram * (headroom - need)) / 1024 +
      weights.slots * slots +
      weights.cpu * (1 - cpu / 100);
    if (!Number.isFinite(score)) throw new RangeError(`hosts[${i}] score is not finite`);
    return { id, score };
  });

  return scored.sort((a, b) => {
    if (a.score !== b.score) return b.score - a.score;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}
