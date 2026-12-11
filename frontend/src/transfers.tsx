import { useState } from 'react';
import { StockHistory } from './operations';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

type Api = <T>(path: string, token?: string, method?: string, body?: unknown) => Promise<T>;
type Stock = { warehouseId: number; city: string; sku: string; product: string; available: number };
type Hub = { id: number; city: string };
type Transfer = { id: string; source: string; destination: string; sku: string; quantity: number;
  dispatchedAt: string; receivedAt: string | null; canReceive: boolean };
type Workspace = { stock: Stock[]; destinations: Hub[]; transfers: Transfer[] };

export function WarehouseInventory({ token, request }: { token: string; request: Api }) {
  const client = useQueryClient();
  const [lowOnly, setLowOnly] = useState(false);
  const [history, setHistory] = useState<Stock>();
  const [stockKey, setStockKey] = useState('');
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const key = ['warehouse-inventory', token];
  const workspace = useQuery({ queryKey: key, queryFn: () => request<Workspace>('warehouse/inventory', token) });
  const stock = workspace.data?.stock || [];
  const selected = stock.find(row => row.warehouseId + ':' + row.sku === stockKey);
  const dispatch = useMutation({
    mutationFn: ({ row, form }: { row: Stock; form: FormData }) => request<Transfer>('warehouse/transfers', token, 'POST', {
      requestId, source: row.warehouseId, destination: Number(form.get('destination')),
      sku: row.sku, quantity: Number(form.get('quantity')),
    }),
    onSuccess: () => {
      setRequestId(crypto.randomUUID());
      void client.invalidateQueries({ queryKey: key });
    },
  });
  const receive = useMutation({
    mutationFn: (id: string) => request<Transfer>('warehouse/transfers/' + id + '/receive', token, 'PUT'),
    onSuccess: () => { void client.invalidateQueries({ queryKey: key }); },
  });
  const error = workspace.error || dispatch.error || receive.error;
  return <section className="results ops-panel">
    <h2>Warehouse inventory and transfers</h2>
    {error && <p role="alert" className="error">{error.message}</p>}
    {workspace.isPending && <p role="status">Loading warehouse inventory…</p>}
    <label className="field-row">Low stock only (3 or fewer available)
      <input type="checkbox" checked={lowOnly} onChange={event => setLowOnly(event.target.checked)} />
    </label>
    <div className="table-wrap" role="region" aria-label="Warehouse stock counts" tabIndex={0}>
      <table><thead><tr><th>Warehouse</th><th>Product</th><th>SKU</th><th>Available</th><th>History</th></tr></thead><tbody>
        {stock.filter(row => !lowOnly || row.available <= 3).map(row => <tr key={row.warehouseId + ':' + row.sku}>
          <td>{row.city}</td><th scope="row">{row.product}</th><td>{row.sku}</td>
          <td>{row.available}{row.available <= 3 && ' · Low'}</td>
          <td><button className="icon" onClick={() => setHistory(row)}>View stock history</button></td>
        </tr>)}
      </tbody></table>
    </div>
    {history && <StockHistory route={`warehouse/inventory/${history.warehouseId}/${history.sku}/history`}
      token={token} request={request} />}
    <form className="account-form" onSubmit={event => {
      event.preventDefault();
      if (selected) {
        const form = event.currentTarget;
        dispatch.mutate({ row: selected, form: new FormData(form) }, { onSuccess: () => { setStockKey(''); form.reset(); } });
      }
    }}>
      <h3>Dispatch stock transfer</h3>
      <label>Transfer stock<select value={stockKey} required onChange={event => setStockKey(event.target.value)}>
        <option value="">Choose a source SKU</option>
        {stock.filter(row => row.available > 0).map(row => {
          const id = row.warehouseId + ':' + row.sku;
          return <option key={id} value={id}>{row.city} · {row.product}</option>;
        })}
      </select></label>
      <label>Transfer destination<select name="destination" required>
        <option value="">Choose destination</option>
        {workspace.data?.destinations.filter(hub => hub.id !== selected?.warehouseId).map(hub =>
          <option key={hub.id} value={hub.id}>{hub.city}</option>)}
      </select></label>
      <label>Transfer quantity<input name="quantity" type="number" min={1} max={selected?.available || 1} defaultValue={1} required /></label>
      <button className="icon" disabled={!selected || dispatch.isPending}>Dispatch transfer</button>
    </form>
    <h3>Transfer history</h3>
    {workspace.data?.transfers.length === 0 && <p>No transfers recorded.</p>}
    {workspace.data?.transfers.map(item => <article className="task" key={item.id}>
      <div><strong>{item.source} → {item.destination}</strong><p>{item.sku} × {item.quantity} · {item.receivedAt ? 'Received' : 'In transit'}</p>
        <p>Dispatched {new Date(item.dispatchedAt).toLocaleString()}
          {item.receivedAt && ' · Received ' + new Date(item.receivedAt).toLocaleString()}</p></div>
      {item.canReceive && !item.receivedAt && <button className="icon" disabled={receive.isPending}
        onClick={() => receive.mutate(item.id)}>Receive transfer</button>}
    </article>)}
  </section>;
}
