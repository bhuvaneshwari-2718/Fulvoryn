import { useState, type FormEvent, type MouseEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

export type Product = { sku: string; name: string; category: string; description: string; price: number };
export type Address = { id: string; label: string; city: string; address: string };
type Profile = { email: string; displayName: string };
type Variant = { sku: string; label: string; price: number; available: number };
type Detail = Product & { family: string; variants: Variant[] };
type Api = <T>(path: string, token?: string, method?: string, body?: unknown) => Promise<T>;
import { CatalogPhoto } from "./catalog-photo";
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

export function ProductLink({ sku, navigate, children }: {
  sku: string; navigate: (sku: string) => void; children: React.ReactNode;
}) {
  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(sku);
  }
  return <a href={`/store/products/${encodeURIComponent(sku)}`} onClick={onClick}>{children}</a>;
}

export function ProductDetails({ sku, request, add, back }: {
  sku: string; request: Api; add?: (product: Product) => void; back: () => void;
}) {
  const result = useQuery({
    queryKey: ['product', sku],
    queryFn: () => request<Detail>('catalog/' + encodeURIComponent(sku)),
  });
  return <section className="results product-detail">
    <button className="icon" onClick={back}>Back to catalog</button>
    {result.isPending && <p role="status">Loading product…</p>}
    {result.error && <p className="error" role="alert">{result.error.message}</p>}
    {result.data && <ProductOptions key={sku} detail={result.data} add={add} />}
  </section>;
}

function ProductOptions({ detail, add }: { detail: Detail; add?: (product: Product) => void }) {
  const [sku, setSku] = useState(detail.sku);
  const option = detail.variants.find(variant => variant.sku === sku);
  return <>
    <h2>{detail.name}</h2>
    <CatalogPhoto sku={sku} name={option?.label === "Original" ? detail.name : detail.name + " · " + (option?.label || "")} />
    <p className="muted">{detail.category}</p>
    <p>{detail.description}</p>
    <label>Variant<select value={sku} onChange={event => setSku(event.target.value)}>
      {detail.variants.map(variant => <option key={variant.sku} value={variant.sku}>{variant.label}</option>)}
    </select></label>
    {option && <>
      <p><strong>{money.format(option.price)}</strong> · {option.available} units across the network</p>
      {add && <button className="primary" disabled={!option.available} onClick={() => add({ ...detail, sku, price: option.price })}>
        Add selected variant to cart
      </button>}
    </>}
  </>;
}

export function CustomerSettings({ token, request, cities }: { token: string; request: Api; cities: string[] }) {
  const client = useQueryClient();
  const [editing, setEditing] = useState<Address>();
  const profile = useQuery({ queryKey: ['profile', token], queryFn: () => request<Profile>('shop/profile', token) });
  const addresses = useQuery({ queryKey: ['addresses', token], queryFn: () => request<Address[]>('shop/addresses', token) });
  const updateProfile = useMutation({
    mutationFn: (displayName: string) => request<Profile>('shop/profile', token, 'PUT', { displayName }),
    onSuccess: value => client.setQueryData(['profile', token], value),
  });
  const updateAddress = useMutation({
    mutationFn: (form: FormData) => request<Address>(
      'shop/addresses' + (editing ? '/' + editing.id : ''), token, editing ? 'PUT' : 'POST',
      { label: form.get('label'), city: form.get('city'), address: form.get('address') },
    ),
    onSuccess: () => {
      setEditing(undefined);
      void client.invalidateQueries({ queryKey: ['addresses', token] });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => request<void>('shop/addresses/' + id, token, 'DELETE'),
    onSuccess: (_, id) => {
      if (editing?.id === id) setEditing(undefined);
      void client.invalidateQueries({ queryKey: ['addresses', token] });
    },
  });
  function saveAddress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    updateAddress.mutate(new FormData(form), { onSuccess: () => form.reset() });
  }
  const error = profile.error || addresses.error || updateProfile.error || updateAddress.error || remove.error;
  return <section className="results customer-settings">
    <h2>Customer profile</h2>
    {error && <p className="error" role="alert">{error.message}</p>}
    {profile.data && <form className="account-form" onSubmit={event => {
      event.preventDefault();
      updateProfile.mutate(String(new FormData(event.currentTarget).get('displayName')));
    }}>
      <p>{profile.data.email}</p>
      <label>Display name<input name="displayName" defaultValue={profile.data.displayName} maxLength={80} required /></label>
      <button className="icon" disabled={updateProfile.isPending}>Save profile</button>
      {updateProfile.isSuccess && <p role="status">Profile saved.</p>}
    </form>}
    <h3>Saved addresses</h3>
    {!addresses.data?.length && <p>No saved addresses.</p>}
    {addresses.data?.map(address => <article className="task" key={address.id}>
      <div><strong>{address.label}</strong><p>{address.address} · {address.city}</p></div>
      <div className="actions">
        <button className="icon" disabled={updateAddress.isPending || remove.isPending} onClick={() => setEditing(address)}>Edit {address.label}</button>
        <button className="icon" disabled={updateAddress.isPending || remove.isPending} onClick={() => remove.mutate(address.id)}>Remove {address.label}</button>
      </div>
    </article>)}
    <form className="account-form" key={editing?.id || 'new'} onSubmit={saveAddress}>
      <h3>{editing ? 'Edit address' : 'Add an address'}</h3>
      <label>Address label<input name="label" defaultValue={editing?.label} maxLength={40} required /></label>
      <label>Saved destination<select name="city" defaultValue={editing?.city} required>
        {cities.map(city => <option key={city}>{city}</option>)}
      </select></label>
      <label>Street address<input name="address" defaultValue={editing?.address} maxLength={255} required /></label>
      <div className="actions">
        <button className="primary" disabled={!cities.length || updateAddress.isPending}>{editing ? 'Update address' : 'Save address'}</button>
        {editing && <button className="icon" type="button" onClick={() => setEditing(undefined)}>Cancel edit</button>}
      </div>
    </form>
  </section>;
}
