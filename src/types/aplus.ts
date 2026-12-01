/**
 * ==============================================================================
 * VYNTRA AMAZON A+ CONTENT ARCHITECTURE
 * Structured models for Rich Product Description & Editorial Content
 * ==============================================================================
 */

export type APlusModuleType =
  | 'hero_banner'
  | 'image_text_split'
  | 'feature_cards_3'
  | 'feature_cards_4'
  | 'lifestyle_gallery'
  | 'craftsmanship_story'
  | 'product_highlights'
  | 'care_and_size'
  | 'brand_story'
  | 'promo_banner'
  | 'feature_carousel';

/**
 * Text the A+ builder used to pre-fill into new modules. Older listings saved it as if the
 * vendor had written it, so it is treated as empty everywhere (display and save).
 */
const APLUS_PLACEHOLDER_TEXTS = new Set(
  [
    'Highlight the key qualities, craftsmanship, and benefits of your product.',
    'Highlight a key product feature or benefit.',
    'Product Features',
    'PREMIUM QUALITY',
    'Product Description',
    'New Section Heading',
    // Quote the old builder pre-filled into every brand story
    'Committed to delivering authentic quality, enduring style, and unmatched everyday comfort.',
  ].map((t) => t.toLowerCase())
);

/** Returns the vendor's text, or '' when it is blank or builder placeholder text. */
export function cleanAplusText(value?: string | null): string {
  const text = (value || '').trim();
  if (!text) return '';
  if (APLUS_PLACEHOLDER_TEXTS.has(text.toLowerCase())) return '';
  if (/^(feature|hallmark) #\d+$/i.test(text)) return '';
  return text;
}

export interface APlusFeatureCard {
  id: string;
  /** Feature carousel: the short tab name (falls back to the title). */
  label?: string;
  title: string;
  description: string;
  imageUrl?: string;
  altText?: string;
}

export interface APlusStat {
  label: string;
  value: string;
}

export interface APlusModule {
  id: string;
  type: APlusModuleType;
  title?: string;
  subtitle?: string;
  description?: string;
  imageUrl?: string;
  secondaryImageUrl?: string;
  tertiaryImageUrl?: string;
  altText?: string;
  imagePosition?: 'left' | 'right';
  badgeText?: string;
  quote?: string;
  author?: string;
  /** Brand story: year or period the brand started, as the seller writes it (e.g. 2015). */
  since?: string;
  /** Brand story: where the brand is based (e.g. Jaipur). */
  location?: string;
  cards?: APlusFeatureCard[];
  stats?: APlusStat[];
  highlights?: string[];
  carePoints?: Array<{ title: string; desc: string }>;
  sizeChartRows?: Array<{ size: string; chest: string; waist: string; length: string }>;
}

export type APlusHeaderStyle =
  | 'maroon_luxury'
  | 'gold_heritage'
  | 'midnight_navy'
  | 'emerald_artisanal'
  | 'clean_minimal';

export interface APlusData {
  headerTitle: string; // e.g. "FROM THE BRAND" | "FROM THE MAKER" | "FROM THE ARTISAN ATELIER" | "FROM THE MANUFACTURER"
  headerSubtitle?: string;
  headerStyle: APlusHeaderStyle;
  modules: APlusModule[];
}

