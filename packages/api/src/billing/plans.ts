// ─── Kivo's plans ─────────────────────────────────────────────────────────────
// What each plan is called, costs and includes, in one place: the landing
// page's pricing, the account's billing page and checkout all read it, so
// none of them can say something the others do not.
//
// These are launch settings, not commercial constants: the price and whether
// a plan can be bought are read here (there is no free trial: trialDays is 0), and the provider's product
// ids live server-side (billing config), never in this file. A plan that is
// not `enabled` is shown as coming and cannot be bought.

export type PlanKey = "free" | "plus_monthly" | "pro_monthly" | "pro_annual";
export type BillingInterval = "month" | "year";
// What a plan entitles: the allowances of billing/accounting/rules.ts.
export type Tier = "free" | "plus" | "pro";
export type Currency = "USD" | "INR";

export interface PlanDefinition {
  key:         PlanKey;
  name:        string;
  tier:        Tier;
  // In the currency's smallest unit (cents, paise). 0 for Free. The price
  // everyone sees and pays while multi-currency is off (multiCurrencyEnabled):
  // how the production Polar products are priced until both currencies are set.
  priceMinor:  number;
  currency:    Currency;
  // The price in each currency, once multi-currency is on: INR for India,
  // USD for every other country (currencyForCountry). Allowances are the
  // same in both. Never a conversion: each is a price set on its own.
  prices:      Partial<Record<Currency, number>>;
  interval:    BillingInterval | null;
  // Free days before paying. 0 on every plan: Kivo offers no free trial.
  trialDays:   number;
  enabled:     boolean;
  tagline:     string;
  // Only what the product does: every line here must be true of the plan.
  features:    string[];
}

// Every line must be true of the plan. The allowances are the launch
// configuration (billing/accounting/rules.ts ALLOWANCES); they apply once usage
// enforcement is on (USAGE_ACCOUNTING=enforce), which must go live with this copy.
const FREE_FEATURES = [
  "Today with Nova, your daily flow and your task board",
  "Focus sessions, Notes, Knowledge and the Knowledge Map",
  "Progress and Learning DNA",
  "150 Nova credits a month, on the web, Telegram and the extension",
  "10 browser-agent tasks a month",
  "ChatGPT and Claude: 2,000 tool calls, then 100 reads a month",
  "500 MB for images and attachments",
];

export const PLANS: Record<PlanKey, PlanDefinition> = {
  free: {
    key: "free", name: "Free", tier: "free", priceMinor: 0, currency: "USD", prices: { INR: 0, USD: 0 }, interval: null, trialDays: 0, enabled: true,
    tagline: "For getting your learning organised: plans, notes, maps and focus.",
    features: FREE_FEATURES,
  },
  // Sold in rupees, once its Polar product is configured and the INR route
  // verified: the API sells it only with BILLING_PLUS_ENABLED=true and
  // POLAR_PRODUCT_PLUS_MONTHLY (config.ts purchasable), and the web pages show
  // it as on sale only with NEXT_PUBLIC_BILLING_PLUS_ENABLED=true; until then
  // it is shown as coming.
  plus_monthly: {
    key: "plus_monthly", name: "Plus", tier: "plus", priceMinor: 29_900, currency: "INR", prices: { INR: 29_900, USD: 500 }, interval: "month", trialDays: 0,
    get enabled() { return process.env.NEXT_PUBLIC_BILLING_PLUS_ENABLED === "true" || process.env.BILLING_PLUS_ENABLED === "true"; },
    tagline: "For using Kivo regularly, with more Nova and browser-agent capacity.",
    features: [
      "Everything in Free",
      "1,000 Nova credits a month",
      "40 browser-agent tasks a month",
      "ChatGPT and Claude with no fixed limit (fair use)",
      "2 GB for images and attachments",
    ],
  },
  // ₹1,000 a month, as its Polar product is priced (6 Dec 2026): the page shows
  // what checkout charges, for everyone, until multi-currency prices ship.
  pro_monthly: {
    key: "pro_monthly", name: "Pro", tier: "pro", priceMinor: 100_000, currency: "INR", prices: { INR: 100_000, USD: 1_500 }, interval: "month", trialDays: 0, enabled: true,
    tagline: "For intensive learning and heavier AI workflows.",
    features: [
      "Everything in Plus",
      "3,500 Nova credits a month",
      "120 browser-agent tasks a month",
      "15 GB for images and attachments",
    ],
  },
  // Not on sale, and its price is not shown while it is not (components/pricing.tsx).
  // When sold, it grants Pro's monthly allowances month by month, never a year at once.
  pro_annual: {
    key: "pro_annual", name: "Pro yearly", tier: "pro", priceMinor: 7_500, currency: "USD", prices: { USD: 7_500 }, interval: "year", trialDays: 0, enabled: false,
    tagline: "Pro for the whole year, for less.",
    features: [
      "Everything in Pro",
      "Billed once a year; allowances renew monthly",
    ],
  },
};

export const PAID_PLANS: PlanKey[] = ["plus_monthly", "pro_monthly", "pro_annual"];

export const tierOfPlan = (key: string | null | undefined): Tier => (key && key in PLANS ? PLANS[key as PlanKey].tier : "free");

// "$10", "₹299": whole units, or two decimals only when there are some.
export function formatPrice(plan: Pick<PlanDefinition, "priceMinor" | "currency">): string {
  const units = plan.priceMinor / 100;
  const symbol = plan.currency === "INR" ? "₹" : "$";
  const locale = plan.currency === "INR" ? "en-IN" : "en-US";
  return `${symbol}${units.toLocaleString(locale, units % 1 === 0 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// ── Which currency a buyer sees and pays ──
// On (BILLING_MULTI_CURRENCY=true on the API, NEXT_PUBLIC_BILLING_MULTI_CURRENCY
// =true on the web) only once every paid plan's Polar product holds both
// prices. Read literally, so the web app's bundle sees the public setting.
export function multiCurrencyEnabled(): boolean {
  return process.env.NEXT_PUBLIC_BILLING_MULTI_CURRENCY === "true" || process.env.BILLING_MULTI_CURRENCY === "true";
}

// Polar's rule, written once: rupees for India, US dollars for everyone else.
// `country` is an ISO 3166 code (Vercel's x-vercel-ip-country); none = not India.
export function currencyForCountry(country: string | null | undefined): Currency {
  return (country ?? "").trim().toUpperCase() === "IN" ? "INR" : "USD";
}

/** The price this buyer sees and pays: by country when multi-currency is on, else the plan's one price. */
export function planPrice(plan: Pick<PlanDefinition, "priceMinor" | "currency" | "prices">, country: string | null | undefined): { priceMinor: number; currency: Currency } {
  if (!multiCurrencyEnabled()) return { priceMinor: plan.priceMinor, currency: plan.currency };
  const currency = currencyForCountry(country);
  const minor = plan.prices[currency];
  return minor === undefined ? { priceMinor: plan.priceMinor, currency: plan.currency } : { priceMinor: minor, currency };
}

/**
 * A plan's price where the reader's country isn't known (Terms, Nova, Telegram):
 * `per` follows each price (" a month", "/month"): "₹299 a month" while
 * multi-currency is off; "₹299 a month in India and $5 a month elsewhere" once on.
 */
export function priceEverywhere(plan: Pick<PlanDefinition, "priceMinor" | "currency" | "prices">, per = ""): string {
  if (!multiCurrencyEnabled() || plan.prices.INR === undefined || plan.prices.USD === undefined) return `${formatPrice(plan)}${per}`;
  return `${formatPrice({ priceMinor: plan.prices.INR, currency: "INR" })}${per} in India and ${formatPrice({ priceMinor: plan.prices.USD, currency: "USD" })}${per} elsewhere`;
}

/** Which currency a paid plan is charged in, as one sentence for the Terms and the Plan page. */
export function chargeCurrencySentence(): string {
  return multiCurrencyEnabled()
    ? "Plus and Pro are charged in Indian rupees if you buy from India and in US dollars elsewhere; checkout shows which."
    : "Plus and Pro are charged in Indian rupees.";
}

export const LOCAL_PRICE_NOTE = "Price shown in your local currency; final currency confirmed at checkout.";

export function intervalLabel(plan: Pick<PlanDefinition, "interval">): string {
  return plan.interval === "month" ? "/month" : plan.interval === "year" ? "/year" : "forever";
}
