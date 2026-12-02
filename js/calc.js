// Pure math for a cap table: founders, an option pool, post-money SAFEs and priced rounds.
// No DOM access: unit-tested in Node.
import { clamp } from './fin.js';

export const POOL = 'Option pool';
export const SAFE = 'SAFE investors';

const n = (x) => Number(x) || 0;
const whole = (x) => Math.max(0, Math.round(x));
const cap95 = (x) => clamp(x, 0, 0.95);
const total = (m) => [...m.values()].reduce((s, x) => s + x, 0);

// Post-money SAFE: holds R = sum of amount / cap over the SAFEs waiting to convert.
// Those shares are R of the capitalization that includes them, so E (existing shares) = T x (1 - R).
const safeShares = (existing, R) => whole((existing * R) / (1 - R));

/** Copy of the map with the waiting SAFEs converted at the cap, as they would be just before the round. */
function withSafe(map, R) {
  const m = new Map(map);
  if (R > 0) m.set(SAFE, (m.get(SAFE) || 0) + safeShares(total(map), R));
  return m;
}

function snapshot(label, map, price) {
  const tot = total(map);
  return {
    label,
    shares: Object.fromEntries(map),
    total: tot,
    pct: Object.fromEntries([...map].map(([k, v]) => [k, tot > 0 ? v / tot : 0])),
    price,
  };
}

/**
 * Walk the events in order and return one stage per event (plus the starting cap table).
 * founders: [{name, shares}]. poolPct: option pool at the start, % of fully diluted shares.
 * events: {type:'safe', name, amount, valuation}  (valuation = post-money cap)
 *         {type:'priced', name, amount, valuation (pre-money), pool (% of post-money after the round)}
 * A SAFE converts at the next priced round. Its pre-round ownership is amount / cap.
 * Pool top-ups are part of the pre-money, so the new investors are not diluted by them.
 */
export function runCapTable({ founders = [], poolPct = 0, events = [] } = {}) {
  const fNames = founders.map((f) => String(f.name || '').trim() || 'Unnamed founder');
  let out = new Map();
  founders.forEach((f, i) => out.set(fNames[i], (out.get(fNames[i]) || 0) + whole(n(f.shares))));
  const p0 = cap95(n(poolPct) / 100);
  out.set(POOL, whole((total(out) * p0) / (1 - p0)));

  const stages = [snapshot('Start', out, null)];
  let waiting = 0; // sum of amount / cap for SAFEs not yet converted
  for (const ev of events) {
    const label = String(ev.name || '').trim();
    const I = Math.max(0, n(ev.amount));
    if (ev.type === 'safe') {
      const cap = n(ev.valuation);
      if (cap > 0) waiting = cap95(waiting + I / cap);
      stages.push(snapshot(label || 'SAFE', withSafe(out, waiting), null));
      continue;
    }
    // Priced round: convert waiting SAFEs, top up the pool, then price the new money.
    out = withSafe(out, waiting);
    waiting = 0;
    const V = Math.max(0, n(ev.valuation));
    const k = V > 0 ? (V + I) / V : 1; // post-money / pre-money
    const pt = cap95(n(ev.pool) / 100) * k;
    const T0 = total(out);
    const pool = out.get(POOL) || 0;
    // Solve pool + U = pt x (T0 + U) for the top-up U, which keeps the pool at the target after the round.
    const top = pt > 0 && pt < 1 ? Math.max(0, (pt * T0 - pool) / (1 - pt)) : 0;
    out.set(POOL, pool + whole(top));
    const preShares = T0 + whole(top);
    const price = V > 0 && preShares > 0 ? V / preShares : null;
    out.set(`${label || 'Priced round'} investors`, whole(price ? I / price : 0));
    stages.push(snapshot(label || 'Priced round', out, price));
  }

  const first = stages[0], last = stages[stages.length - 1];
  const priced = stages.filter((s) => s.price !== null);
  const lastPriced = priced[priced.length - 1] || null;
  const dilution = [...new Set(fNames)].map((name) => ({
    name,
    start: first.pct[name] || 0,
    end: last.pct[name] || 0,
    lost: (first.pct[name] || 0) - (last.pct[name] || 0),
  }));
  return {
    stages,
    names: [...new Set(stages.flatMap((s) => Object.keys(s.shares)))],
    dilution,
    founderStart: dilution.reduce((s, d) => s + d.start, 0),
    founderEnd: dilution.reduce((s, d) => s + d.end, 0),
    price: lastPriced ? lastPriced.price : null,
    postMoney: lastPriced ? lastPriced.price * lastPriced.total : null,
  };
}
