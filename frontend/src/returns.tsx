import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

type Api = <T>(path: string, token?: string, method?: string, body?: unknown) => Promise<T>;
type Return = { id: string; orderId: string; sku: string; quantity: number; reason: string; refundAmount: number; status: string; warehouse: string | null;
  trackingReference: string | null; disposition: string | null; inspectionNote: string | null };
type Summary = { lines: { sku: string; name: string; returnable: number }[]; returns: Return[] };
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

export function CustomerReturns({ order, token, request }: { order: string; token: string; request: Api }) {
  const client = useQueryClient();
  const path = 'shop/orders/' + order + '/returns';
  const summary = useQuery({ queryKey: ['returns', token, order], queryFn: () => request<Summary>(path, token) });
  const submit = useMutation({
    mutationFn: (form: FormData) => request<Return>(path, token, 'POST', {
      sku: form.get('sku'), quantity: Number(form.get('quantity')), reason: form.get('reason'),
    }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['returns', token, order] });
      void client.invalidateQueries({ queryKey: ['order', token, order] });
    },
  });
  const dispatch = useMutation({
    mutationFn: ({ id, trackingReference }: { id: string; trackingReference: string }) =>
      request<Return>(path + '/' + id + '/dispatch', token, 'PUT', { trackingReference }),
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['returns', token, order] }); },
  });
  const available = summary.data?.lines.filter(line => line.returnable > 0) || [];
  return <section>
    <h3>Returns</h3>
    {summary.isPending && <p role="status">Loading return eligibility…</p>}
    {(summary.error || submit.error || dispatch.error) && <p className="error" role="alert">{(summary.error || submit.error || dispatch.error)?.message}</p>}
    {summary.data?.returns.map(item => <article className="task" key={item.id}>
      <div><p>{item.sku} × {item.quantity} · {item.status}
        {item.status === 'REFUNDED' ? ' · ' + currency.format(item.refundAmount) : ''}</p>
        {item.warehouse && <p>Return destination: {item.warehouse} warehouse · Reference {item.id}</p>}
        {item.trackingReference && <p>Tracking {item.trackingReference}</p>}
        {item.disposition && <p>Inspection: {item.disposition.replaceAll('_',' ')} · {item.inspectionNote}</p>}
      </div>
      {item.warehouse && item.status === 'REQUESTED' && !item.trackingReference &&
        <form className="account-form" onSubmit={event => {
          event.preventDefault();
          dispatch.mutate({ id: item.id, trackingReference: String(new FormData(event.currentTarget).get('tracking')) });
        }}>
          <label>Return tracking reference<input name="tracking" required maxLength={64} /></label>
          <button className="icon" disabled={dispatch.isPending}>Mark return dispatched</button>
        </form>}
    </article>)}
    {!!available.length && <form className="account-form" onSubmit={event => {
      event.preventDefault();
      const form = event.currentTarget;
      submit.mutate(new FormData(form), { onSuccess: () => form.reset() });
    }}>
      <label>Return item<select name="sku" required>{available.map(line =>
        <option value={line.sku} key={line.sku}>{line.name} · {line.returnable} eligible</option>)}</select></label>
      <label>Return quantity<input name="quantity" type="number" min={1} max={99} defaultValue={1} required /></label>
      <label>Return reason<input name="reason" maxLength={255} required /></label>
      <button className="icon" disabled={submit.isPending}>Request return</button>
    </form>}
  </section>;
}

export function AdminReturns({ token, request }: { token: string; request: Api }) {
  const client = useQueryClient();
  const queue = useQuery({ queryKey: ['admin-returns', token], queryFn: () => request<Return[]>('admin/returns', token) });
  const resolve = useMutation({
    mutationFn: ({ id, resolution }: { id: string; resolution: 'RECEIVE' | 'REJECT' }) =>
      request<Return>('admin/returns/' + id, token, 'PUT', { resolution }),
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['admin-returns', token] }); },
  });
  return <section className="results ops-panel">
    <h2>Customer returns</h2>
    {queue.isPending && <p role="status">Loading return queue…</p>}
    {(queue.error || resolve.error) && <p className="error" role="alert">{(queue.error || resolve.error)?.message}</p>}
    {queue.data?.length === 0 && <p>No return requests.</p>}
    {queue.data?.map(item => <article className="task" key={item.id}>
      <div><strong>{item.sku} × {item.quantity} · {item.status}</strong>
        <p>{item.reason} · {currency.format(item.refundAmount)}</p><p>Order {item.orderId}</p>
        <p>{item.warehouse}{item.trackingReference && ' · Tracking ' + item.trackingReference}</p></div>
      {item.status === 'REQUESTED' && <div className="actions">
        <button className="icon" disabled={resolve.isPending}
          onClick={() => resolve.mutate({ id: item.id, resolution: 'RECEIVE' })}>Receive and refund</button>
        <button className="icon" disabled={resolve.isPending}
          onClick={() => resolve.mutate({ id: item.id, resolution: 'REJECT' })}>Reject return</button>
      </div>}
    </article>)}
  </section>;
}

export function WarehouseReturns({ token, request }: { token: string; request: Api }) {
  const client = useQueryClient();
  const key = ['warehouse-returns', token];
  const queue = useQuery({ queryKey: key, queryFn: () => request<Return[]>('warehouse/returns', token) });
  const save = useMutation({
    mutationFn: ({ id, data }: { id: string; data: FormData }) => request<Return>('warehouse/returns/' + id + '/inspect', token, 'PUT', {
      disposition: data.get('disposition'), note: data.get('note'),
    }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: key });
      void client.invalidateQueries({ queryKey: ['warehouse-inventory', token] });
    },
  });
  return <section className="results ops-panel">
    <h2>Returns inspection</h2>
    {queue.isPending && <p role="status">Loading received returns…</p>}
    {(queue.error || save.error) && <p role="alert" className="error">{(queue.error || save.error)?.message}</p>}
    {queue.data?.length === 0 && <p>No received returns at your warehouses.</p>}
    {queue.data?.map(item => <article className="task" key={item.id}>
      <div><strong>{item.warehouse} · {item.sku} × {item.quantity}</strong><p>{item.reason}</p>
        <p>{item.trackingReference || 'Manual receipt'} · {item.id}</p>
        {item.disposition && <p>{item.disposition.replaceAll('_',' ')} · {item.inspectionNote}</p>}
      </div>
      {!item.disposition && <form className="account-form" onSubmit={event => {
        event.preventDefault();
        save.mutate({ id: item.id, data: new FormData(event.currentTarget) });
      }}>
        <label>Disposition<select name="disposition" required>
          <option value="">Choose disposition</option><option value="RESTOCK">Restock sellable stock</option>
          <option value="WRITE_OFF">Write off item</option>
        </select></label>
        <label>Inspection note<input name="note" required maxLength={255} /></label>
        <button className="icon" disabled={save.isPending}>Record inspection</button>
      </form>}
    </article>)}
  </section>;
}
