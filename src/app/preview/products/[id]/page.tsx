import { notFound, redirect } from 'next/navigation';
import { Metadata } from 'next';
import Link from 'next/link';
import { Eye, ArrowLeft } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { getAuthenticatedUser } from '@/lib/auth';
import { getDetailedProductForPreview } from '@/lib/catalog';
import ProductDetailView from '@/app/products/[slug]/product-detail-view';

export const dynamic = 'force-dynamic';

// A preview is private: keep it out of search engines.
export const metadata: Metadata = { title: 'Listing preview | Vyntra', robots: { index: false, follow: false } };

const STATUS_NOTE: Record<string, string> = {
  NOT_SUBMITTED: 'Draft: not sent for review yet.',
  PENDING: 'In review: Vyntra has not approved it yet.',
  REJECTED: 'Not approved: change what the review note asks for, then send it again.',
  APPROVED: 'Approved.',
};

/**
 * How a listing will look to shoppers, before it is live. Only the seller who owns it and admins can open it.
 */
export default async function ListingPreviewPage({ params }: { params: { id: string } }) {
  const auth = await getAuthenticatedUser();
  if (!auth) redirect(`/login?redirect=${encodeURIComponent(`/preview/products/${params.id}`)}`);

  const row = await prisma.product.findUnique({
    where: { id: params.id },
    select: { id: true, vendorId: true, isPublished: true, reviewStatus: true },
  });
  const isAdmin = auth.role === 'ADMIN' || auth.role === 'SUPER_ADMIN';
  const owns = Boolean(row && auth.dbUser.vendorProfile?.id === row.vendorId);
  // Same answer for "does not exist" and "not yours", so ids can't be probed.
  if (!row || (!isAdmin && !owns)) notFound();

  const product = await getDetailedProductForPreview(row.id);
  if (!product) notFound();

  const status = row.isPublished ? 'Live: shoppers can already see and buy it.' : STATUS_NOTE[row.reviewStatus] || '';
  const back = isAdmin && !owns ? '/admin/products' : `/vendor/products/${row.id}/edit`;

  return (
    <>
      <div className="sticky top-[var(--header-h,108px)] z-30 border-b border-amber-300 bg-amber-50">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm text-amber-950 sm:px-6">
          <p className="flex items-center gap-2">
            <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <strong>Preview.</strong> This is how shoppers will see this listing. Only you{isAdmin && !owns ? ' and the seller' : ''} and Vyntra admins can
              open this page. {status}
            </span>
          </p>
          <Link href={back} className="inline-flex items-center gap-1 font-semibold text-[#6A35A8] hover:underline">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {back.endsWith('/edit') ? 'Back to editing' : 'Back to products'}
          </Link>
        </div>
      </div>
      <ProductDetailView product={product} preview />
    </>
  );
}
