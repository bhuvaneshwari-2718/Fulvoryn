import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

type Stock = { warehouse: number; city: string; sku: string; product: string; onHand: number; reserved: number };
type Log = { city: string; sku: string; previousQuantity: number; newQuantity: number; reason: string; actor: string; time: string };
type Api = <T>(path: string, token?: string, method?: string, body?: unknown) => Promise<T>;

export function Administration({ token, request }: { token: string; request: Api }) {
  const [lowOnly, setLowOnly] = useState(false);
  const [selected, setSelected] = useState<Stock>();
  const client = useQueryClient();
  const inventory = useQuery({
    queryKey: ['admin-stock', token, lowOnly],
    queryFn: () => request<Stock[]>('admin/inventory?lowOnly=' + lowOnly, token),
  });
  const audit = useQuery({
    queryKey: ['admin-audit', token],
    queryFn: () => request<Log[]>('admin/inventory/audit', token),
  });
  const save = useMutation({
    mutationFn: ({ row, form }: { row: Stock; form: FormData }) => request<void>(
      `admin/inventory/${row.warehouse}/${row.sku}`, token, 'PUT',
      { expectedQuantity: row.onHand, quantity: Number(form.get('quantity')), reason: form.get('reason') },
    ),
    onSuccess: () => {
      setSelected(undefined);
      void client.invalidateQueries({ queryKey: ['admin-stock', token] });
      void client.invalidateQueries({ queryKey: ['admin-audit', token] });
    },
    onError: () => { void client.invalidateQueries({ queryKey: ['admin-stock', token] }); },
  });
  return <>
    <section className="results">
      <h2>Inventory control</h2>
      <label className="field-row">Low stock only (3 or fewer available)
        <input type="checkbox" checked={lowOnly} onChange={event => setLowOnly(event.target.checked)} />
      </label>
      {inventory.error && <p role="alert" className="error">{inventory.error.message}</p>}
      {inventory.isPending && <p role="status">Loading inventory…</p>}
      {inventory.data?.length === 0 && <p>No inventory matches this filter.</p>}
      <div className="table-wrap" role="region" aria-label="Inventory records" tabIndex={0}>
        <table><thead><tr><th>Warehouse</th><th>Product</th><th>On hand</th><th>Reserved</th><th>Adjust</th></tr></thead>
          <tbody>{inventory.data?.map(row => <tr key={row.warehouse + row.sku}>
            <td>{row.city}</td><th scope="row">{row.product}</th><td>{row.onHand}</td><td>{row.reserved}</td>
            <td><button className="icon" aria-label={`Adjust ${row.product} in ${row.city}`} onClick={() => { save.reset(); setSelected(row); }}>Adjust</button></td>
          </tr>)}</tbody>
        </table>
      </div>
      {selected && <form className="account-form" key={selected.warehouse + selected.sku}
        onSubmit={event => { event.preventDefault(); save.mutate({ row: selected, form: new FormData(event.currentTarget) }); }}>
        <h3>Adjust {selected.product} in {selected.city}</h3>
        <label>New stock count<input type="number" name="quantity" min={0} max={100000} defaultValue={selected.onHand} required /></label>
        <label>Adjustment reason<input name="reason" required maxLength={255} /></label>
        {save.error && <p role="alert" className="error">{save.error.message}</p>}
        <div className="actions"><button className="primary" disabled={save.isPending}>Save adjustment</button>
          <button className="icon" type="button" disabled={save.isPending} onClick={() => setSelected(undefined)}>Cancel</button></div>
      </form>}
    </section>
    <section className="results">
      <h2>Inventory audit log</h2>
      {audit.error && <p role="alert" className="error">{audit.error.message}</p>}
      {audit.isPending && <p role="status">Loading audit records…</p>}
      {audit.data?.length === 0 && <p>No stock adjustments have been recorded.</p>}
      {audit.data?.map((log, index) => <article className="task" key={log.time + index}>
        <div><strong>{log.city} · {log.sku}</strong><p>{log.previousQuantity} → {log.newQuantity} · {log.reason}</p>
          <p>{log.actor} · {new Date(log.time).toLocaleString()}</p></div>
      </article>)}
    </section>
  </>;
}
