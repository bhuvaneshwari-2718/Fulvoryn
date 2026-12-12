import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

type Api = <T>(path: string, token?: string, method?: string, body?: unknown) => Promise<T>;
type Metrics = { pendingPayments: number; activeShipments: number; lowStockItems: number;
  captured: number; refunded: number; deliveriesMeasured: number; deliveriesOnTime: number };
type Trace = { eventId: string; correlationId: string; type: string; createdAt: string;
  publishedAt: string | null; consumedAt: string | null };
type Alert = { eventId: string; correlationId: string; city: string; sku: string; type: string; available: number; consumedAt: string };
type DeadLetter = { id: number; topic: string; partition: number; offset: number; payload: string | null;
  failureType: string | null; receivedAt: string; replayedAt: string | null };
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const date = (value: string) => new Date(value).toLocaleString();

export function CommerceMetrics({ role, token, request }: { role: 'operations' | 'admin'; token: string; request: Api }) {
  const query = useQuery({ queryKey: ['commerce-metrics', role, token], queryFn: () => request<Metrics>(role + '/analytics', token) });
  const data = query.data;
  return <section className="results ops-panel">
    <h2>Fulfilment and payments</h2>
    {query.isPending && <p role="status">Loading metrics…</p>}
    {query.error && <p className="error" role="alert">{query.error.message}</p>}
    {data && <div className="metrics">
      <div><span>Pending payments</span><strong>{data.pendingPayments}</strong></div>
      <div><span>Active shipments</span><strong>{data.activeShipments}</strong></div>
      <div><span>Open stock alerts</span><strong>{data.lowStockItems}</strong></div>
      <div><span>Sandbox captured</span><strong>{money.format(data.captured)}</strong></div>
      <div><span>Sandbox refunded</span><strong>{money.format(data.refunded)}</strong></div>
      <div><span>On time with a recorded promise</span><strong>{data.deliveriesOnTime} / {data.deliveriesMeasured}</strong></div>
    </div>}
  </section>;
}

export function OrderTrace({ order, token, request }: { order: string; token: string; request: Api }) {
  const query = useQuery({
    queryKey: ['event-trace', token, order], queryFn: () => request<Trace[]>('operations/events/' + order, token),
    refetchInterval: 10000,
  });
  return <section>
    <h3>Order event delivery</h3>
    {query.isPending && <p role="status">Loading event trace…</p>}
    {query.error && <p className="error" role="alert">{query.error.message}</p>}
    {query.data?.length === 0 && <p>No outbox events recorded.</p>}
    {query.data?.map(event => <article className="task" key={event.eventId}><div>
      <strong>{event.type} · {event.consumedAt ? 'Consumed' : event.publishedAt ? 'Published' : 'Queued'}</strong>
      <p>Event {event.eventId} · Order {event.correlationId}</p><p>{date(event.createdAt)}</p>
    </div></article>)}
  </section>;
}

export function StockAlertEvents({ token, request }: { token: string; request: Api }) {
  const query = useQuery({
    queryKey: ['stock-alert-events', token], queryFn: () => request<Alert[]>('operations/stock-alert-events', token),
    refetchInterval: 10000,
  });
  return <section className="results ops-panel">
    <h2>Stock alert event feed</h2>
    {query.isPending && <p role="status">Loading event feed…</p>}
    {query.error && <p className="error" role="alert">{query.error.message}</p>}
    {query.data?.length === 0 && <p>No stock alert transitions have been consumed.</p>}
    {query.data?.map(event => <article className="task" key={event.eventId}><div>
      <strong>{event.city} · {event.sku} · {event.type}</strong><p>{event.available} available · {date(event.consumedAt)}</p>
      <p>Stock key {event.correlationId} · Event {event.eventId}</p>
    </div></article>)}
  </section>;
}

export function DeadLetters({ token, request }: { token: string; request: Api }) {
  const client = useQueryClient();
  const key = ['dead-letters', token];
  const query = useQuery({ queryKey: key, queryFn: () => request<DeadLetter[]>('admin/dead-letters', token) });
  const replay = useMutation({
    mutationFn: (id: number) => request<void>('admin/dead-letters/' + id + '/replay', token, 'PUT'),
    onSuccess: () => { void client.invalidateQueries({ queryKey: key }); },
  });
  return <section className="results ops-panel">
    <h2>Kafka dead letters</h2>
    <button className="icon" onClick={() => { void query.refetch(); }}>Refresh dead letters</button>
    {query.isPending && <p role="status">Loading dead letters…</p>}
    {(query.error || replay.error) && <p className="error" role="alert">{(query.error || replay.error)?.message}</p>}
    {query.data?.length === 0 && <p>No failed events recorded.</p>}
    {query.data?.map(letter => <article className="task" key={letter.id}>
      <div><strong>{letter.topic} · Partition {letter.partition}, offset {letter.offset}</strong>
        <p>{letter.failureType || 'Unknown error'} · {date(letter.receivedAt)}</p>
        <details><summary>Inspect message</summary><pre className="event-payload">{letter.payload || 'No payload'}</pre></details>
        {letter.replayedAt && <p>Replay queued {date(letter.replayedAt)}</p>}
      </div>
      {!letter.replayedAt && <button className="icon" disabled={replay.isPending} onClick={() => replay.mutate(letter.id)}>
        Replay original outbox event
      </button>}
    </article>)}
  </section>;
}
