/**
 * Price calculation: add-ons and coupons. The server computes every price; amounts sent by the
 * browser are never trusted.
 *
 * Race categories (distance, title, fee, minimum age, capacity, open/closed) are NOT defined here:
 * they live in the race_categories table, managed by staff in the admin console. Callers load the
 * category from the database and pass it to quoteCategory().
 */
export interface RaceCategory {
  distance: string;
  title: string;
  fee: number;
  minAge: number;
}

export interface Addon {
  id: string;
  title: string;
  price: number;
}

export const ADDONS: Addon[] = [
  { id: 'hoodie', title: 'Official Rajgir Marathon Finisher Hoodie', price: 899 },
  { id: 'transit_patna', title: 'Patna Junction AC Shuttle (Round-Trip)', price: 350 },
  { id: 'transit_gaya', title: 'Gaya Airport/Jn. AC Shuttle (Round-Trip)', price: 300 },
  { id: 'pasta_party', title: 'Carb-Load Pasta Dinner Buffet (Race Eve)', price: 450 },
];

export interface PriceQuote {
  category: RaceCategory;
  addons: Addon[];
  gross: number;
  discount: number;
  net: number;
  coupon: string | null;
}

export function quoteCategory(category: RaceCategory, addonIds: string[] = [], couponInput?: string): PriceQuote {
  const addons = [...new Set(addonIds)]
    .map((id) => ADDONS.find((a) => a.id === id))
    .filter((a): a is Addon => Boolean(a));

  const gross = category.fee + addons.reduce((sum, a) => sum + a.price, 0);

  const coupon = (couponInput ?? '').trim().toUpperCase();
  let discount = 0;
  if (coupon === 'RAJGIR100') discount = Math.round(gross * 0.1);
  else if (coupon === 'EARLYBIRD') discount = 200;

  return {
    category,
    addons,
    gross,
    discount,
    net: Math.max(1, gross - discount),
    coupon: discount > 0 ? coupon : null,
  };
}
