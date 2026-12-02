// UI wiring for the cap table model.
import { $, money, num, pct, kpis, table, rowEditor, readForm, writeForm, onInput, store, ready } from './ui.js';
import { barChart } from './chart.js';
import { runCapTable, POOL } from './calc.js';

const saved = store('cap-table-dilution');
const DEFAULTS = {
  form: { poolPct: 10 },
  founders: [
    { name: 'Priya Raman', shares: 4000000 },
    { name: 'Daniel Okafor', shares: 3500000 },
  ],
  events: [
    { type: 'safe', name: 'Pre-seed SAFE', amount: 750000, valuation: 9000000, pool: 0 },
    { type: 'priced', name: 'Series A', amount: 6000000, valuation: 24000000, pool: 12 },
  ],
};

const founderEd = rowEditor($('#founders'), {
  columns: [
    { key: 'name', label: 'Founder', type: 'text', placeholder: 'Name' },
    { key: 'shares', label: 'Shares', type: 'number', min: 0 },
  ],
  rows: saved.get(DEFAULTS).founders,
  blank: { name: '', shares: 0 },
  addLabel: '+ Add founder',
  onChange: () => render(),
});

const eventEd = rowEditor($('#events'), {
  columns: [
    { key: 'type', label: 'Event', type: 'select', options: [['safe', 'Post-money SAFE'], ['priced', 'Priced round']] },
    { key: 'name', label: 'Name', type: 'text', placeholder: 'e.g. Series A' },
    { key: 'amount', label: 'Money in ($)', type: 'number', min: 0 },
    { key: 'valuation', label: 'Cap or pre-money ($)', type: 'number', min: 0 },
    { key: 'pool', label: 'Pool after round (%)', type: 'number', min: 0 },
  ],
  rows: saved.get(DEFAULTS).events,
  blank: { type: 'priced', name: '', amount: 0, valuation: 0, pool: 0 },
  addLabel: '+ Add event',
  onChange: () => render(),
});

writeForm($('#inputs'), saved.get(DEFAULTS).form);
onInput($('#inputs'), render);

function render() {
  const form = readForm($('#inputs'));
  const founders = founderEd.get();
  const events = eventEd.get();
  saved.set({ form, founders, events });
  const r = runCapTable({ founders, poolPct: form.poolPct, events });
  const stages = r.stages;
  const end = stages[stages.length - 1];

  kpis($('#kpis'), [
    { label: 'Price per share, last round', value: r.price == null ? 'n/a' : money(r.price, 4), tone: 'main' },
    { label: 'Post-money valuation', value: r.postMoney == null ? 'n/a' : money(r.postMoney, 0) },
    { label: 'Founders combined, now', value: pct(r.founderEnd, 1), tone: r.founderEnd < r.founderStart ? 'warn' : '' },
    { label: 'Option pool, now', value: pct(end.pct[POOL] || 0, 1) },
    { label: 'Shares outstanding', value: num(end.total) },
  ]);

  $('#verdict').textContent = `After ${end.label}, the founders hold ${pct(r.founderEnd, 1)} between them, down from ${pct(r.founderStart, 1)} at the start.`;

  table($('#table'), ['Holder', ...stages.map((s) => s.label)],
    [
      ...r.names.map((name) => [name, ...stages.map((s) => pct(s.pct[name] || 0, 2))]),
      ['Shares outstanding', ...stages.map((s) => num(s.total))],
      ['Price per share', ...stages.map((s) => (s.price == null ? 'n/a' : money(s.price, 4)))],
    ],
    { num: stages.map((_, i) => i + 1) });

  table($('#dilution'), ['Founder', 'At start', 'After last event', 'Ownership lost'],
    r.dilution.map((d) => [d.name, pct(d.start, 2), pct(d.end, 2), pct(d.lost, 2)]),
    { num: [1, 2, 3] });

  barChart($('#chart'), {
    labels: stages.map((s) => s.label),
    series: r.names.map((name) => ({ name, data: stages.map((s) => s.pct[name] || 0) })),
    stacked: true,
    y: (v) => pct(v, 0),
  });
}

render();
ready();
