import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError, edit, put, step, useGet, useRows, useRowsSoon, type Rec } from '@buildsphere/data';
import {
  Actions,
  Btn,
  Chip,
  Columns,
  day,
  daysBetween,
  Dialog,
  Figs,
  Files,
  Head,
  inDays,
  inr,
  Input,
  KV,
  longDay,
  Pane,
  screenPath,
  Seg,
  short,
  sum,
  Table,
  toast,
  TODAY,
} from '@buildsphere/ui';

export function Dashboard() {
  const t = useRows('tenants'),
    p = useRows('platformPlans'),
    tk = useRows('tickets').filter((x) => !['Closed', 'Done'].includes(x.status)),
    v = useRows('verifications', { status: 'Waiting' }),
    d = useRows('disputes', { status: 'Escalated' });
  const paying = sum(p, 'companies'),
    rev = p.reduce((n, x) => n + x.monthly * x.companies, 0),
    trial = t.filter((x) => x.status === 'Trial'),
    failed = t.filter((x) => x.status === 'Payment failed'),
    full = t.filter((x) => x.storage > 90);
  const paid = useRows('planInvoices', { status: 'Paid' });
  const now = new Date();
  const months = Array.from({ length: 6 }, (_, i) =>
    new Date(now.getFullYear(), now.getMonth() - 5 + i, 1).toLocaleDateString('en-CA').slice(0, 7),
  );
  const todo: [string, string, string][] = [
    [`${v.length} ${v.length === 1 ? 'supplier waits' : 'suppliers wait'} for verification`, 'Marketplace', 'A18'],
    [
      `${failed.length} subscription ${failed.length === 1 ? 'payment' : 'payments'} failed`,
      failed.map((x) => x.name).join(', ') || 'None',
      'A11',
    ],
    [`${d.length} marketplace disputes are escalated`, 'Decide or ask for more details', 'A21'],
    [
      `${full.length} ${full.length === 1 ? 'company is' : 'companies are'} over 90% of storage`,
      full.map((x) => x.name).join(', ') || 'None',
      'A15',
    ],
  ];
  return (
    <>
      <Head title="Platform overview" sub={longDay()} />
      <Figs
        items={[
          ['Paying companies', paying],
          ['On trial', trial.length],
          ['Monthly revenue', short(rev), 'At list price, before discounts'],
          ['Open support tickets', tk.length],
        ]}
      />
      <div className="split">
        <div className="col wide">
          <Pane title="Paid by companies each month">
            <Columns
              unit="₹ lakh"
              labels={months.map((x) => new Date(x + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'short' }))}
              series={[
                {
                  name: 'Received',
                  color: '#0E5A47',
                  values: months.map(
                    (x) =>
                      sum(
                        paid.filter((y) => y.date.startsWith(x)),
                        'amount',
                      ) / 1e5,
                  ),
                },
              ]}
            />
          </Pane>
          <Pane flush title="Trials ending soon">
            <Table
              head={['Company', 'Ends', '>Projects', '>Users', '']}
              rows={trial.map((x) => [
                <Link className="link" to={screenPath('A05', x._id)}>
                  {x.name}
                </Link>,
                `${day(x.renews)}, ${daysBetween(TODAY, x.renews)} days`,
                x.projects,
                x.users,
                <Btn
                  onClick={async () => {
                    await edit('tenants', x._id, { renews: inDays(14, x.renews) }, x.version);
                    toast(`Trial extended for ${x.name}`);
                  }}
                >
                  Extend by 14 days
                </Btn>,
              ])}
            />
          </Pane>
        </div>
        <Pane title="Needs action">
          {todo.map(([a, b, c]) => (
            <div key={a} style={{ padding: '10px 0', borderBottom: '1px solid #dfe5e3' }}>
              <Link className="link" to={screenPath(c)}>
                {a}
              </Link>
              <div className="small muted">{b}</div>
            </div>
          ))}
        </Pane>
      </div>
    </>
  );
}
export function Plans() {
  const p = useRows('platformPlans');
  return (
    <>
      <Head title="Subscription plans" sub="Example prices and limits. Pricing is still an open decision.">
        <Link className="btn" to={screenPath('A09')}>
          Modules in each plan
        </Link>
        <Link className="btn primary" to={screenPath('A08')}>
          Create plan
        </Link>
      </Head>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))' }}>
        {p.map((x) => (
          <Pane key={x._id} title={x.name} actions={<Chip>{x.status}</Chip>}>
            <p style={{ fontSize: 27, fontWeight: 680 }}>
              {inr(x.monthly)} <span className="small muted">a month</span>
            </p>
            <KV
              items={[
                ['Yearly', inr(x.yearly)],
                ['Users', x.users],
                ['Projects', x.projects],
                ['Storage', `${x.storage} GB`],
                ['Support', x.support],
                ['Companies', x.companies],
              ]}
            />
            <div className="row" style={{ marginTop: 14 }}>
              <Actions e="platformPlans" r={x} small />
            </div>
          </Pane>
        ))}
      </div>
    </>
  );
}
/** The modules the server checks on every request. */
const mods: [string, string][] = [
  ['projects', 'Projects, tasks, daily reports and documents'],
  ['workforce', 'Attendance and workforce'],
  ['inventory', 'Inventory'],
  ['procurement', 'Procurement and marketplace'],
  ['contractors', 'Contractors and work orders'],
  ['raBills', 'RA bills and measurements'],
  ['budget', 'BOQ and budget'],
  ['accounting', 'Full accounting'],
  ['equipment', 'Equipment'],
  ['quality', 'Quality and safety'],
  ['ai', 'AI monitoring'],
];
const words: [string, string][] = [
  ['', 'Not included'],
  ['addon', 'Paid add-on'],
  ['included', 'Included'],
];
type Access = Record<string, string>;
function PlanColumn({ p, draft, onChange }: { p: Rec; draft?: Access; onChange: (next: Access) => void }) {
  const { data, error } = useGet<{ data: { module: string; access: string }[] }>(`/platform/plans/${p._id}/modules`);
  if (!data) return <p className="pad muted">{error ?? 'Loading'}</p>;
  const saved = Object.fromEntries(data.data.map((x) => [x.module, x.access]));
  const cur = draft ?? saved;
  return (
    <Pane title={p.name}>
      <div className="col" style={{ gap: 10 }}>
        {mods.map(([m, l]) => (
          <label key={m} className="field">
            <span>{l}</span>
            <select
              className="input"
              style={{ color: cur[m] === 'included' ? 'var(--net)' : undefined }}
              value={cur[m] ?? ''}
              onChange={(e) => onChange({ ...cur, [m]: e.target.value })}
            >
              {words.map(([k, w]) => (
                <option key={k} value={k}>
                  {w}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
    </Pane>
  );
}
export function Entitlements() {
  const plans = useRows('platformPlans');
  const [draft, set] = useState<Record<string, Access>>({});
  const n = Object.keys(draft).length;
  return (
    <>
      <Head
        title="What each plan includes"
        sub="The server checks these on every request. A change applies at once to every company on the plan."
      >
        {n > 0 && <Chip tone="y">{`${n} ${n === 1 ? 'plan' : 'plans'} changed`}</Chip>}
        <Btn disabled={!n} onClick={() => set({})}>
          Undo
        </Btn>
        <Btn
          kind="primary"
          disabled={!n}
          onClick={async () => {
            for (const [id, m] of Object.entries(draft))
              await api('PUT', `/platform/plans/${id}/modules`, {
                modules: Object.fromEntries(Object.entries(m).filter(([, x]) => x)),
              });
            set({});
            toast('Plans published');
          }}
        >
          Publish changes
        </Btn>
      </Head>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))' }}>
        {plans.map((p) => (
          <PlanColumn key={p._id} p={p} draft={draft[p._id]} onChange={(next) => set({ ...draft, [p._id]: next })} />
        ))}
      </div>
    </>
  );
}
export function Verify() {
  const all = useRows('verifications');
  const open = all.filter((x) => ['Waiting', 'Documents needed'].includes(x.status));
  const [on, set] = useState('');
  const v = all.find((x) => x._id === on) ?? open[0] ?? all[0];
  const [sure, setSure] = useState(false);
  const [why, setWhy] = useState('');
  if (!v)
    return (
      <>
        <Head title="Verify suppliers" />
        <div className="pane empty">
          <b>No supplier has registered yet</b>
        </div>
      </>
    );
  const mark = (k: string) => async (x: string) => {
    await edit('verifications', v._id, { [k]: x }, v.version).catch((e: Error) => toast(e.message, true));
  };
  const checks: [string, string][] = [
    ['GST registration', v.gst],
    ['PAN', v.pan],
    ['Bank account', v.bank],
    ['Address proof', v.address],
    ['Trade licence', v.licence],
  ];
  const bad = checks.filter(([, r]) => !['Matches', 'Confirmed'].includes(r));
  return (
    <>
      <Head title="Verify suppliers" sub={`${open.length} waiting`} />
      <div className="split">
        <Pane flush className="fix" title="Suppliers">
          {all.map((x) => (
            <button
              key={x._id}
              className="row between"
              aria-pressed={x === v}
              style={{
                width: '100%',
                padding: '12px 16px',
                border: 0,
                borderBottom: '1px solid #dfe5e3',
                background: x === v ? 'var(--wash)' : '#fff',
                textAlign: 'left',
              }}
              onClick={() => set(x._id)}
            >
              <span>
                <b>{x.name}</b>
                <br />
                <span className="small muted">{x.category}</span>
              </span>
              <Chip>{x.status}</Chip>
            </button>
          ))}
        </Pane>
        <div className="col wide">
          <Pane
            title={v.name}
            actions={
              ['Waiting', 'Documents needed'].includes(v.status) && bad.length ? (
                <>
                  <Btn
                    disabled={v.status !== 'Waiting'}
                    onClick={async () => {
                      await step(
                        'verifications',
                        v._id,
                        'Documents needed',
                        `Needed: ${bad.map((b) => b[0]).join(', ')}`,
                      );
                      toast('Supplier was asked for documents');
                    }}
                  >
                    Ask for documents
                  </Btn>
                  <Btn kind="primary" onClick={() => setSure(true)}>
                    Verify supplier
                  </Btn>
                </>
              ) : (
                <Actions e="verifications" r={v} />
              )
            }
          >
            <p className="muted">
              {v.category}, {v.city}. Sent {day(v.sent)}
            </p>
          </Pane>
          <Pane flush title="Checks">
            <Table
              head={['Document', 'Result']}
              rows={checks.map(([a, b], i) => [
                a,
                <Seg
                  label={a}
                  value={b}
                  options={[...new Set(['Missing', 'Does not match', 'Matches', b])]}
                  onChange={mark(['gst', 'pan', 'bank', 'address', 'licence'][i])}
                />,
              ])}
            />
          </Pane>
          <Files e="verifications" id={v._id} title="Documents from the supplier" />
          <p className="note info">
            Verified means the business documents were checked. It does not guarantee product quality.
          </p>
        </div>
      </div>
      {sure && (
        <Dialog
          title={`Verify with ${bad.length} open ${bad.length === 1 ? 'check' : 'checks'}?`}
          onClose={() => setSure(false)}
        >
          <p>{bad.map((b) => `${b[0]}: ${b[1].toLowerCase()}`).join('. ')}.</p>
          <Input label="Reason" value={why} onChange={setWhy} />
          <div className="row">
            <Btn
              kind="primary"
              disabled={!why.trim()}
              onClick={async () => {
                await step('verifications', v._id, 'Verified', `Verified with open checks: ${why.trim()}`);
                setSure(false);
                setWhy('');
                toast(`${v.name} is verified`);
              }}
            >
              Verify supplier
            </Btn>
            <Btn onClick={() => setSure(false)}>Cancel</Btn>
          </div>
        </Dialog>
      )}
    </>
  );
}
export function SupportDesk() {
  const t = useRows('tenants'),
    tk = useRows('tickets');
  const [q, set] = useState('');
  const nav = useNavigate();
  const l = t.filter((x) => x.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <Head title="Customer support" sub="Find a company and see what it needs" />
      <div style={{ maxWidth: 380 }}>
        <Input label="Company" value={q} onChange={set} />
      </div>
      <Pane flush>
        <Table
          head={['Company', 'Plan', 'Status', '>Open tickets', '']}
          rows={l.map((x) => [
            x.name,
            x.plan,
            <Chip>{x.status}</Chip>,
            tk.filter((k) => k.company === x.name && !['Closed', 'Done'].includes(k.status)).length,
            <Btn onClick={() => nav(screenPath('A05', x._id))}>Open company</Btn>,
          ])}
        />
      </Pane>
    </>
  );
}
/** What this portal can measure itself. Server load needs a monitoring service. */
export function Health() {
  const [r, set] = useState<{ ok: boolean; ms: number[] }>();
  const check = async () => {
    const ms: number[] = [];
    let ok = true;
    for (let i = 0; i < 5; i++) {
      const t = performance.now();
      await api('GET', '/me').catch(() => (ok = false));
      ms.push(Math.round(performance.now() - t));
    }
    set({ ok, ms });
  };
  useEffect(() => {
    void check();
  }, []);
  const tk = useRows('tickets').filter((x) => ['Open', 'In progress'].includes(x.status)),
    b = [...useRows('backups')].sort((x, y) => y.date.localeCompare(x.date))[0],
    errors = useRows('platformIntegrations').filter((x) => x.errors > 0);
  return (
    <>
      <Head title="System health" sub="Measured from this browser just now">
        {r && <Chip tone={r.ok ? 'g' : 'x'}>{r.ok ? 'API and database answer' : 'API does not answer'}</Chip>}
        <Btn onClick={check}>Check again</Btn>
      </Head>
      <Figs
        items={[
          ['Median response', r ? `${[...r.ms].sort((x, y) => x - y)[2]} ms` : 'Checking'],
          ['Slowest of five', r ? `${Math.max(...r.ms)} ms` : 'Checking'],
          ['Open support tickets', tk.length],
          ['Services with errors', errors.length, errors.map((x) => x.name).join(', ') || 'None'],
          ['Last recorded backup', b ? day(b.date) : 'None', b?.status],
        ]}
      />
      <p className="note info">Uptime and server load are not shown, because no monitoring service is connected yet.</p>
    </>
  );
}
/** Adds a company with its first administrator, who gets an invitation. */
export function CompanyForm({ onDone, onCancel }: { onDone: (r?: Rec) => void; onCancel: () => void }) {
  const plans = useRowsSoon('platformPlans').filter((p) => p.status === 'Active');
  const [v, set] = useState<Record<string, any>>({ hosting: 'Shared' });
  const [err, setErr] = useState<Record<string, string>>({});
  const f = (k: string) => ({ value: v[k], error: err[k], onChange: (x: any) => set({ ...v, [k]: x }) });
  const save = async () => {
    const bad: Record<string, string> = {};
    for (const [k, l] of [
      ['name', 'Enter the company name'],
      ['planId', 'Choose a plan'],
      ['city', 'Enter the city'],
      ['ownerName', 'Enter the name'],
      ['ownerEmail', 'Enter the email'],
    ])
      if (!v[k]) bad[k] = l;
    setErr(bad);
    if (Object.keys(bad).length) return;
    try {
      const t = await api('POST', '/platform/companies', { ...v, seats: v.seats || undefined });
      toast(`${t.name} added. ${v.ownerName} was invited.`);
      onDone(put('tenants', await api('GET', `/tenants/${t.id}`)));
    } catch (x) {
      if (Object.keys((x as ApiError).fields ?? {}).length) setErr((x as ApiError).fields);
      else throw x;
    }
  };
  return (
    <div className="col">
      <div className="grid">
        <Input label="Company name" {...f('name')} />
        <Input label="Plan" pairs={plans.map((p) => [p._id, p.name])} {...f('planId')} />
        <Input label="City" {...f('city')} />
        <Input label="Hosting" options={['Shared', 'Dedicated']} {...f('hosting')} />
        <Input
          label="Users allowed (optional)"
          type="number"
          hint="The plan's limit is used when this is empty"
          {...f('seats')}
        />
        <Input label="Administrator's name" {...f('ownerName')} />
        <Input label="Administrator's email" type="email" {...f('ownerEmail')} />
      </div>
      <div className="row">
        <Btn kind="primary" onClick={save}>
          Add company
        </Btn>
        <Btn onClick={onCancel}>Cancel</Btn>
      </div>
    </div>
  );
}
