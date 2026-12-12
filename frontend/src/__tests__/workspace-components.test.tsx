import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { CatalogPhoto } from '../catalog-photo';
import { CustomerReturns, WarehouseReturns } from '../returns';
import { CommerceMetrics } from '../event-operations';

afterEach(cleanup);

const item = {
  id: 'return-1', orderId: 'order-1', sku: 'FIELD-01', quantity: 1, reason: 'Wrong size',
  refundAmount: 2390, status: 'REQUESTED', warehouse: 'Mumbai', trackingReference: null as string | null,
  disposition: null as string | null, inspectionNote: null as string | null,
};
const withClient = (element: React.ReactNode) => render(<QueryClientProvider
  client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{element}</QueryClientProvider>);

test('catalog photos expose the selected SKU image with an accessible product name', () => {
  render(<CatalogPhoto sku="FIELD-02" name="Graphite field backpack" />);
  expect(screen.getByRole('img',{name:'Graphite field backpack'}).style.backgroundImage).toContain('/catalog/variants.webp');
});

test('customer can submit return tracking and see the stored parcel reference', async () => {
  let returned = item;
  const mocked = vi.fn(async (path: string, _token?: string, method?: string, body?: unknown) => {
    if (method === 'PUT' && path.endsWith('/dispatch')) {
      returned = { ...item, trackingReference: (body as { trackingReference: string }).trackingReference } as typeof item;
      return returned;
    }
    return { lines: [], returns: [returned] };
  });
  const request = <T,>(...args: Parameters<typeof mocked>) => mocked(...args) as Promise<T>;
  withClient(<CustomerReturns order="order-1" token="test" request={request} />);
  fireEvent.change(await screen.findByRole('textbox',{name:'Return tracking reference'}), {target:{value:'PARCEL-42'}});
  fireEvent.click(screen.getByRole('button',{name:'Mark return dispatched'}));
  await screen.findByText('Tracking PARCEL-42');
  expect(mocked).toHaveBeenCalledWith('shop/orders/order-1/returns/return-1/dispatch','test','PUT',{trackingReference:'PARCEL-42'});
  expect(screen.queryByRole('button',{name:'Mark return dispatched'})).toBeNull();
});

test('warehouse inspection sends the chosen disposition and removes the resolved form', async () => {
  let rows = [{ ...item, status:'REFUNDED' }];
  const mocked = vi.fn(async (_path: string, _token?: string, method?: string, body?: unknown) => {
    if (method === 'PUT') {
      rows = [{ ...rows[0], disposition:'WRITE_OFF', inspectionNote:'Damaged seams' }] as typeof rows;
      expect(body).toEqual({disposition:'WRITE_OFF',note:'Damaged seams'});
      return rows[0];
    }
    return rows;
  });
  const request = <T,>(...args: Parameters<typeof mocked>) => mocked(...args) as Promise<T>;
  withClient(<WarehouseReturns token="test" request={request} />);
  fireEvent.change(await screen.findByRole('combobox',{name:'Disposition'}), {target:{value:'WRITE_OFF'}});
  fireEvent.change(screen.getByRole('textbox',{name:'Inspection note'}), {target:{value:'Damaged seams'}});
  fireEvent.click(screen.getByRole('button',{name:'Record inspection'}));
  await screen.findByText('WRITE OFF · Damaged seams');
  expect(screen.queryByRole('button',{name:'Record inspection'})).toBeNull();
});

test('analytics displays measured deliveries and never substitutes a percentage for a zero denominator', async () => {
  const mocked = vi.fn(async () => ({pendingPayments:0,activeShipments:0,lowStockItems:0,captured:0,
    refunded:0,deliveriesMeasured:0,deliveriesOnTime:0}));
  const request = <T,>() => mocked() as Promise<T>;
  withClient(<CommerceMetrics role="operations" token="test" request={request} />);
  await waitFor(() => expect(screen.getByText('0 / 0')).toBeTruthy());
});
