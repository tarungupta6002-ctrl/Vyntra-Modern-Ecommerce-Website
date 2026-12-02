/**
 * Legal, tax and package details of a listing.
 *
 * Legal: Indian rules for goods sold online (Legal Metrology (Packaged Commodities) Rules and the
 * Consumer Protection (E-Commerce) Rules) expect the listing to show the generic name, net quantity,
 * country of origin and who made / packed / imported it. Tax: HSN code and GST rate for invoices.
 * Package: weight and size, for courier charges. Required before a listing is sent for review.
 */

/**
 * GST rates offered in the seller form. Since the September 2025 GST changes most goods are 5% or 18%,
 * with 40% for a few luxury / sin goods; 0.25% and 3% are for rough diamonds and precious metals.
 * 12% and 28% are kept as "older rates" until a CA confirms nothing on Vyntra still uses them.
 */
export const GST_RATES_CURRENT = [0, 0.25, 3, 5, 18, 40] as const;
export const GST_RATES_OLDER = [12, 28] as const;
export const GST_RATES = [...GST_RATES_CURRENT, ...GST_RATES_OLDER] as const;

export const COMMON_COUNTRIES = [
  'India',
  'China',
  'Vietnam',
  'Taiwan',
  'South Korea',
  'Japan',
  'Thailand',
  'Indonesia',
  'Malaysia',
  'Bangladesh',
  'United States',
  'Germany',
  'Italy',
];

/**
 * Common HSN heading for a category, as a starting point for sellers (the exact code depends on the
 * product; the seller's purchase bill or CA is the source of truth). Fashion is left out on purpose:
 * its HSN depends on the fabric and whether it is knitted.
 */
const HSN_BY_CATEGORY: Record<string, { code: string; label: string }> = {
  laptops: { code: '8471', label: 'laptops' },
  'tablets-ipads': { code: '8471', label: 'tablets' },
  mobiles: { code: '8517', label: 'mobile phones' },
  smartphones: { code: '8517', label: 'mobile phones' },
  'smartwatches-wearables': { code: '8517', label: 'smartwatches' },
  'audio-headphones': { code: '8518', label: 'headphones and speakers' },
  'cameras-photography': { code: '8525', label: 'digital cameras' },
  televisions: { code: '8528', label: 'TVs' },
  'air-coolers': { code: '8479', label: 'air coolers' },
  'air-conditioners': { code: '8415', label: 'air conditioners' },
  refrigerators: { code: '8418', label: 'refrigerators' },
  'clothes-dryers': { code: '8451', label: 'clothes dryers' },
  'washing-machines': { code: '8450', label: 'washing machines' },
  dishwashers: { code: '8422', label: 'dishwashers' },
  'kitchen-chimneys': { code: '8414', label: 'kitchen chimneys' },
  'mixer-grinders': { code: '8509', label: 'mixer grinders' },
  'juicers-hand-blenders': { code: '8509', label: 'juicers and blenders' },
  'wet-grinders': { code: '8509', label: 'wet grinders' },
  'microwave-ovens': { code: '8516', label: 'microwaves and OTGs' },
  'induction-cooktops': { code: '8516', label: 'induction cooktops' },
  'air-fryers': { code: '8516', label: 'air fryers' },
  'electric-kettles': { code: '8516', label: 'electric kettles' },
  'toasters-sandwich-makers': { code: '8516', label: 'toasters and sandwich makers' },
  'rice-cookers': { code: '8516', label: 'rice cookers' },
  'coffee-makers': { code: '8516', label: 'coffee makers' },
  'water-geysers': { code: '8516', label: 'geysers' },
  'room-heaters': { code: '8516', label: 'room heaters' },
  'steamers-irons': { code: '8516', label: 'irons and steamers' },
  'water-purifiers': { code: '8421', label: 'water purifiers' },
  'air-purifiers': { code: '8421', label: 'air purifiers' },
  'vacuum-cleaners': { code: '8508', label: 'vacuum cleaners' },
  fans: { code: '8414', label: 'fans' },
  'home-inverters': { code: '8504', label: 'inverters' },
  'voltage-stabilizers': { code: '8504', label: 'voltage stabilizers' },
  'inverter-batteries': { code: '8507', label: 'inverter batteries' },
  books: { code: '4901', label: 'printed books' },
};

/** Suggested HSN for a category path (root → leaf); the most specific match wins. */
export function hsnSuggestionFor(categorySlugs: string[]): { code: string; label: string } | null {
  for (let i = categorySlugs.length - 1; i >= 0; i--) {
    const hit = HSN_BY_CATEGORY[categorySlugs[i]];
    if (hit) return hit;
  }
  return null;
}

export interface ComplianceInput {
  genericName: string | null;
  netQuantity: string | null;
  countryOfOrigin: string | null;
  manufacturerDetails: string | null;
  packerDetails: string | null;
  importerDetails: string | null;
  hsnCode: string | null;
  gstRatePercent: number | null;
  packageWeightGrams: number | null;
  packageLengthCm: number | null;
  packageWidthCm: number | null;
  packageHeightCm: number | null;
  /** Working days the seller needs to ship after an order; null = the standard. */
  dispatchDays: number | null;
}

const text = (v: unknown, max: number) => {
  const t = typeof v === 'string' ? v.trim().replace(/[ \t]+/g, ' ') : '';
  return t ? t.slice(0, max) : null;
};
const num = (v: unknown) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
};

/**
 * Cleans the fields from a request. `submitting` = the listing is being sent for review (or published),
 * which needs the legal, tax and weight fields filled in. Returns the first problem as `error`.
 */
export function parseCompliance(body: any, submitting: boolean): { data: ComplianceInput; error?: string } {
  const data: ComplianceInput = {
    genericName: text(body?.genericName, 80),
    netQuantity: text(body?.netQuantity, 40),
    countryOfOrigin: text(body?.countryOfOrigin, 60),
    manufacturerDetails: text(body?.manufacturerDetails, 400),
    packerDetails: text(body?.packerDetails, 400),
    importerDetails: text(body?.importerDetails, 400),
    hsnCode: text(body?.hsnCode, 8)?.replace(/\s/g, '') ?? null,
    gstRatePercent: num(body?.gstRatePercent),
    packageWeightGrams: num(body?.packageWeightGrams),
    packageLengthCm: num(body?.packageLengthCm),
    packageWidthCm: num(body?.packageWidthCm),
    packageHeightCm: num(body?.packageHeightCm),
    dispatchDays: num(body?.dispatchDays),
  };

  // Format checks apply whenever a value is given.
  if (data.hsnCode && !/^\d{4}(\d{2}){0,2}$/.test(data.hsnCode)) {
    return { data, error: 'HSN code should be 4, 6 or 8 digits, for example 8471 for laptops.' };
  }
  if (data.gstRatePercent !== null && !GST_RATES.includes(data.gstRatePercent as (typeof GST_RATES)[number])) {
    return { data, error: 'Choose a GST rate from the list.' };
  }
  // Grams are stored whole: 84.7 g becomes 85 g.
  if (data.packageWeightGrams !== null && !Number.isNaN(data.packageWeightGrams)) {
    data.packageWeightGrams = Math.round(data.packageWeightGrams);
  }
  if (data.packageWeightGrams !== null && (Number.isNaN(data.packageWeightGrams) || data.packageWeightGrams < 1 || data.packageWeightGrams > 200000)) {
    return { data, error: 'Package weight should be a number of grams between 1 and 200000 (for example 254 for 254 g, or 2600 for 2.6 kg).' };
  }
  for (const [key, label] of [
    ['packageLengthCm', 'length'],
    ['packageWidthCm', 'width'],
    ['packageHeightCm', 'height'],
  ] as const) {
    const v = data[key];
    if (v !== null && (Number.isNaN(v) || v <= 0 || v > 1000)) {
      return { data, error: `Package ${label} should be in cm, between 1 and 1000.` };
    }
  }

  if (data.dispatchDays !== null && (!Number.isInteger(data.dispatchDays) || data.dispatchDays < 1 || data.dispatchDays > 15)) {
    return { data, error: 'Days to ship should be a whole number of working days between 1 and 15.' };
  }

  if (submitting) {
    const missing: string[] = [];
    if (!data.genericName) missing.push('generic name');
    if (!data.netQuantity) missing.push('net quantity');
    if (!data.countryOfOrigin) missing.push('country of origin');
    if (!data.manufacturerDetails || data.manufacturerDetails.length < 10) missing.push("manufacturer's name and address");
    if (data.countryOfOrigin && data.countryOfOrigin.toLowerCase() !== 'india' && !data.importerDetails) {
      missing.push("importer's name and address (for goods made outside India)");
    }
    if (!data.hsnCode) missing.push('HSN code');
    if (data.gstRatePercent === null) missing.push('GST rate');
    if (data.packageWeightGrams === null) missing.push('package weight');
    if (missing.length > 0) {
      return { data, error: `Before sending for review, add: ${missing.join(', ')}.` };
    }
  }
  return { data };
}

/**
 * GST inside a GST-inclusive amount. Same state for seller and buyer: CGST + SGST (half each);
 * different states: IGST.
 */
export function gstSplit(inclusiveAmount: number, ratePercent: number, sameState: boolean) {
  const taxable = Math.round((inclusiveAmount / (1 + ratePercent / 100)) * 100) / 100;
  const tax = Math.round((inclusiveAmount - taxable) * 100) / 100;
  if (sameState) {
    const half = Math.round((tax / 2) * 100) / 100;
    return { taxable, tax, cgst: half, sgst: Math.round((tax - half) * 100) / 100, igst: 0 };
  }
  return { taxable, tax, cgst: 0, sgst: 0, igst: tax };
}

/** Indian state names compared loosely ("Uttar Pradesh" == "uttar  pradesh"). */
export function sameIndianState(a: string | null | undefined, b: string | null | undefined): boolean {
  const norm = (s: string | null | undefined) => (s || '').toLowerCase().replace(/[^a-z]/g, '');
  return Boolean(norm(a)) && norm(a) === norm(b);
}
