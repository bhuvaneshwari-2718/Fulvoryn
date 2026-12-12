import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { OrderTrace } from './event-operations';

type Api = <T>(path: string, token?: string, method?: string, body?: unknown) => Promise<T>;
type Order = { id: string; destination: string; status: string; createdAt: string; promisedDeliveryAt: string | null };
type Shipment = { id: string; orderId: string; city: string; status: string; estimatedDays: number };
type Detail = { order: Order; shipments: Shipment[]; timeline: string[];
  payments: { reference: string; kind: string; outcome: string; amount: number }[] };
type Stock = { warehouseId: number; city: string; sku: string; product: string;
  onHand: number; reserved: number; alertOpenedAt: string | null };
type Movement = { city: string; sku: string; previousOnHand: number; onHand: number;
  previousReserved: number; reserved: number; recordedAt: string; type: string; reference: string | null };
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const date = (value: string) => new Date(value).toLocaleString();
const orderStatuses = ['PAYMENT_PENDING','PAYMENT_FAILED','PAYMENT_TIMED_OUT','CONFIRMED','FULFILMENT_IN_PROGRESS',
  'PARTIALLY_SHIPPED','SHIPPED','DELIVERED','CANCELLED'];
const shipmentStatuses = ['READY','PICKING','PACKED','DISPATCHED','DELIVERED','CANCELLED'];

export function StockHistory({ route, token, request }: { route: string; token: string; request: Api }) {
  const query = useQuery({ queryKey: ['inventory-history', token, route], queryFn: () => request<Movement[]>(route, token) });
  return <section>
    <h3>Inventory movement history</h3>
    {query.isPending && <p role="status">Loading stock history…</p>}
    {query.error && <p className="error" role="alert">{query.error.message}</p>}
    {query.data?.length === 0 && <p>No stock movements recorded for this item.</p>}
    {query.data?.map((entry, index) => <article className="task" key={entry.recordedAt + index}>
      <div><strong>{entry.city} · {entry.sku}</strong>
        <p>On hand {entry.previousOnHand} → {entry.onHand} · Reserved {entry.previousReserved} → {entry.reserved}</p>
        <p>{entry.type.replaceAll('_',' ')} · {date(entry.recordedAt)}{entry.reference && ' · ' + entry.reference}</p></div>
    </article>)}
  </section>;
}

export function OperationsOrders({ token, request, inspect }: { token: string; request: Api; inspect: (id: string) => void }) {
  const [mode, setMode] = useState<'orders' | 'shipments'>('orders');
  const [filter, setFilter] = useState({ search: '', status: '', page: 0 });
  const [orderId, setOrderId] = useState('');
  const params = new URLSearchParams({ ...filter, page: String(filter.page) });
  const rows = useQuery({
    queryKey: ['operations-search', token, mode, filter],
    queryFn: () => request<(Order | Shipment)[]>('operations/' + mode + '?' + params, token),
  });
  const detail = useQuery({
    queryKey: ['operations-order', token, orderId], enabled: Boolean(orderId),
    queryFn: () => request<Detail>('operations/orders/' + orderId, token),
  });
  return <section className="results ops-panel">
    <h2>Order and shipment search</h2>
    <label>Search type<select value={mode} onChange={event => {
      setMode(event.target.value as 'orders' | 'shipments');
      setFilter({search:'',status:'',page:0});
    }}><option value="orders">Orders</option><option value="shipments">Shipments</option></select></label>
    <div className="filter-row">
      <label>Search ID or city<input value={filter.search} maxLength={60}
        onChange={event => setFilter({...filter,search:event.target.value,page:0})} /></label>
      <label>Search status<select value={filter.status} onChange={event => setFilter({...filter,status:event.target.value,page:0})}>
        <option value="">Any status</option>
        {(mode === 'orders' ? orderStatuses : shipmentStatuses).map(status => <option key={status}>{status}</option>)}
      </select></label>
    </div>
    {(rows.error || detail.error) && <p className="error" role="alert">{(rows.error || detail.error)?.message}</p>}
    {rows.isPending && <p role="status">Loading results…</p>}
    {rows.data?.length === 0 && <p>No matching results.</p>}
    {rows.data?.map(row => <article className="task" key={row.id}>
      <div><strong>{'orderId' in row ? row.city : row.destination} · {row.status}</strong>
        <p>{row.id}</p><p>{'orderId' in row ? row.estimatedDays + ' day estimate' : date(row.createdAt)}</p></div>
      <button className="icon" onClick={() => setOrderId('orderId' in row ? row.orderId : row.id)}>View order details</button>
    </article>)}
    <div className="actions">
      <button className="icon" disabled={filter.page === 0} onClick={() => setFilter({...filter,page:filter.page-1})}>Previous results</button>
      <button className="icon" disabled={rows.data?.length !== 30 || filter.page === 500}
        onClick={() => setFilter({...filter,page:filter.page+1})}>Next results</button>
    </div>
    {detail.data && <div>
      <h3>Operations order details</h3>
      <p>{detail.data.order.id} · {detail.data.order.status}</p>
      {detail.data.order.promisedDeliveryAt && <p>Delivery promise {date(detail.data.order.promisedDeliveryAt)}</p>}
      <button className="icon" onClick={() => inspect(orderId)}>Inspect decision for this order</button>
      <h3>Shipments</h3>
      {detail.data.shipments.length === 0 && <p>No shipments.</p>}
      <ul>{detail.data.shipments.map(shipment => <li key={shipment.id}>{shipment.city} · {shipment.status} · {shipment.id}</li>)}</ul>
      <h3>Transactions and events</h3>
      <ul>{detail.data.payments.map(payment => <li key={payment.reference}>
        {payment.kind} · {payment.outcome} · {money.format(payment.amount)}</li>)}</ul>
      <ol>{detail.data.timeline.map((event, index) => <li key={index}>{event}</li>)}</ol>
      <OrderTrace order={orderId} token={token} request={request} />
    </div>}
  </section>;
}

export function OperationsInventory({ token, request }: { token: string; request: Api }) {
  const [search, setSearch] = useState('');
  const [alertsOnly, setAlerts] = useState(false);
  const [stock, setStock] = useState<Stock>();
  const query = useQuery({
    queryKey: ['operations-stock', token, search, alertsOnly],
    queryFn: () => request<Stock[]>('operations/inventory?' + new URLSearchParams({search, alertsOnly:String(alertsOnly)}), token),
    refetchInterval: 15000,
  });
  return <section className="results ops-panel">
    <h2>Inventory drill-down</h2>
    <div className="filter-row">
      <label>Filter inventory<input value={search} maxLength={60} onChange={event => setSearch(event.target.value)} /></label>
      <label className="field-row">Open low-stock alerts only<input type="checkbox" checked={alertsOnly}
        onChange={event => setAlerts(event.target.checked)} /></label>
    </div>
    {query.isPending && <p role="status">Loading inventory…</p>}
    {query.error && <p className="error" role="alert">{query.error.message}</p>}
    {query.data?.length === 0 && <p>No matching stock.</p>}
    <div className="table-wrap" role="region" aria-label="Operations inventory" tabIndex={0}>
      <table><thead><tr><th>Warehouse</th><th>Product</th><th>Available</th><th>Reserved</th><th>Alert</th><th>History</th></tr></thead>
        <tbody>{query.data?.map(item => <tr key={item.warehouseId+':'+item.sku}>
          <td>{item.city}</td><th scope="row">{item.product}</th><td>{item.onHand-item.reserved}</td><td>{item.reserved}</td>
          <td>{item.alertOpenedAt ? 'Low since '+date(item.alertOpenedAt) : '—'}</td>
          <td><button className="icon" onClick={() => setStock(item)}>View stock history</button></td>
        </tr>)}</tbody></table>
    </div>
    {stock && <StockHistory route={`operations/inventory/${stock.warehouseId}/${stock.sku}/history`} token={token} request={request} />}
  </section>;
}
