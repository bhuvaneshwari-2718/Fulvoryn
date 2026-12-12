import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, ShoppingBag } from 'lucide-react';
import { Administration } from './admin';
import { AdministrationDirectory } from './directory';
import { AdminReturns, CustomerReturns, WarehouseReturns } from './returns';
import { WarehouseInventory } from './transfers';
import { AllocationInspection, PolicyAdministration } from './policies';
import { OperationsInventory, OperationsOrders } from './operations';
import { CommerceMetrics, DeadLetters, StockAlertEvents } from './event-operations';
import { CatalogPhoto } from './catalog-photo';
import { CustomerSettings, ProductDetails, ProductLink, type Address, type Product } from './customer';

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
type Session = { token: string; email: string; role: string; refreshToken: string; expiresAt: string };
type CartLine = { sku: string; name: string; quantity: number; price: number };
type Order = { id: string; destination: string; status: string; merchandise: number; shipping: number; promisedDeliveryAt: string | null };
type Shipment = { id: string; city: string; status: string; estimatedDays: number };
type Payment = { reference: string; kind: string; outcome: string; amount: number };
type OrderDetail = { order: Order; shipments: Shipment[]; timeline: string[]; payments: Payment[] };
type DeliveryQuote = { destination: string; merchandise: number; shipping: number; estimatedDays: number;
  shipmentCount: number; unfulfilled: Record<string, number>; policyVersion: number; deliveryLimitDays: number | null };
type Task = { id: string; city: string; status: string; destination: string };
type Page = { products: Product[]; matchingProducts: number; pageCount: number };
type Metric = { status: string; orders: number };

async function request<T>(path: string, token?: string, method = 'GET', body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch('/api/' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.detail || (response.status === 401 ? 'Sign in again to continue.' : `Request failed (HTTP ${response.status}).`));
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}

function Feedback({ error, pending, children }: { error: Error | null; pending: boolean; children: React.ReactNode }) {
  if (error) return <p className="error" role="alert">{error.message}</p>;
  if (pending) return <p aria-live="polite">Loading…</p>;
  return children;
}

function SignIn({ onSession }: { onSession: (session: Session) => void }) {
  const [register, setRegister] = useState(false);
  const action = useMutation({
    mutationFn: (form: FormData) => request<Session>(
      register ? 'auth/register' : 'auth/login', undefined, 'POST',
      { email: form.get('email'), password: form.get('password') },
    ),
    onSuccess: onSession,
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    action.mutate(new FormData(event.currentTarget));
  }
  return <form className="configuration account-form" onSubmit={submit}>
    <h2>{register ? 'Create a customer account' : 'Sign in'}</h2>
    <label>Email<input type="email" name="email" autoComplete="username" required maxLength={254} /></label>
    <label>Password<input type="password" name="password" minLength={12} maxLength={72}
      autoComplete={register ? 'new-password' : 'current-password'} required /></label>
    {action.error && <p className="error" role="alert">{action.error.message}</p>}
    <button className="primary" disabled={action.isPending}>{register ? 'Create account' : 'Sign in'}</button>
    <button className="icon" type="button" disabled={action.isPending} onClick={() => { action.reset(); setRegister(!register); }}>
      {register ? 'Use an existing account' : 'Create a customer account'}
    </button>
  </form>;
}

function Catalog({ add, navigate, wish, wishes = [] }: {
  add?: (product: Product) => void; navigate: (sku: string) => void;
  wish?: (sku: string, remove: boolean) => void; wishes?: Product[];
}) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(0);
  const categories = useQuery({ queryKey: ['catalog-categories'], queryFn: () => request<string[]>('catalog/categories') });
  const results = useQuery({
    queryKey: ['catalog', search, category, page],
    queryFn: () => request<Page>('catalog?' + new URLSearchParams({ search, category, page: String(page) })),
  });
  return <section className="results">
    <h2>Product catalog</h2>
    <div className="filter-row">
      <label>Search products<input type="search" value={search} maxLength={100} onChange={event => { setSearch(event.target.value); setPage(0); }} /></label>
      <label>Category<select value={category} onChange={event => { setCategory(event.target.value); setPage(0); }}>
        <option value="">All categories</option>{categories.data?.map(value => <option key={value}>{value}</option>)}
      </select></label>
    </div>
    <Feedback error={results.error} pending={results.isPending}>
      {results.data?.matchingProducts === 0 && <p>No products match these filters.</p>}
      <div className="product-grid">
        {results.data?.products.map(product => <article key={product.sku} className="product">
          <CatalogPhoto sku={product.sku} name={product.name} />
          <p className="muted">{product.category}</p>
          <h3><ProductLink sku={product.sku} navigate={navigate}>{product.name}</ProductLink></h3><p>{product.description}</p>
          <strong>{money.format(product.price)}</strong>
          {add && <button className="icon" onClick={() => add(product)}>Add {product.name} to cart</button>}
          {wish && <button className="icon" onClick={() => wish(product.sku, wishes.some(item => item.sku === product.sku))}>
            {wishes.some(item => item.sku === product.sku) ? 'Remove from wishlist' : 'Save to wishlist'} · {product.name}
          </button>}
        </article>)}
      </div>
      {results.data && results.data.pageCount > 1 && <div className="actions">
        <button className="icon" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous products</button>
        <button className="icon" disabled={page + 1 === results.data.pageCount} onClick={() => setPage(page + 1)}>Next products</button>
      </div>}
    </Feedback>
  </section>;
}

function CustomerShop({ session, product, navigate }: { session: Session; product: string; navigate: (sku: string) => void }) {
  const client = useQueryClient();
  const token = session.token;
  const [selected, setSelected] = useState('');
  const [settings, setSettings] = useState(false);
  const [destination, setDestination] = useState('');
  const [street, setStreet] = useState('');
  const [maximumDays, setMaximumDays] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const addresses = useQuery({ queryKey: ['addresses', token], queryFn: () => request<Address[]>('shop/addresses', token) });
  const wishes = useQuery({ queryKey: ['wishlist', token], queryFn: () => request<Product[]>('shop/wishlist', token) });
  const wish = useMutation({
    mutationFn: ({ sku, remove }: { sku: string; remove: boolean }) =>
      request<void>('shop/wishlist/' + sku, token, remove ? 'DELETE' : 'PUT'),
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['wishlist', token] }); },
  });
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const cart = useQuery({ queryKey: ['cart', token], queryFn: () => request<CartLine[]>('shop/cart', token) });
  const history = useQuery({ queryKey: ['orders', token], queryFn: () => request<Order[]>('shop/orders', token),
    refetchInterval: query => query.state.data?.some(item => item.status === 'PAYMENT_PENDING') ? 1500 : false,
  });
  const destinations = useQuery({ queryKey: ['destinations'], queryFn: () => request<string[]>('catalog/destinations') });
  const detail = useQuery({
    queryKey: ['order', token, selected], queryFn: () => request<OrderDetail>('shop/orders/' + selected, token),
    enabled: Boolean(selected),
    refetchInterval: query => query.state.data?.order.status === 'PAYMENT_PENDING' ? 1500 : false,
  });
  const quote = useMutation({
    mutationFn: (city: string) => request<DeliveryQuote>('shop/delivery-quote?' + new URLSearchParams({
      destination: city, ...(maximumDays && { maximumDays }),
    }), token),
  });
  const cancel = useMutation({
    mutationFn: (id: string) => request<OrderDetail>('shop/orders/' + id + '/cancel', token, 'POST'),
    onSuccess: data => {
      client.setQueryData(['order', token, data.order.id], data);
      void client.invalidateQueries({ queryKey: ['orders', token] });
      setConfirmCancel(false);
    },
  });
  const update = useMutation({
    mutationFn: ({ sku, quantity }: { sku: string; quantity: number }) => request<CartLine[]>('shop/cart/' + sku, token, 'PUT', { quantity }),
    onSuccess: data => { quote.reset(); client.setQueryData(['cart', token], data); },
  });
  const order = useMutation({
    mutationFn: (data: FormData) => request<Order>('shop/checkout', token, 'POST', {
      requestId, destination: data.get('destination'), address: data.get('address'), payment: data.get('payment'), maximumDays: Number(maximumDays) || null,
    }),
    onSuccess: result => {
      quote.reset();
      setSelected(result.id);
      setRequestId(crypto.randomUUID());
      void client.invalidateQueries({ queryKey: ['orders', token] });
      void client.invalidateQueries({ queryKey: ['cart', token] });
    },
  });
  function add(product: Product) {
    if (update.isPending || order.isPending) return;
    const quantity = cart.data?.find(line => line.sku === product.sku)?.quantity ?? 0;
    update.mutate({ sku: product.sku, quantity: quantity + 1 });
  }
  return <>
    {product ? <ProductDetails sku={product} request={request} add={add} back={() => navigate('')} />
      : <Catalog add={add} navigate={navigate} wishes={wishes.data}
        wish={(sku, remove) => { if (!wish.isPending) wish.mutate({ sku, remove }); }} />}
    <section className="results customer-settings">
      <h2>Wishlist</h2>
      {(wishes.error || wish.error) && <p className="error" role="alert">{(wishes.error || wish.error)?.message}</p>}
      {!wishes.data?.length && <p>No saved products yet.</p>}
      {wishes.data?.map(item => <article className="task" key={item.sku}>
        <ProductLink sku={item.sku} navigate={navigate}>{item.name}</ProductLink>
        <button className="icon" disabled={wish.isPending} onClick={() => wish.mutate({ sku: item.sku, remove: true })}>Remove {item.name}</button>
      </article>)}
      <button className="icon" aria-expanded={settings} onClick={() => setSettings(!settings)}>Profile and saved addresses</button>
    </section>
    {settings && <CustomerSettings token={token} request={request} cities={destinations.data || []} />}
    <section className="results checkout">
      <h2>Your cart</h2>
      <Feedback error={cart.error || update.error} pending={cart.isPending}>
        {!cart.data?.length && <p>Your cart is empty.</p>}
        {cart.data?.map(line => <div className="cart-line" key={line.sku}>
          <span>{line.name} · {money.format(line.price)}</span>
          <label>Quantity <input type="number" min={0} max={99} value={line.quantity} disabled={update.isPending || order.isPending}
            aria-label={`Quantity for ${line.name}`} onChange={event => {
              if (event.target.validity.valid && event.target.value !== '') update.mutate({ sku: line.sku, quantity: Number(event.target.value) });
            }} /></label>
        </div>)}
      </Feedback>
      {!!cart.data?.length && <form className="account-form" onSubmit={event => { event.preventDefault(); order.mutate(new FormData(event.currentTarget)); }}>
        <h3>Checkout</h3>
        {!!addresses.data?.length && <label>Use saved address<select defaultValue="" onChange={event => {
          const address = addresses.data?.find(item => item.id === event.target.value);
          if (address) { quote.reset(); setDestination(address.city); setStreet(address.address); }
        }}><option value="">Enter manually</option>
          {addresses.data.map(address => <option key={address.id} value={address.id}>{address.label}</option>)}
        </select></label>}
        <label>Destination<select name="destination" value={destination || destinations.data?.[0] || ''}
          onChange={event => { quote.reset(); setDestination(event.target.value); }} required>
          {destinations.data?.map(city => <option key={city}>{city}</option>)}
        </select></label>
        {destinations.error && <p className="error" role="alert">{destinations.error.message}</p>}
        <label>Delivery address<input name="address" value={street} onChange={event => setStreet(event.target.value)} required maxLength={255} autoComplete="street-address" /></label>
        <label>Maximum delivery days (optional)
          <input type="number" min={1} max={30} value={maximumDays}
            onChange={event => { quote.reset(); setMaximumDays(event.target.value); }} /></label>
        <label>Sandbox payment<select name="payment"><option value="APPROVE">Approve payment</option><option value="DECLINE">Decline payment</option><option value="TIMEOUT">Simulate payment timeout</option>
          <option value="ASYNC_APPROVE">Approve after a short delay</option>
          <option value="ASYNC_DECLINE">Decline after a short delay</option>
          <option value="ASYNC_TIMEOUT">Let the reservation expire</option></select></label>
        <button className="icon" type="button" disabled={quote.isPending || update.isPending || order.isPending || !destinations.data?.length}
          onClick={() => quote.mutate(destination || destinations.data?.[0] || '')}>Preview delivery</button>
        {quote.error && <p className="error" role="alert">{quote.error.message}</p>}
        {quote.data && <div role="status">
          {Object.keys(quote.data.unfulfilled).length ? <p>The network cannot currently fulfil this cart.</p>
            : <p>Estimated {quote.data.estimatedDays} day(s) in {quote.data.shipmentCount} shipment(s).
              Shipping {money.format(quote.data.shipping)}. Estimated total {money.format(quote.data.shipping + quote.data.merchandise)}.</p>}
          <p className="muted">Policy version {quote.data.policyVersion}. Checkout rechecks availability before reserving inventory.</p>
        </div>}
        {order.error && <p className="error" role="alert">{order.error.message}</p>}
        <button className="primary" disabled={order.isPending || update.isPending || !destinations.data?.length}>
          Submit sandbox checkout <ArrowRight size={16} />
        </button>
      </form>}
    </section>
    <section className="results orders">
      <h2>Order history</h2>
      <Feedback error={history.error} pending={history.isPending}>
        {!history.data?.length && <p>Orders will appear here after checkout.</p>}
        {history.data?.map(item => <button className="icon order-button" key={item.id} onClick={() => { setConfirmCancel(false); cancel.reset(); setSelected(item.id); }}>
          {item.destination} · {item.status.replaceAll('_', ' ')} · {money.format(item.merchandise + item.shipping)}
        </button>)}
      </Feedback>
      {selected && <Feedback error={detail.error} pending={detail.isPending}>
        {detail.data && <article>
          <h3>Order details</h3>
          <p>Order {detail.data.order.id}</p>
          <p>Status {detail.data.order.status.replaceAll('_', ' ')}</p>
          <p>Shipping {money.format(detail.data.order.shipping)}</p>
          {detail.data.order.promisedDeliveryAt && <p>Delivery promise {new Date(detail.data.order.promisedDeliveryAt).toLocaleDateString()}</p>}
          <h3>Tracking</h3>
          {detail.data.shipments.length === 0 && <p>No shipment created.</p>}
          <ul>{detail.data.shipments.map(shipment => <li key={shipment.id}>
            {shipment.city} · {shipment.status} · estimated {shipment.estimatedDays} day(s)
          </li>)}</ul>
          {!!detail.data.payments.length && <><h3>Sandbox payment activity</h3>
            <ul>{detail.data.payments.map(payment => <li key={payment.reference}>
              {payment.kind} · {payment.outcome} · {money.format(payment.amount)}
            </li>)}</ul></>}
          {detail.data.order.status === 'CONFIRMED' && !confirmCancel &&
            <button className="icon" onClick={() => setConfirmCancel(true)}>Cancel order</button>}
          {confirmCancel && <div className="actions">
            <button className="primary" disabled={cancel.isPending} onClick={() => cancel.mutate(selected)}>Confirm cancellation and refund</button>
            <button className="icon" disabled={cancel.isPending} onClick={() => setConfirmCancel(false)}>Keep order</button>
          </div>}
          {cancel.error && <p className="error" role="alert">{cancel.error.message}</p>}
          <h3>Timeline</h3><ol>{detail.data.timeline.map((event, index) => <li key={index}>{event}</li>)}</ol>
          {detail.data.order.status === "DELIVERED" && <CustomerReturns order={detail.data.order.id} token={token} request={request} />}
        </article>}
      </Feedback>}
    </section>
  </>;
}

const nextAction: Record<string, string> = {
  READY: 'Start picking', PICKING: 'Confirm packing', PACKED: 'Dispatch shipment', DISPATCHED: 'Mark delivered',
};

function Warehouse({ token }: { token: string }) {
  const client = useQueryClient();
  const tasks = useQuery({ queryKey: ['tasks', token], queryFn: () => request<Task[]>('warehouse/tasks', token) });
  const advance = useMutation({
    mutationFn: (task: Task) => request<Task[]>('warehouse/tasks/' + task.id + '/advance', token, 'POST', { status: task.status }),
    onSuccess: data => client.setQueryData(['tasks', token], data),
  });
  return <section className="results ops-panel"><h2>Warehouse shipments</h2>
    <Feedback error={tasks.error} pending={tasks.isPending}>
      {advance.error && <p className="error" role="alert">{advance.error.message}</p>}
      {!tasks.data?.length && <p>No shipments are assigned to your warehouse.</p>}
      {tasks.data?.map(task => <article key={task.id} className="task">
        <div><strong>{task.city} → {task.destination}</strong><p>{task.status} · {task.id}</p></div>
        {nextAction[task.status] && <button className="icon" disabled={advance.isPending} onClick={() => advance.mutate(task)}>{nextAction[task.status]}</button>}
      </article>)}
    </Feedback>
  </section>;
}

function Operations({ token }: { token: string }) {
  const [order, setOrder] = useState('');
  const metrics = useQuery({ queryKey: ['operations', token], queryFn: () => request<Metric[]>('operations/metrics', token) });
  return <><section className="results ops-panel"><h2>Orders by status</h2>
    <Feedback error={metrics.error} pending={metrics.isPending}>
      {!metrics.data?.length && <p>No orders have been placed.</p>}
      <div className="metrics">{metrics.data?.map(metric => <div key={metric.status}>
        <span>{metric.status.replaceAll('_', ' ')}</span><strong>{metric.orders}</strong>
      </div>)}</div>
    </Feedback>
  </section>
    <OperationsOrders token={token} request={request} inspect={setOrder} />
    <AllocationInspection token={token} request={request} order={order} setOrder={setOrder} />
    <OperationsInventory token={token} request={request} />
    <CommerceMetrics role="operations" token={token} request={request} />
    <StockAlertEvents token={token} request={request} />
  </>;
}

function routeProduct() {
  const match = /^\/store\/products\/([A-Za-z0-9-]+)$/.exec(window.location.pathname);
  return match?.[1] || '';
}

export function Commerce() {
  const [product, setProduct] = useState(routeProduct);
  useEffect(() => {
    const routeChanged = () => setProduct(routeProduct());
    window.addEventListener('popstate', routeChanged);
    return () => window.removeEventListener('popstate', routeChanged);
  }, []);
  function navigate(sku: string) {
    window.history.pushState(null, '', sku ? '/store/products/' + encodeURIComponent(sku) : '/store');
    setProduct(sku);
  }
  const [session, setSession] = useState<Session>();
  const client = useQueryClient();
  const logout = useMutation({
    mutationFn: (active: Session) => request<void>('auth/logout', active.token, 'POST'),
    onSuccess: () => {
      client.clear();
      setSession(undefined);
    },
  });
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    const timeout = window.setTimeout(() => {
      void request<Session>('auth/refresh', undefined, 'POST', { refreshToken: session.refreshToken })
        .then(next => { if (!cancelled) setSession(current => current === session ? next : current); })
        .catch(() => {
          if (!cancelled) {
            client.clear();
            setSession(current => current === session ? undefined : current);
          }
        });
    }, Math.max(1000, Date.parse(session.expiresAt) - Date.now() - 30000));
    return () => { cancelled = true; window.clearTimeout(timeout); };
  }, [session, client]);
  const title = session?.role === 'WAREHOUSE_MANAGER' ? 'Warehouse Workspace'
    : session?.role === 'OPERATIONS_MANAGER' ? 'Operations Control Tower'
      : session?.role === 'ADMIN' ? 'Administration Console' : 'Fulvoryn Storefront';
  return <>
    <section className="hero"><div className="hero-copy">
      <h1>{title}</h1><p>Every Order. The Optimal Route.</p>
    </div><ShoppingBag className="hero-network" size={72} strokeWidth={0.9} /></section>
    <main id="main-content" tabIndex={-1} className="commerce-workspace">
      {!session ? <>{product ? <ProductDetails sku={product} request={request} back={() => navigate('')} /> : <Catalog navigate={navigate} />}<SignIn onSession={setSession} /></> : <>
        <div className="session"><span>{session.email}</span><button className="icon" disabled={logout.isPending} onClick={() => logout.mutate(session)}>Sign out</button>
          {logout.error && <p className="error" role="alert">{logout.error.message}</p>}</div>
        {session.role === 'CUSTOMER' && <CustomerShop session={session} product={product} navigate={navigate} />}
        {session.role === 'WAREHOUSE_MANAGER' && <><Warehouse token={session.token} /><WarehouseInventory token={session.token} request={request} /><WarehouseReturns token={session.token} request={request} /></>}
        {session.role === 'OPERATIONS_MANAGER' && <Operations token={session.token} />}
        {session.role === 'ADMIN' && <><Administration token={session.token} request={request} /><AdminReturns token={session.token} request={request} /><PolicyAdministration token={session.token} request={request} /><AdministrationDirectory token={session.token} request={request} /><CommerceMetrics role="admin" token={session.token} request={request} /><DeadLetters token={session.token} request={request} /></>}
      </>}
    </main>
  </>;
}
