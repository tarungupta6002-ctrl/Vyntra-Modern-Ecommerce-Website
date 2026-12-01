import type { Metadata } from 'next';
import { NotFoundView } from '@/components/layout/not-found-view';

export const metadata: Metadata = {
  title: 'Product not available | Vyntra',
  robots: { index: false },
};

export default function ProductNotFound() {
  return (
    <NotFoundView
      title="This product isn't available"
      message="It may have been removed, be waiting for Vyntra's review, or the link may be wrong. Search for it, or browse similar products below."
    />
  );
}
