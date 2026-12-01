'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Printer } from 'lucide-react';
import { CometSpinner } from '@/components/ui/loading-spinner';
import { formatINR } from '@/lib/utils';

interface SlipData {
  orderNumber: string;
  paymentMethod: string;
  datePlaced: string;
  shipBy: string | null;
  shippingAddress: {
    fullName: string;
    phone: string;
    streetAddress: string;
    locality: string;
    city: string;
    state: string;
    postalCode: string;
  } | null;
  items: Array<{ id: string; title: string; sku: string; size: string; color: string; quantity: number; status: string }>;
  vendorTotalQuantity: number;
  slip: {
    storeName: string;
    pickup: { facilityName: string; streetAddress: string; city: string; state: string; postalCode: string; contactPhone: string } | null;
    codToCollect: number | null;
    multiSeller: boolean;
  };
}

const option = (v: string) => (v && v !== 'N/A' ? v : '');

/** Packing slip for one order: sized for 4 × 6 inch labels, prints on A4 too. */
export default function PackingSlipPage() {
  const params = useParams();
  const orderId = params?.id as string;
  const [data, setData] = useState<SlipData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/vendor/orders/${orderId}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => (j?.success ? setData(j.data) : setError(j?.error?.message || 'Could not load this order.')))
      .catch(() => setError('Could not load this order.'));
  }, [orderId]);

  if (error) return <p className="p-6 text-sm text-[#B12704]">{error}</p>;
  if (!data) {
    return (
      <p className="flex items-center gap-2 p-6 text-sm text-[#565959]">
        <CometSpinner className="h-4 w-4 text-current" decorative /> Loading…
      </p>
    );
  }

  const a = data.shippingAddress;
  const p = data.slip.pickup;
  const items = data.items.filter((i) => i.status !== 'CANCELLED');
  const isCod = data.paymentMethod === 'COD';

  return (
    <div className="space-y-4">
      <style>{`@media print { @page { size: 4in 6in; margin: 0.15in; } }`}</style>

      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/vendor/orders/${orderId}`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#6A35A8] hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to the order
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-full bg-[#3B1F5C] px-5 py-2 text-sm font-semibold text-white hover:bg-[#2C1745]"
        >
          <Printer className="h-4 w-4" /> Print packing slip
        </button>
      </div>
      <p className="text-xs text-[#565959] print:hidden">
        Sized for 4 × 6 inch shipping labels. Stick it on the package and put the courier&apos;s own label next to it.
      </p>

      {/* The slip itself: plain black on white so it prints clearly on thermal and inkjet printers */}
      <article data-print-slip className="mx-auto w-full max-w-[4in] space-y-3 rounded-lg border-2 border-black bg-white p-4 text-[12px] leading-snug text-black print:max-w-none print:rounded-none print:border-0 print:p-0">
        <div className="flex items-start justify-between gap-2 border-b-2 border-black pb-2">
          <div>
            <p className="text-[10px] font-bold uppercase">Order</p>
            <p className="text-base font-bold tabular-nums">#{data.orderNumber}</p>
            <p className="text-[10px]">Placed {data.datePlaced}</p>
          </div>
          <div className="text-right">
            {isCod ? (
              <div className="border-2 border-black px-2 py-1">
                <p className="text-[10px] font-bold">CASH ON DELIVERY</p>
                {data.slip.codToCollect !== null ? (
                  <p className="text-base font-bold tabular-nums">Collect {formatINR(data.slip.codToCollect)}</p>
                ) : (
                  <p className="text-[10px]">Amount as booked with the courier</p>
                )}
              </div>
            ) : (
              <p className="border-2 border-black px-2 py-1 text-[11px] font-bold">PREPAID · Do not collect cash</p>
            )}
          </div>
        </div>

        <div>
          <p className="text-[10px] font-bold uppercase">Deliver to</p>
          {a ? (
            <>
              <p className="text-[15px] font-bold">{a.fullName}</p>
              <p>{[a.streetAddress, a.locality].filter(Boolean).join(', ')}</p>
              <p>
                {a.city}, {a.state}
              </p>
              <p className="text-[18px] font-bold tracking-wider tabular-nums">{a.postalCode}</p>
              <p>Phone {a.phone}</p>
            </>
          ) : (
            <p>No delivery address on this order.</p>
          )}
        </div>

        <div className="border-t border-black pt-2">
          <p className="text-[10px] font-bold uppercase">From (return to)</p>
          <p className="font-bold">{data.slip.storeName}</p>
          {p ? (
            <>
              <p>
                {p.streetAddress}, {p.city}, {p.state} {p.postalCode}
              </p>
              <p>Phone {p.contactPhone}</p>
            </>
          ) : (
            <p>Add a pickup address in Seller Central.</p>
          )}
        </div>

        <div className="border-t border-black pt-2">
          <p className="text-[10px] font-bold uppercase">
            In this package ({items.reduce((n, i) => n + i.quantity, 0)} {items.reduce((n, i) => n + i.quantity, 0) === 1 ? 'item' : 'items'})
          </p>
          <table className="mt-1 w-full">
            <tbody>
              {items.map((it) => (
                <tr key={it.id} className="align-top">
                  <td className="py-0.5 pr-2 font-bold tabular-nums">{it.quantity}×</td>
                  <td className="py-0.5">
                    <span className="line-clamp-2">{it.title}</span>
                    <span className="block text-[10px] tabular-nums">
                      SKU {it.sku}
                      {[option(it.size), option(it.color)].filter(Boolean).length > 0 && ` · ${[option(it.size), option(it.color)].filter(Boolean).join(' / ')}`}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {data.slip.multiSeller && (
          <p className="border-t border-black pt-2 text-[10px]">
            This order has items from more than one seller; this package has only the items above.
          </p>
        )}
        <p className="border-t border-black pt-2 text-center text-[10px] font-bold">Sold on Vyntra</p>
      </article>
    </div>
  );
}
