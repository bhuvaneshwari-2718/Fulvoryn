import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

type Api = <T>(path: string, token?: string, method?: string, body?: unknown) => Promise<T>;
type Policy = { version: number; strategy: string; costWeight: number; speedWeight: number; splitWeight: number;
  maximumDays: number | null; reason: string; publishedAt: string };
type History = { active: Policy; versions: Policy[] };
type Candidate = { warehouse: string; status: string; days: number; shipping: number; allocatableUnits?: number;
  scoreBreakdown?: { cost: number; duration: number; splits: number } };
type Inspection = { id: string; status: string; promisedDeliveryAt: string | null; deliveryLimitDays: number | null;
  policy: Policy | null; allocation: { candidates: Candidate[];
    decisions: { strategy: string; explanation: string; shipments: { warehouse: string }[] }[] } };
const strategies = {
  BASELINE: 'First eligible',
  BALANCED: 'Balanced',
  FASTEST: 'Fastest delivery',
  LOWEST_COST: 'Lowest cost',
  HIGHEST_STOCK: 'Highest available stock',
  MIN_SPLITS: 'Fewest shipments',
};
const strategyName = (name: string) => strategies[name as keyof typeof strategies] || name;
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

export function PolicyAdministration({ token, request }: { token: string; request: Api }) {
  const client = useQueryClient();
  const key = ['policies', token];
  const query = useQuery({ queryKey: key, queryFn: () => request<History>('admin/allocation-policies', token) });
  const publish = useMutation({
    mutationFn: ({ version, form }: { version: number; form: FormData }) => request<Policy>('admin/allocation-policies', token, 'POST', {
      expectedVersion: version,
      strategy: form.get('strategy'),
      costWeight: Number(form.get('costWeight')),
      speedWeight: Number(form.get('speedWeight')),
      splitWeight: Number(form.get('splitWeight')),
      maximumDays: Number(form.get('maximumDays')) || null,
      reason: form.get('reason'),
    }),
    onSuccess: () => { void client.invalidateQueries({ queryKey: key }); },
  });
  const active = query.data?.active;
  return <section className="results ops-panel">
    <h2>Allocation policies</h2>
    {query.isPending && <p role="status">Loading policies…</p>}
    {(query.error || publish.error) && <p className="error" role="alert">{(query.error || publish.error)?.message}</p>}
    {active && <>
      <p>Active version {active.version} · {strategyName(active.strategy)}</p>
      <form className="account-form" key={active.version} onSubmit={event => {
        event.preventDefault();
        publish.mutate({ version: active.version, form: new FormData(event.currentTarget) });
      }}>
        <label>Production strategy<select name="strategy" defaultValue={active.strategy}>
          {Object.entries(strategies).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <p className="muted">Cost, speed and split weights must total 100.</p>
        <div className="policy-weights">
          <label>Cost weight<input required name="costWeight" type="number" min={0} max={100} defaultValue={active.costWeight} /></label>
          <label>Speed weight<input required name="speedWeight" type="number" min={0} max={100} defaultValue={active.speedWeight} /></label>
          <label>Split weight<input required name="splitWeight" type="number" min={0} max={100} defaultValue={active.splitWeight} /></label>
        </div>
        <label>Production delivery limit (days)<input name="maximumDays" type="number" min={1} max={30} defaultValue={active.maximumDays ?? ''} /></label>
        <label>Policy change reason<input name="reason" required maxLength={255} /></label>
        <button className="icon" disabled={publish.isPending}>Publish policy version</button>
        <button className="icon" type="button" disabled={query.isFetching || publish.isPending}
          onClick={() => { publish.reset(); void query.refetch(); }}>Reload current policy</button>
      </form>
      <h3>Policy history</h3>
      <ul>{query.data?.versions.map(version => <li key={version.version}>Version {version.version} · {strategyName(version.strategy)}
        {' · '}{version.costWeight}/{version.speedWeight}/{version.splitWeight} weights
        {' · '}{version.maximumDays ? version.maximumDays + ' day limit' : 'No policy limit'} · {version.reason}
        {' · '}{new Date(version.publishedAt).toLocaleString()}</li>)}</ul>
    </>}
  </section>;
}

export function AllocationInspection({ token, request }: { token: string; request: Api }) {
  const [order, setOrder] = useState('');
  const query = useQuery({
    queryKey: ['allocation-inspection', token, order],
    queryFn: () => request<Inspection>('operations/allocation/' + encodeURIComponent(order), token),
    enabled: Boolean(order), retry: false,
  });
  const data = query.data;
  const chosen = data?.allocation.decisions.find(decision => decision.strategy === (data.policy?.strategy || 'BALANCED'));
  return <section className="results ops-panel">
    <h2>Order allocation inspection</h2>
    <form className="account-form" onSubmit={event => {
      event.preventDefault();
      const next = String(new FormData(event.currentTarget).get('order')).trim();
      if (next === order) void query.refetch();
      else setOrder(next);
    }}>
      <label>Order UUID<input name="order" required maxLength={36} minLength={36} /></label>
      <button className="icon">Inspect allocation</button>
    </form>
    {order && query.isPending && <p role="status">Loading stored allocation…</p>}
    {query.error && <p className="error" role="alert">{query.error.message}</p>}
    {data && <>
      <h3>{data.policy ? 'Policy version ' + data.policy.version : 'Historical baseline allocation'}</h3>
      <p>{data.status}{data.promisedDeliveryAt && ' · Promise by ' + new Date(data.promisedDeliveryAt).toLocaleDateString()}</p>
      {data.deliveryLimitDays && <p>Applied delivery limit: {data.deliveryLimitDays} day(s)</p>}
      {chosen && <p>{chosen.explanation} Selected hubs: {chosen.shipments.map(item => item.warehouse).join(', ') || 'none'}.</p>}
      <div className="table-wrap" role="region" aria-label="Stored allocation candidates" tabIndex={0}>
        <table><thead><tr><th>Warehouse</th><th>Eligibility</th><th>Shipping</th><th>Days</th><th>Units alone</th><th>Cost / time / split points</th></tr></thead>
          <tbody>{data.allocation.candidates.map(candidate => <tr key={candidate.warehouse}>
            <th scope="row">{candidate.warehouse}</th><td>{candidate.status}</td><td>{currency.format(candidate.shipping)}</td>
            <td>{candidate.days}</td><td>{candidate.allocatableUnits ?? '—'}</td>
            <td>{candidate.scoreBreakdown ? Object.values(candidate.scoreBreakdown).map(score => score.toFixed(1)).join(' / ') : '—'}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </>}
  </section>;
}
