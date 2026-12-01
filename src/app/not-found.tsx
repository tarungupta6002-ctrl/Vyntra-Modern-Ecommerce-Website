import type { Metadata } from 'next';
import { NotFoundView } from '@/components/layout/not-found-view';

export const metadata: Metadata = {
  title: 'Page not found | Vyntra',
  robots: { index: false },
};

export default function NotFound() {
  return (
    <NotFoundView
      title="We couldn't find that page"
      message="The link may be old or have a typo. Search for what you need, or start from one of the departments below."
    />
  );
}
