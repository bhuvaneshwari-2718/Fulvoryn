import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

type Api = <T>(path: string, token?: string, method?: string, body?: unknown) => Promise<T>;
type Account = { id: number; email: string; role: string; enabled: boolean };
type Product = { sku: string; name: string; category: string; description: string; price: number; enabled: boolean };
type Warehouse = { id: number; city: string; capacity: number; shipping: number; online: boolean };
type Audit = { resource: string; identifier: string; summary: string; email: string; at: string };
type Mode = 'accounts' | 'products' | 'warehouses' | 'audit';
type Resource = Account | Product | Warehouse | Audit;

export function AdministrationDirectory({ token, request }: { token: string; request: Api }) {
  const client = useQueryClient();
  const [mode, setMode] = useState<Mode>('accounts');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Account | Product | Warehouse | 'new'>();
  const [saved, setSaved] = useState(false);
  const endpoint = 'admin/directory/' + mode;
  const query = useQuery({
    queryKey: ['admin-directory', token, mode, search],
    queryFn: () => request<Resource[]>(endpoint + '?' + new URLSearchParams({ search }), token),
  });
  const update = useMutation({
    mutationFn: (form: FormData) => {
      if (editing === 'new' || (editing && 'sku' in editing)) {
        const product = { name: form.get('name'), category: form.get('category'), description: form.get('description'),
          price: Number(form.get('price')), enabled: form.has('enabled') };
        return editing === 'new'
          ? request<void>(endpoint, token, 'POST', { sku: form.get('sku'), product })
          : request<void>(endpoint + '/' + editing.sku, token, 'PUT', product);
      }
      if (editing && 'email' in editing) {
        return request<void>(endpoint + '/' + editing.id, token, 'PUT', { role: form.get('role'), enabled: form.has('enabled') });
      }
      if (editing) return request<void>(endpoint + '/' + editing.id, token, 'PUT', {
        capacity: Number(form.get('capacity')), shipping: Number(form.get('shipping')), online: form.has('online'),
      });
      throw new Error('Choose a record to edit.');
    },
    onSuccess: () => {
      setEditing(undefined);
      setSaved(true);
      void client.invalidateQueries({ queryKey: ['admin-directory', token] });
    },
  });
  function edit(value: Account | Product | Warehouse | 'new') {
    update.reset();
    setSaved(false);
    setEditing(value);
  }
  const product = editing && editing !== 'new' && 'sku' in editing ? editing : undefined;
  return <section className="results ops-panel">
    <h2>Manage users, products and warehouses</h2>
    <label>Directory<select value={mode} disabled={update.isPending} onChange={event => {
      setMode(event.target.value as Mode); setSearch(''); setEditing(undefined); setSaved(false); update.reset();
    }}>
      <option value="accounts">Users</option><option value="products">Products</option>
      <option value="warehouses">Warehouses</option><option value="audit">Changes</option>
    </select></label>
    {(mode === 'accounts' || mode === 'products') && <label>Filter directory<input value={search} maxLength={80}
      onChange={event => setSearch(event.target.value)} /></label>}
    {mode === 'products' && <button className="icon" disabled={update.isPending} onClick={() => edit('new')}>Create a product</button>}
    {saved && <p role="status">Directory change saved.</p>}
    {(query.error || update.error) && <p role="alert" className="error">{(query.error || update.error)?.message}</p>}
    {query.isPending && <p role="status">Loading directory…</p>}
    {query.data?.length === 0 && <p>No directory records found.</p>}
    <div className="directory-list">
      {query.data?.map((row,index) => {
        if ('summary' in row) return <article key={index} className="task"><div><strong>{row.resource} · {row.identifier}</strong>
          <p>{row.summary} · {row.email} · {new Date(row.at).toLocaleString()}</p></div></article>;
        const name = 'sku' in row ? row.name : 'city' in row ? row.city : row.email;
        const description = 'sku' in row ? row.sku + ' · ' + (row.enabled ? 'Listed' : 'Hidden')
          : 'city' in row ? row.capacity + ' processing capacity · ' + (row.online ? 'Online' : 'Offline')
            : row.role + ' · ' + (row.enabled ? 'Enabled' : 'Disabled');
        return <article key={index} className="task"><div><strong>{name}</strong><p>{description}</p></div>
          {(!('role' in row) || row.role !== 'ADMIN') && <button className="icon" disabled={update.isPending}
            onClick={() => edit(row)}>Edit {name}</button>}</article>;
      })}
    </div>
    {editing && <form className="account-form" key={editing === 'new' ? 'new' : 'sku' in editing ? editing.sku : editing.id}
      onSubmit={event => { event.preventDefault(); update.mutate(new FormData(event.currentTarget)); }}>
      <h3>{editing === 'new' ? 'New product' : 'Edit directory record'}</h3>
      {(product || editing === 'new') && <>
        {editing === 'new' && <label>SKU<input name="sku" required pattern="[A-Z0-9][A-Z0-9\x2D]{0,31}" maxLength={32} /></label>}
        <label>Product name<input name="name" required defaultValue={product?.name} maxLength={100} /></label>
        <label>Product category<input name="category" required defaultValue={product?.category} maxLength={50} /></label>
        <label>Description<input name="description" required defaultValue={product?.description} maxLength={500} /></label>
        <label>Price (₹)<input name="price" type="number" required step="0.01" min={0.01} defaultValue={product?.price} /></label>
        <label className="field-row">Visible in catalog<input name="enabled" type="checkbox" defaultChecked={product?.enabled ?? true} /></label>
      </>}
      {editing !== 'new' && 'role' in editing && <>
        <label>Account role<select name="role" defaultValue={editing.role}>
          <option>CUSTOMER</option><option>WAREHOUSE_MANAGER</option><option>OPERATIONS_MANAGER</option>
        </select></label>
        <label className="field-row">Account enabled<input name="enabled" type="checkbox" defaultChecked={editing.enabled} /></label>
        <p>Saving revokes active login sessions for this account.</p>
      </>}
      {editing !== 'new' && 'city' in editing && <>
        <label>Warehouse capacity<input required name="capacity" type="number" min={0} max={100000} defaultValue={editing.capacity} /></label>
        <label>Base shipping (₹)<input required name="shipping" type="number" min={0} step="0.01" defaultValue={editing.shipping} /></label>
        <label className="field-row">Warehouse online<input name="online" type="checkbox" defaultChecked={editing.online} /></label>
      </>}
      <div className="actions"><button className="primary" disabled={update.isPending}>Save directory change</button>
        <button className="icon" type="button" disabled={update.isPending} onClick={() => setEditing(undefined)}>Cancel edit</button></div>
    </form>}
    {editing && editing !== 'new' && 'role' in editing && editing.role === 'WAREHOUSE_MANAGER' &&
      <WarehouseAssignments account={editing} token={token} request={request} />}

  </section>;
}

function WarehouseAssignments({ account, token, request }: { account: Account; token: string; request: Api }) {
  const client = useQueryClient();
  const route = `admin/directory/accounts/${account.id}/warehouses`;
  const key = ['warehouse-assignments', token, account.id];
  const assignments = useQuery({ queryKey: key, queryFn: () => request<number[]>(route, token) });
  const hubs = useQuery({ queryKey: ['assignment-hubs', token], queryFn: () => request<Warehouse[]>('admin/directory/warehouses', token) });
  const save = useMutation({
    mutationFn: (warehouseIds: number[]) => request<number[]>(route, token, 'PUT', { warehouseIds }),
    onSuccess: values => client.setQueryData(key, values),
  });
  return <section>
    <h3>Warehouse access for {account.email}</h3>
    {(assignments.error || hubs.error || save.error) && <p role="alert" className="error">{(assignments.error || hubs.error || save.error)?.message}</p>}
    {assignments.data && hubs.data && <form className="account-form" key={assignments.data.join(',')} onSubmit={event => {
      event.preventDefault();
      save.mutate(new FormData(event.currentTarget).getAll('warehouse').map(Number));
    }}>
      <fieldset><legend>Assigned warehouses</legend>
        {hubs.data.map(hub => <label className="field-row" key={hub.id}>{hub.city}
          <input name="warehouse" type="checkbox" value={hub.id} defaultChecked={assignments.data?.includes(hub.id)} />
        </label>)}
      </fieldset>
      <button className="icon" disabled={save.isPending}>Save warehouse access</button>
      {save.isSuccess && <p role="status">Warehouse access saved.</p>}
    </form>}
  </section>;
}
