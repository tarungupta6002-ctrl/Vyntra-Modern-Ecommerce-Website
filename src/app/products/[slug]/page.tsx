import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import { getDetailedProductBySlug } from '@/lib/catalog';
import { prisma } from '@/lib/prisma';
import ProductDetailView from './product-detail-view';

interface PageProps {
  params: {
    slug: string;
  };
}

export const dynamicParams = true;
export const revalidate = 300;

// Pre-render every published listing; new ones render on first visit (dynamicParams).
export async function generateStaticParams() {
  try {
    const dbProducts = await prisma.product.findMany({
      where: { isPublished: true, vendor: { status: 'APPROVED' } },
      select: { slug: true },
    });
    return dbProducts.map((p) => ({ slug: p.slug }));
  } catch {
    return []; // database unreachable at build time: pages render on demand instead
  }
}

// Dynamic SEO metadata based on current product
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { product } = await getDetailedProductBySlug(params.slug);

  if (!product) {
    return {
      title: 'Product Not Found | Vyntra',
      description: 'The requested product could not be found on Vyntra.',
    };
  }

  return {
    title: `${product.title} | Vyntra`,
    description: product.subtitle || product.description?.slice(0, 160) || undefined,
    openGraph: {
      title: `${product.title} - ${product.brand} | Vyntra`,
      description: product.subtitle || product.description?.slice(0, 160) || undefined,
      images: product.images[0]?.src ? [{ url: product.images[0].src }] : [],
    },
  };
}

// Dynamic Product Detail Page
export default async function ProductDetailPage({ params }: PageProps) {
  const { product } = await getDetailedProductBySlug(params.slug);

  if (!product) {
    notFound();
  }

  return <ProductDetailView product={product} />;
}
