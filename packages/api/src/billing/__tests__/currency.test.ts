import { PLANS, currencyForCountry, formatPrice, planPrice, priceEverywhere } from "../plans";
import { polarProvider } from "../polar";
import { clientCountryOf } from "../../auth/http";
import { proxyProof } from "../../auth/secrets";
import { PROXY_CLIENT_COUNTRY_HEADER, PROXY_PROOF_HEADER } from "../../auth/proxy-headers";

// Country-based prices (6 Dec 2026): rupees for India, US dollars for everyone
// else, the rule Polar uses. Off until BILLING_MULTI_CURRENCY is set, so the
// site keeps showing what production Polar charges today.

const withMulti = (on: boolean, fn: () => void) => {
  const before = process.env.BILLING_MULTI_CURRENCY;
  process.env.BILLING_MULTI_CURRENCY = on ? "true" : "false";
  try { fn(); } finally { if (before === undefined) delete process.env.BILLING_MULTI_CURRENCY; else process.env.BILLING_MULTI_CURRENCY = before; }
};

describe("which currency a buyer pays in", () => {
  it("is rupees for India and US dollars for every other country, or none", () => {
    expect(currencyForCountry("IN")).toBe("INR");
    expect(currencyForCountry(" in ")).toBe("INR");
    for (const c of ["US", "GB", "AE", "NP", "", null, undefined]) expect(currencyForCountry(c)).toBe("USD");
  });

  it("while multi-currency is off, everyone sees the plan's one price, as production Polar charges", () => {
    withMulti(false, () => {
      for (const c of ["IN", "US", null]) {
        expect(formatPrice(planPrice(PLANS.plus_monthly, c))).toBe("₹299");
        expect(formatPrice(planPrice(PLANS.pro_monthly, c))).toBe("₹1,000");
      }
      expect(priceEverywhere(PLANS.pro_monthly, " a month")).toBe("₹1,000 a month");
    });
  });

  it("once on, India sees ₹299 and ₹1,000, and everyone else $5 and $15", () => {
    withMulti(true, () => {
      expect(formatPrice(planPrice(PLANS.plus_monthly, "IN"))).toBe("₹299");
      expect(formatPrice(planPrice(PLANS.pro_monthly, "IN"))).toBe("₹1,000");
      expect(formatPrice(planPrice(PLANS.plus_monthly, "US"))).toBe("$5");
      expect(formatPrice(planPrice(PLANS.pro_monthly, "DE"))).toBe("$15");
      expect(formatPrice(planPrice(PLANS.pro_monthly, null))).toBe("$15");
      expect(priceEverywhere(PLANS.plus_monthly, " a month")).toBe("₹299 a month in India and $5 a month elsewhere");
      expect(priceEverywhere(PLANS.pro_monthly, "/month")).toBe("₹1,000/month in India and $15/month elsewhere");
    });
  });

  it("allowances do not depend on the currency: one plan, one tier, both prices", () => {
    for (const key of ["plus_monthly", "pro_monthly"] as const) {
      expect(Object.keys(PLANS[key].prices).sort()).toEqual(["INR", "USD"]);
      expect(PLANS[key].prices[PLANS[key].currency]).toBe(PLANS[key].priceMinor);
    }
  });
});

describe("checkout charges the currency the page showed", () => {
  it("passes the requested currency to Polar, whatever the plan's one price says", async () => {
    const sent: Array<Record<string, unknown>> = [];
    const client = { checkouts: { create: async (b: Record<string, unknown>) => { sent.push(b); return { url: "https://polar.test/c" }; } } } as never;
    const provider = polarProvider({ accessToken: "t", server: "sandbox", webhookSecret: "w", products: {}, appUrl: "" } as never, client);
    const base = { plan: "pro_monthly" as const, productId: "p", user: { id: "u", email: "e@x.test", name: null }, ip: "203.0.113.5", successUrl: "s", returnUrl: "r" };
    await provider.createCheckout({ ...base, currency: "USD" });
    await provider.createCheckout({ ...base, currency: "INR" });
    expect(sent.map(b => b.currency)).toEqual(["usd", "inr"]);
    expect(sent[0]!.customer_ip_address).toBe("203.0.113.5");
  });
});

describe("the buyer's country, as the API sees it", () => {
  it("is read only when Kio's own proxy vouches for it", () => {
    expect(clientCountryOf(new Headers({ [PROXY_PROOF_HEADER]: proxyProof(), [PROXY_CLIENT_COUNTRY_HEADER]: "in" }))).toBe("IN");
    expect(clientCountryOf(new Headers({ [PROXY_PROOF_HEADER]: "0".repeat(64), [PROXY_CLIENT_COUNTRY_HEADER]: "IN" }))).toBeNull();
    expect(clientCountryOf(new Headers({ [PROXY_CLIENT_COUNTRY_HEADER]: "IN", "x-vercel-ip-country": "IN" }))).toBeNull();
    expect(clientCountryOf(new Headers({ [PROXY_PROOF_HEADER]: proxyProof(), [PROXY_CLIENT_COUNTRY_HEADER]: "India" }))).toBeNull();
  });
});
