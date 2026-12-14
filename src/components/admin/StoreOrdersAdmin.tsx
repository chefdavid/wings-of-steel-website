import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';

// Store orders, read-only. Printify prints and ships by itself, so there is
// nothing to mark here; this shows the money and whether each order reached
// Printify. store_orders is not readable from the browser (row-level security
// with no public policy), so the list comes from a Netlify function.

export interface StoreOrder {
  id: string;
  created_at: string;
  status: string; // pending | fulfilled | failed
  customer_email: string;
  shipping_address: { first_name?: string; last_name?: string; city?: string; region?: string } | null;
  line_items: { title?: string; variant_title?: string; quantity?: number }[] | null;
  subtotal_cents: number;
  shipping_cents: number;
  tax_cents: number;
  donation_amount_cents: number;
  fee_cover_cents: number;
  total_cents: number;
  printify_order_id: string | null;
  error_message: string | null;
}

export const STORE_ORDERS_ENDPOINT = '/.netlify/functions/admin-store-orders';

const money = (cents: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format((cents || 0) / 100);

// "fulfilled" in the database means the order was accepted by Printify.
const STATUS: Record<string, { label: string; className: string }> = {
  fulfilled: { label: 'Sent to Printify', className: 'bg-green-100 text-green-800' },
  pending: { label: 'Not paid yet', className: 'bg-yellow-100 text-yellow-800' },
  failed: { label: 'Problem', className: 'bg-red-100 text-red-800' },
};

const StoreOrdersAdmin = () => {
  const [orders, setOrders] = useState<StoreOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(STORE_ORDERS_ENDPOINT);
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.orders) {
        throw new Error(result?.error || 'Server error');
      }
      setOrders(result.orders);
    } catch {
      setError('Could not load the store orders. Try again in a minute.');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const paid = orders.filter((o) => o.status === 'fulfilled');
  const storeMoney = paid.reduce((sum, o) => sum + o.total_cents, 0);
  const donationMoney = paid.reduce((sum, o) => sum + o.donation_amount_cents, 0);
  const problems = orders.filter((o) => o.status === 'failed').length;

  return (
    <div className="space-y-4 text-gray-900">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-gray-600">
          Printify prints and ships these automatically. Nothing to do here but check the money.
        </p>
        <button
          onClick={load}
          disabled={loading}
          className="flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 hover:bg-gray-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">{error}</div>}

      {!error && !loading && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-lg bg-white p-4 shadow">
            <p className="text-sm text-gray-600">Store sales (sent to Printify)</p>
            <p className="text-2xl font-bold text-gray-900">{money(storeMoney)}</p>
            <p className="text-xs text-gray-500">{paid.length} orders, includes donation add-ons</p>
          </div>
          <div className="rounded-lg bg-white p-4 shadow">
            <p className="text-sm text-gray-600">Donation add-ons</p>
            <p className="text-2xl font-bold text-gray-900">{money(donationMoney)}</p>
          </div>
          <div className="rounded-lg bg-white p-4 shadow">
            <p className="text-sm text-gray-600">Orders with a problem</p>
            <p className={`text-2xl font-bold ${problems ? 'text-red-700' : 'text-gray-900'}`}>{problems}</p>
          </div>
        </div>
      )}

      {loading && !error && <p className="text-gray-600">Loading orders...</p>}

      {!loading && !error && orders.length === 0 && (
        <div className="rounded-lg bg-white p-6 text-gray-600 shadow">No store orders yet.</div>
      )}

      {!loading && !error && orders.length > 0 && (
        <div className="overflow-x-auto rounded-lg bg-white shadow">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-gray-200 bg-gray-50 text-gray-700">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Items</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Printify order</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-gray-900">
              {orders.map((o) => {
                const status = STATUS[o.status] || { label: o.status, className: 'bg-gray-100 text-gray-800' };
                const name = [o.shipping_address?.first_name, o.shipping_address?.last_name].filter(Boolean).join(' ');
                return (
                  <tr key={o.id} className="align-top">
                    <td className="whitespace-nowrap px-4 py-3">{new Date(o.created_at).toLocaleDateString()}</td>
                    <td className="px-4 py-3">
                      <div>{name || 'Unknown'}</div>
                      <div className="text-xs text-gray-600">{o.customer_email}</div>
                    </td>
                    <td className="px-4 py-3">
                      {(o.line_items || []).map((item, i) => (
                        <div key={i}>
                          {item.quantity ?? 1} x {item.title || 'Item'}
                          {item.variant_title ? ` (${item.variant_title})` : ''}
                        </div>
                      ))}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <div className="font-semibold">{money(o.total_cents)}</div>
                      {o.donation_amount_cents > 0 && (
                        <div className="text-xs text-gray-600">incl. {money(o.donation_amount_cents)} donation</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2 py-1 text-xs font-semibold ${status.className}`}>
                        {status.label}
                      </span>
                      {o.error_message && <div className="mt-1 max-w-xs text-xs text-red-700">{o.error_message}</div>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-gray-700">
                      {o.printify_order_id || '-'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default StoreOrdersAdmin;
