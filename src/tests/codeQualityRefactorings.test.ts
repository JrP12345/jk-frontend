import { describe, expect, it } from "vitest";
import { EMAIL_REGEX, isValidEmail } from "@/lib/validation";
import { formatCurrency } from "@/lib/currency";
import {
  applyWholesaleSchemeOption,
  buildWholesaleSchemeFields,
  serializeWholesaleSchemeOption,
  type LocalWholesaleDraftLine,
} from "@/lib/pharmacyWholesale";
import { pharmacySetupError } from "@/lib/pharmacyOnboarding";
import { pickupError } from "@/lib/pharmacyPickup";
import { orderError } from "@/lib/pharmacyPurchaseOrders";
import { shortbookError } from "@/lib/pharmacyShortbook";
import { transferError } from "@/lib/pharmacyTransfers";
import { pharmacyFinanceMessage } from "@/hooks/usePharmacyFinanceCommand";

function draftLine(overrides: Partial<LocalWholesaleDraftLine> = {}): LocalWholesaleDraftLine {
  return {
    lineId: "line-1",
    packs: 2,
    looseUnits: 0,
    priceBasis: "default",
    rateUnit: "base",
    tradeDiscountBps: 0,
    flatDiscountPaise: 0,
    batchAllocations: [{ batchId: "batch-1", quantity: 10 }],
    product: {
      id: "med-1",
      name: "Sample Tablet",
      stockQuantity: 100,
      stockRevision: 1,
      eligible: true,
      gstRate: 12,
      unitDefinition: { version: 1, baseUnit: "tablet", packUnit: "strip", unitsPerPack: 10 },
      wholesalePricing: {
        defaultWholesalePricePaise: 5000,
        schemes: [
          { label: "Inactive 5+1", buyQuantity: 5, freeQuantity: 1, unit: "base", active: false },
          { label: "10+2 Strip Offer", buyQuantity: 10, freeQuantity: 2, unit: "pack", active: true },
        ],
      },
    },
    ...overrides,
  };
}

describe("Centralized validation & cached currency formatting", () => {
  it("validates email addresses consistently across trimmed and invalid inputs", () => {
    expect(EMAIL_REGEX.test("clinician@ekavyu.in")).toBe(true);
    expect(isValidEmail("  reception.desk+1@clinic.org  ")).toBe(true);
    expect(isValidEmail("missing-domain@")).toBe(false);
    expect(isValidEmail("bad space@example.com")).toBe(false);
  });

  it("formats INR integers, decimals, custom options, and unknown currency codes consistently across cached formatters", () => {
    expect(formatCurrency(1500)).toBe("₹1,500");
    expect(formatCurrency(1500)).toBe("₹1,500");
    expect(formatCurrency(1500.5)).toBe("₹1,500.50");
    expect(formatCurrency(1500, "INR", { minimumFractionDigits: 2 })).toBe("₹1,500.00");
    expect(formatCurrency(1200, "JPY")).toBe("￥1,200");
    expect(formatCurrency(25, "BAD")).toBe("BAD\u00a025");
  });
});

describe("Shared wholesale scheme option helpers", () => {
  it("serializes active configured, preset, and manual scheme options", () => {
    expect(serializeWholesaleSchemeOption(draftLine())).toBe("");
    expect(serializeWholesaleSchemeOption(draftLine({ scheme: { mode: "manual" } }))).toBe("manual");
    expect(
      serializeWholesaleSchemeOption(draftLine({ scheme: { mode: "preset", buyQuantity: 10, freeQuantity: 1 } }))
    ).toBe("preset:10:1");
    expect(
      serializeWholesaleSchemeOption(
        draftLine({
          scheme: { mode: "configured", label: "10+2 strip offer", buyQuantity: 10, freeQuantity: 2, unit: "pack" },
        })
      )
    ).toBe("configured:1");
    expect(
      serializeWholesaleSchemeOption(
        draftLine({
          scheme: { mode: "configured", label: "Inactive 5+1", buyQuantity: 5, freeQuantity: 1, unit: "base" },
        })
      )
    ).toBe("");
  });

  it("applies scheme selections and clears batch allocations only when requested", () => {
    const line = draftLine({ freePacks: 1, freeLooseUnits: 2 });
    const quotePatch = applyWholesaleSchemeOption(line, "configured:1");
    expect(quotePatch.scheme).toEqual({
      mode: "configured",
      label: "10+2 Strip Offer",
      buyQuantity: 10,
      freeQuantity: 2,
      unit: "pack",
    });
    expect("batchAllocations" in quotePatch).toBe(false);

    const salePatch = applyWholesaleSchemeOption(line, "preset:20:3", { clearBatchAllocations: true });
    expect(salePatch.scheme).toEqual({
      mode: "preset",
      label: "20+3",
      buyQuantity: 20,
      freeQuantity: 3,
      unit: "base",
    });
    expect(salePatch.batchAllocations).toBeUndefined();
  });

  it("builds wire scheme payloads for configured and manual free quantities", () => {
    expect(buildWholesaleSchemeFields(draftLine())).toEqual({});
    expect(buildWholesaleSchemeFields(draftLine({ freePacks: 1, freeLooseUnits: 3 }))).toEqual({
      freePacks: 1,
      freeLooseUnits: 3,
      scheme: { mode: "manual" },
    });
    const preset = { mode: "preset" as const, label: "10+1", buyQuantity: 10, freeQuantity: 1, unit: "base" as const };
    expect(buildWholesaleSchemeFields(draftLine({ scheme: preset }))).toEqual({ scheme: preset });
  });
});

describe("Consolidated pharmacy error helpers via apiErrorMessage", () => {
  it("preserves safe actionable messages while hiding technical errors and 500 HTML traces", () => {
    const technical = { response: { status: 400, data: { message: "MongoServerError: E11000 duplicate key" } } };
    const serverFailure = { response: { status: 500, data: { message: "<html>stack trace</html>" } } };
    const validation = { response: { status: 409, data: { message: "Round-off needs review" } } };

    expect(transferError(validation)).toBe("Round-off needs review");
    expect(transferError(technical)).toBe("Transfer outcome is uncertain; retain the stage reference");
    expect(pickupError(technical)).toBe("The pickup operation could not be confirmed. Refresh before trying again");
    expect(orderError(technical)).toBe("Order outcome needs review");
    expect(shortbookError(technical)).toBe("Shortbook could not be loaded.");
    expect(pharmacySetupError(technical)).toBe("Business setup could not be confirmed");
    expect(pharmacyFinanceMessage(serverFailure)).toBe("The service could not complete this request. Please try again shortly.");
  });
});
