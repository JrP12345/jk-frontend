import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import api from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import {
  computeLocalWholesalePreview,
  diagnoseLocalWholesaleLines,
  resolveClientPlaceOfSupply,
  type WholesaleCustomer,
  type WholesaleProduct,
} from "@/lib/pharmacyWholesale";
import { PharmacyWholesaleQuotation } from "@/components/pharmacy/PharmacyWholesaleQuotation";

const mockApi = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: mockApi }));

const prodA: WholesaleProduct = {
  id: "660000000000000000000001",
  name: "Cefixime 200mg",
  genericName: "Cefixime",
  barcodes: ["CEF-200"],
  unitDefinition: { version: 1, baseUnit: "tablet", packUnit: "strip", unitsPerPack: 10 },
  stockQuantity: 100,
  hsnCode: "3004",
  gstRate: 12,
  taxTreatment: "taxable",
  scheduleType: "schedule_h",
  mrpPaise: 1500,
  wholesalePricing: { defaultRatePaise: 950, ptrPaise: 1000, ptsPaise: 900 },
  hasWholesaleRate: true,
  eligible: true,
  effectiveCostPaise: 700,
};

const prodC: WholesaleProduct = {
  id: "660000000000000000000003",
  name: "Calcium 5% GST",
  genericName: "Calcium",
  barcodes: [],
  unitDefinition: { version: 1, baseUnit: "tablet", packUnit: "strip", unitsPerPack: 10 },
  stockQuantity: 50,
  hsnCode: "3004",
  gstRate: 5,
  taxTreatment: "taxable",
  scheduleType: "general",
  mrpPaise: 1000,
  wholesalePricing: { defaultRatePaise: 500, ptrPaise: 510, ptsPaise: 480 },
  hasWholesaleRate: true,
  eligible: true,
  effectiveCostPaise: 300,
};

const buyerIntra: WholesaleCustomer = {
  id: "770000000000000000000001",
  name: "Ahmedabad Chemist",
  customerType: "chemist",
  address: "CG Road",
  stateCode: "24",
  gstRegistration: "registered",
  gstin: "24AABCA1111F1Z5",
  licence: { number: "GJ-20-1", formType: "20_21", validUntil: "2099-12-31" },
  revision: 0,
  wholesaleEligible: true,
  eligibilityReasons: [],
};

const buyerInter: WholesaleCustomer = {
  id: "770000000000000000000002",
  name: "Mumbai Distributor",
  customerType: "distributor",
  address: "Andheri East",
  stateCode: "27",
  gstRegistration: "registered",
  gstin: "27AABCM2222F1Z5",
  licence: { number: "MH-20B-2", formType: "20B_21B", validUntil: "2099-12-31" },
  revision: 0,
  wholesaleEligible: true,
  eligibilityReasons: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  HTMLElement.prototype.scrollIntoView = vi.fn();
  useAuthStore.setState({ user: { id: "u1", name: "Owner", email: "o@e.test", role: "admin", organization_id: "org1", permissions: ["MANAGE_ORGANIZATION", "MANAGE_MEDICINES"] } });
});

it("computes responsive intra-state, intra-UT, inter-state, trade discounts, and cost margin matching the shared engine", () => {
  expect(resolveClientPlaceOfSupply({ sellerStateCode: "24", buyerBillingStateCode: "24" })).toMatchObject({ supplyType: "intra_state", taxMode: "sgst" });
  expect(resolveClientPlaceOfSupply({ sellerStateCode: "04", buyerBillingStateCode: "04" })).toMatchObject({ supplyType: "intra_ut", taxMode: "utgst" });
  expect(resolveClientPlaceOfSupply({ sellerStateCode: "24", buyerBillingStateCode: "27", buyerShippingStateCode: "24" })).toMatchObject({ supplyType: "intra_state", taxMode: "sgst", supplyBasis: "shipping_state" });
  expect(resolveClientPlaceOfSupply({ sellerStateCode: "24", buyerBillingStateCode: "24", overrideShippingStateCode: "27" })).toMatchObject({ supplyType: "inter_state", taxMode: "igst", supplyBasis: "shipping_state" });

  // Intra-state with pack + loose + 5% trade discount + Rs 0.50 flat + odd-paise 5% GST line + round-off -41
  const preview = computeLocalWholesalePreview({
    lines: [
      { lineId: "line_a", product: prodA, packs: 2, looseUnits: 3, priceBasis: "ptr", rateUnit: "base", tradeDiscountBps: 500, flatDiscountPaise: 50 },
      { lineId: "line_c", product: prodC, packs: 0, looseUnits: 1, priceBasis: "wholesale_default", rateUnit: "base", tradeDiscountBps: 0, flatDiscountPaise: 0 },
    ],
    taxMode: "sgst",
    invoiceDiscountPaise: 0,
    roundOffPaise: -41,
    costVisibility: true,
  })!;
  expect(preview.calculation.totals).toMatchObject({
    baseAmountPaise: 21800 + 500,
    cgstPaise: 1308 + 12,
    sgstPaise: 1308 + 13,
    igstPaise: 0,
    lineDiscountPaise: 1200,
    payablePaise: 24416 + 525 - 41,
  });
  expect(preview.profitability).toMatchObject({
    totalCostPaise: 23 * 700 + 300,
    totalMarginPaise: (21800 + 500) - (23 * 700 + 300),
  });
});

it("hides cost/margin without viewCost, restricts manual override, and locks server authoritative GST quote", async () => {
  mockApi.get.mockImplementation(async (url: string) => {
    if (url.includes("/tax-profile")) {
      return {
        data: {
          data: {
            organizationId: "org1", locationId: "loc1", revision: 1, registration: "regular",
            legalName: "Seller", address: "Addr", stateCode: "24", gstin: "24AAACE1234F1Z5",
            drugLicenceNumbers: ["DL-1"], wholesaleDrugLicenceNumbers: ["WHL-20B"], authorisedSignatory: "Sign",
            reviewReference: "REF", pricesIncludeTax: false, electronicReportingRequired: false, minimumHsnDigits: 4,
            issueSupported: false, wholesaleSupported: true,
          },
        },
      };
    }
    if (url.includes("/wholesale/customers")) {
      return { data: { data: { items: [buyerIntra, buyerInter], nextCursor: null } } };
    }
    if (url.includes("/wholesale/products")) {
      return { data: { data: { items: [{ ...prodC, effectiveCostPaise: undefined }], nextCursor: null, costVisibility: false } } };
    }
    return { data: { data: null } };
  });

  mockApi.post.mockResolvedValue({
    data: {
      data: {
        channel: "wholesale",
        locationId: "loc1",
        currency: "INR",
        inventoryMode: "tracked",
        quoteHash: "b".repeat(64),
        seller: { legalName: "Seller", gstin: "24AAACE1234F1Z5", stateCode: "24", wholesaleDrugLicenceNumbers: ["WHL-20B"], authorisedSignatory: "Sign", revision: 1 },
        buyer: { id: buyerInter.id, name: buyerInter.name, customerType: "distributor", gstRegistration: "registered", gstin: buyerInter.gstin, stateCode: "27", address: buyerInter.address, shippingAddress: buyerInter.address, revision: 0 },
        taxContext: { sellerStateCode: "24", buyerBillingStateCode: "27", placeOfSupplyStateCode: "27", supplyBasis: "billing_state", supplyType: "inter_state", taxMode: "igst" },
        calculation: {
          policy: "pharmacy-paise-v2", currency: "INR", priceMode: "exclusive", taxMode: "igst",
          lines: [{ lineId: "l1", quantity: 10, gstRateBps: 500, amountBeforeDiscountPaise: 5100, lineDiscountPaise: 0, invoiceDiscountPaise: 0, baseAmountPaise: 5100, cgstPaise: 0, sgstPaise: 0, utgstPaise: 0, igstPaise: 255, unallocatedTaxPaise: 0, grossAmountPaise: 5355 }],
          totals: { amountBeforeDiscountPaise: 5100, lineDiscountPaise: 0, invoiceDiscountPaise: 0, baseAmountPaise: 5100, cgstPaise: 0, sgstPaise: 0, utgstPaise: 0, igstPaise: 255, unallocatedTaxPaise: 0, grossAmountPaise: 5355, roundOffPaise: 0, payablePaise: 5355 },
        },
        lines: [],
        costVisibility: false,
      },
    },
  });

  render(<PharmacyWholesaleQuotation locationId="loc1" organizationId="org1" inventoryMode="tracked" canViewCost={false} canOverridePrice={false} />);
  await screen.findByText("Calcium 5% GST");
  fireEvent.click(screen.getByRole("button", { name: "Add" }));

  // Without override permission, Manual override is not an option; without viewCost, no margin text appears
  fireEvent.click(screen.getByLabelText("Rate basis"));
  expect(await screen.findByRole("option", { name: "PTR" })).toBeInTheDocument();
  expect(screen.queryByRole("option", { name: "Manual override" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("option", { name: "PTR" }));
  expect(screen.queryByText(/Effective Batch Cost/)).not.toBeInTheDocument();

  // Select inter-state distributor and request authoritative server quote
  fireEvent.click(screen.getByLabelText("Wholesale customer *"));
  fireEvent.click(await screen.findByRole("option", { name: /Mumbai Distributor/ }));
  expect(await screen.findByText(/Inter-state IGST/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Get authoritative quote" }));
  await screen.findByText("Authoritative GST quote");
  await waitFor(() => expect(api.post).toHaveBeenCalledWith(
    "/pharmacy/wholesale/quote",
    expect.objectContaining({ locationId: "loc1", customerId: buyerInter.id }),
    expect.anything(),
  ));
});

it("computes local 10+2 trade scheme at Rs 100 as Rs 1,000 before discount/GST with all 12 units cost and enforces billed-rate MRP cap", () => {
  const schemeProd: WholesaleProduct = {
    ...prodA,
    mrpPaise: 20000,
    wholesalePricing: {
      defaultRatePaise: 10000,
      ptrPaise: 10000,
      ptsPaise: 9000,
      schemes: [{ label: "Std 10+2", buyQuantity: 10, freeQuantity: 2, unit: "base", active: true }],
    },
    effectiveCostPaise: 6000,
  };

  // 10 billed + 2 free at Rs 100 -> Rs 1,000.00 (100000 paise) + 12% GST (12000 paise) = Rs 1,120.00; cost = 12 * 6000 = 72000
  const preview = computeLocalWholesalePreview({
    lines: [{
      lineId: "sch_10_2",
      product: schemeProd,
      packs: 1,
      looseUnits: 0,
      scheme: { mode: "configured", label: "Std 10+2", buyQuantity: 10, freeQuantity: 2, unit: "base" },
      priceBasis: "ptr",
      rateUnit: "base",
      tradeDiscountBps: 0,
      flatDiscountPaise: 0,
    }],
    taxMode: "sgst",
    invoiceDiscountPaise: 0,
    roundOffPaise: 0,
    costVisibility: true,
  })!;
  expect(preview.calculation.lines[0].quantity).toBe(12);
  expect(preview.calculation.totals).toMatchObject({
    amountBeforeDiscountPaise: 100000,
    baseAmountPaise: 100000,
    cgstPaise: 6000,
    sgstPaise: 6000,
    payablePaise: 112000,
  });
  expect(preview.profitability).toMatchObject({
    totalCostPaise: 72000,
    totalMarginPaise: 28000,
  });

  // Billed-rate MRP cap check: diluted rate across 12 would pass, but billed rate 1400 * 1.12 = 1568 > 1500 MRP on prodA must fail (null)
  const mrpBreach = computeLocalWholesalePreview({
    lines: [{
      lineId: "sch_mrp_fail",
      product: prodA,
      packs: 1,
      looseUnits: 0,
      scheme: { mode: "preset", label: "10+2", buyQuantity: 10, freeQuantity: 2, unit: "base" },
      priceBasis: "manual",
      manualUnitPricePaise: 1400,
      rateUnit: "base",
      tradeDiscountBps: 0,
      flatDiscountPaise: 0,
    }],
    taxMode: "sgst",
    invoiceDiscountPaise: 0,
    roundOffPaise: 0,
    costVisibility: false,
  });
  expect(mrpBreach).toBeNull();
  const diagnostics = diagnoseLocalWholesaleLines([
    {
      lineId: "sch_mrp_fail",
      product: prodA,
      packs: 1,
      looseUnits: 0,
      scheme: { mode: "preset", label: "10+2", buyQuantity: 10, freeQuantity: 2, unit: "base" },
      priceBasis: "manual",
      manualUnitPricePaise: 1400,
      rateUnit: "base",
      tradeDiscountBps: 0,
      flatDiscountPaise: 0,
    },
    {
      lineId: "stock_fail",
      product: { ...prodA, eligibleBatches: [{ id: "b1", batchNumber: "B1", expiryValue: "2028-01-01", expiryPrecision: "day", expiryDate: "2028-01-01", quantity: 8, mrpPaise: 1500, hsnCode: "3004", gstRate: 12 }] },
      packs: 1,
      looseUnits: 0,
      priceBasis: "ptr",
      rateUnit: "base",
      tradeDiscountBps: 0,
      flatDiscountPaise: 0,
    },
  ]);
  expect(diagnostics.sch_mrp_fail).toMatch(/exceeds batch MRP/i);
  expect(diagnostics.stock_fail).toMatch(/Needs 10 tablet, but only 8 tablet in eligible batch stock/i);
});
