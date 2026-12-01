import NextImage, { type ImageProps } from 'next/image';
import { OPTIMIZED_IMAGE_HOSTS } from '@/lib/image-hosts.mjs';

function hostAllowed(hostname: string): boolean {
  return OPTIMIZED_IMAGE_HOSTS.some((pattern) =>
    pattern.startsWith('*.') ? hostname.endsWith(pattern.slice(1)) && hostname.length > pattern.length - 1 : hostname === pattern
  );
}

/** True when next/image can optimise this src (local files and the configured https hosts). */
export function isOptimizableImage(src: ImageProps['src']): boolean {
  if (typeof src !== 'string') return true; // static import
  if (src.startsWith('/')) return true;
  try {
    const url = new URL(src);
    return url.protocol === 'https:' && hostAllowed(url.hostname);
  } catch {
    return false;
  }
}

/**
 * next/image that never crashes on a photo from an unknown website: those are shown as they are
 * (unoptimised) instead of throwing "hostname is not configured". Same props as next/image.
 */
export default function Image(props: ImageProps) {
  const unoptimized = props.unoptimized || !isOptimizableImage(props.src);
  // eslint-disable-next-line jsx-a11y/alt-text -- alt comes through props
  return <NextImage {...props} unoptimized={unoptimized} />;
}
