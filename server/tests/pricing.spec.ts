import { beforeEach, describe, expect, it, vi } from "vitest";

const pricingMocks = vi.hoisted(() => ({
  upsert: vi.fn(),
}));

vi.mock("../src/db", () => ({
  prisma: { platformSetting: { upsert: pricingMocks.upsert } },
}));

import {
  attachBuyerPrice,
  attachBuyerPrices,
  computeBreakdown,
  discountedBase,
  resolveFee,
  type Fee,
} from "../src/lib/pricing";

beforeEach(() => {
  pricingMocks.upsert.mockReset();
});

describe("pricing fee modes", () => {
  it("computes MARKUP_PERCENT fees", () => {
    expect(computeBreakdown(100, { mode: "MARKUP_PERCENT", value: 10 })).toEqual({
      providerAmount: 100,
      platformFeeAmount: 10,
      buyerAmount: 110,
    });
  });

  it("computes FIXED_FEE fees and rounds the result", () => {
    expect(computeBreakdown(100, { mode: "FIXED_FEE", value: 12.4 })).toEqual({
      providerAmount: 100,
      platformFeeAmount: 12,
      buyerAmount: 112,
    });
  });

  it("computes SETTLEMENT_DEDUCTION fees", () => {
    expect(computeBreakdown(100, { mode: "SETTLEMENT_DEDUCTION", value: 10 })).toEqual({
      providerAmount: 90,
      platformFeeAmount: 10,
      buyerAmount: 100,
    });
  });

  it("safely falls back for an unknown fee mode", () => {
    expect(computeBreakdown(100, { mode: "unexpected" as Fee["mode"], value: 10 })).toEqual({
      providerAmount: 100,
      platformFeeAmount: 0,
      buyerAmount: 100,
    });
  });

  it("handles zero values", () => {
    expect(computeBreakdown(100, { mode: "MARKUP_PERCENT", value: 0 })).toEqual({
      providerAmount: 100,
      platformFeeAmount: 0,
      buyerAmount: 100,
    });
    expect(computeBreakdown(0, { mode: "FIXED_FEE", value: 12 })).toEqual({
      providerAmount: 0,
      platformFeeAmount: 12,
      buyerAmount: 12,
    });
  });

  it("documents current behavior for negative inputs without inventing validation", () => {
    expect(computeBreakdown(100, { mode: "MARKUP_PERCENT", value: -10 })).toEqual({
      providerAmount: 100,
      platformFeeAmount: -10,
      buyerAmount: 90,
    });
    expect(computeBreakdown(100, { mode: "SETTLEMENT_DEDUCTION", value: -10 })).toEqual({
      providerAmount: 110,
      platformFeeAmount: -10,
      buyerAmount: 100,
    });
    expect(discountedBase(100, -5)).toBe(100);
  });
});

describe("pricing fee resolution", () => {
  it("uses a complete institution override", async () => {
    await expect(resolveFee({ feeMode: "MARKUP_PERCENT", feeValue: 20 })).resolves.toEqual({
      mode: "MARKUP_PERCENT",
      value: 20,
    });
    expect(pricingMocks.upsert).not.toHaveBeenCalled();
  });

  it("uses the global setting when institution override fields are incomplete", async () => {
    pricingMocks.upsert.mockResolvedValue({ feeMode: "FIXED_FEE", feeValue: 7 });

    await expect(resolveFee({ feeMode: "FIXED_FEE", feeValue: null })).resolves.toEqual({
      mode: "FIXED_FEE",
      value: 7,
    });
    await expect(resolveFee({ feeMode: null, feeValue: 20 })).resolves.toEqual({
      mode: "FIXED_FEE",
      value: 7,
    });
  });

  it("uses the global setting when no institution is supplied", async () => {
    pricingMocks.upsert.mockResolvedValue({ feeMode: "SETTLEMENT_DEDUCTION", feeValue: 5 });

    await expect(resolveFee(null)).resolves.toEqual({
      mode: "SETTLEMENT_DEDUCTION",
      value: 5,
    });
  });
});

describe("discounted and batch prices", () => {
  it("only discounts positive percentages", () => {
    expect(discountedBase(100, 15)).toBe(85);
    expect(discountedBase(100, 0)).toBe(100);
    expect(discountedBase(100, -5)).toBe(100);
    expect(discountedBase(100)).toBe(100);
  });

  it("attaches discounted and list prices using an institution override", async () => {
    const service = { priceIndustry: 100, discountPct: 10, name: "service" };

    await expect(
      attachBuyerPrice(service, { feeMode: "MARKUP_PERCENT", feeValue: 20 }),
    ).resolves.toEqual({ ...service, buyerPrice: 108, listPrice: 120 });
  });

  it("attaches prices using the global setting", async () => {
    pricingMocks.upsert.mockResolvedValue({ feeMode: "FIXED_FEE", feeValue: 7 });

    await expect(attachBuyerPrice({ priceIndustry: 100 })).resolves.toMatchObject({
      buyerPrice: 107,
      listPrice: 107,
    });
  });

  it("batch-prices services using one global lookup and per-institution overrides", async () => {
    pricingMocks.upsert.mockResolvedValue({ feeMode: "FIXED_FEE", feeValue: 5 });
    const results = await attachBuyerPrices([
      { priceIndustry: 100 },
      { priceIndustry: 100, discountPct: 10, institution: { feeMode: "MARKUP_PERCENT", feeValue: 20 } },
      { priceIndustry: 100, institution: { feeMode: null, feeValue: 20 } },
    ]);

    expect(results.map(({ buyerPrice, listPrice }) => ({ buyerPrice, listPrice }))).toEqual([
      { buyerPrice: 105, listPrice: 105 },
      { buyerPrice: 108, listPrice: 120 },
      { buyerPrice: 105, listPrice: 105 },
    ]);
    expect(pricingMocks.upsert).toHaveBeenCalledTimes(1);
  });
});
