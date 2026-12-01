/**
 * Image hosts that Next.js may optimise (resize / convert). Used by next.config.mjs and by
 * components/ui/safe-image.tsx, so the two never disagree. Photos from any other host (for example a
 * link a seller pasted) are still shown, just without optimisation.
 * A leading "*." matches any subdomain.
 */
export const OPTIMIZED_IMAGE_HOSTS = [
  'm.media-amazon.com',
  'images.unsplash.com',
  '*.supabase.co',
  'lh3.googleusercontent.com',
  '*.gstatic.com',
];
