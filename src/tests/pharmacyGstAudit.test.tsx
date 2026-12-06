import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import api from "@/lib/api";
import { PharmacyItcPanel } from "@/components/pharmacy/PharmacyItcPanel";
import { PharmacyInvoiceDocument } from "@/components/pharmacy/PharmacyInvoiceDocument";
import { PharmacyWholesaleInvoiceDocument } from "@/components/pharmacy/PharmacyWholesaleInvoiceDocument";
import { calculatePharmacyDocument, PHARMACY_CALCULATION_POLICY } from "@/lib/generated/pharmacyCalculation";
import { canPrintPharmacyInvoice, type IssuedPharmacyInvoice } from "@/lib/pharmacyInvoice";
import { validateOfflineLedgerPricing, type OfflinePricedLine } from "@/lib/pharmacyOfflinePricing";
import {
  computeLocalWholesalePreview,
  resolveClientPlaceOfSupply,
  UTGST_STATE_CODES,
  type WholesaleProduct,
} from "@/lib/pharmacyWholesale";
import { canPrintWholesaleInvoice, type IssuedWholesaleInvoice } from "@/lib/pharmacyWholesaleInvoice";

afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
});

const sampleWholesaleProduct: WholesaleProduct = {
  id: "660000000000000000000099",
  name: "Paracetamol 500mg",
  genericName: "Paracetamol",
  barcodes: ["PCM-500"],
  unitDefinition: { version: 1, baseUnit: "tablet", packUnit: "strip", unitsPerPack: 10 },
  stockQuantity: 100,
  hsnCode: "30049011",
  gstRate: 12,
  taxTreatment: "taxable",
  scheduleType: "general",
  mrpPaise: 2000,
  wholesalePricing: { defaultRatePaise: 1000, ptrPaise: 1000, ptsPaise: 900 },
  hasWholesaleRate: true,
  eligible: true,
};

describe("Ekavyu frontend GST audit compliance & UI verification", () => {
  it("classifies all UTGST union territories (04,26,31,35,38,97), keeps state UTs (01,07,34) on SGST, and rejects merged code 25", () => {
    for (const code of ["04", "26", "31", "35", "38", "97"]) {
      expect(UTGST_STATE_CODES.has(code)).toBe(true);
      expect(resolveClientPlaceOfSupply({ sellerStateCode: code, buyerBillingStateCode: code })).toMatchObject({
        placeOfSupplyStateCode: code,
        supplyType: "intra_ut",
        taxMode: "utgst",
        placeOfSupplyRule: "igst_sec_10_1_a",
      });
    }
    for (const stateUt of ["01", "07", "34"]) {
      expect(UTGST_STATE_CODES.has(stateUt)).toBe(false);
      expect(resolveClientPlaceOfSupply({ sellerStateCode: stateUt, buyerBillingStateCode: stateUt })).toMatchObject({
        placeOfSupplyStateCode: stateUt,
        supplyType: "intra_state",
        taxMode: "sgst",
      });
    }
    expect(resolveClientPlaceOfSupply({ sellerStateCode: "25", buyerBillingStateCode: "26" })).toBeNull();
    expect(resolveClientPlaceOfSupply({ sellerStateCode: "24", buyerBillingStateCode: "25" })).toBeNull();
  });

  it("distinguishes Sec 10(1)(a) ordinary, Sec 10(1)(b) third-party bill-to/ship-to, and Sec 10(1)(c) counter pickup", () => {
    const ordinary = resolveClientPlaceOfSupply({
      sellerStateCode: "24",
      buyerBillingStateCode: "24",
      overrideShippingStateCode: "27",
      supplyNature: "ordinary_delivery",
    });
    expect(ordinary).toMatchObject({
      placeOfSupplyStateCode: "27",
      shippingStateCode: "27",
      supplyBasis: "shipping_state",
      placeOfSupplyRule: "igst_sec_10_1_a",
      supplyType: "inter_state",
      taxMode: "igst",
    });

    const billToShipTo = resolveClientPlaceOfSupply({
      sellerStateCode: "24",
      buyerBillingStateCode: "24",
      supplyNature: "third_party_bill_to_ship_to",
      thirdPartyShipStateCode: "27",
    });
    expect(billToShipTo).toMatchObject({
      placeOfSupplyStateCode: "24",
      shippingStateCode: "27",
      supplyBasis: "billing_state",
      placeOfSupplyRule: "igst_sec_10_1_b",
      supplyType: "intra_state",
      taxMode: "sgst",
    });

    const counterPickup = resolveClientPlaceOfSupply({
      sellerStateCode: "26",
      buyerBillingStateCode: "27",
      overrideShippingStateCode: "27",
      supplyNature: "counter_pickup",
    });
    expect(counterPickup).toMatchObject({
      placeOfSupplyStateCode: "26",
      placeOfSupplyRule: "igst_sec_10_1_c",
      supplyBasis: "seller_location",
      supplyType: "intra_ut",
      taxMode: "utgst",
    });
  });

  it("forces composition local wholesale preview to taxMode=none and zero tax", () => {
    const ctx = resolveClientPlaceOfSupply({
      sellerStateCode: "24",
      buyerBillingStateCode: "24",
      sellerRegistration: "composition",
    });
    expect(ctx?.taxMode).toBe("none");
    const preview = computeLocalWholesalePreview({
      lines: [
        {
          lineId: "comp-line-1",
          product: sampleWholesaleProduct,
          packs: 1,
          looseUnits: 0,
          priceBasis: "ptr",
          rateUnit: "base",
          tradeDiscountBps: 0,
          flatDiscountPaise: 0,
        },
      ],
      taxMode: ctx!.taxMode,
      invoiceDiscountPaise: 0,
      roundOffPaise: 0,
      costVisibility: false,
    });
    expect(preview?.calculation.totals).toMatchObject({
      baseAmountPaise: 10000,
      cgstPaise: 0,
      sgstPaise: 0,
      utgstPaise: 0,
      igstPaise: 0,
      payablePaise: 10000,
    });
  });

  it("validates and renders UTGST retail invoices with CGST + UTGST (never SGST)", () => {
    const calc = calculatePharmacyDocument({
      policy: PHARMACY_CALCULATION_POLICY,
      currency: "INR",
      priceMode: "inclusive",
      taxMode: "utgst",
      invoiceDiscountPaise: 0,
      roundOffPaise: 0,
      lines: [
        {
          lineId: "ut-line-01",
          quantity: 2,
          unitPrice: { numeratorPaise: 11200, denominatorUnits: 1 },
          gstRateBps: 1200,
          lineDiscountPaise: 0,
        },
      ],
    });
    const utInvoice: IssuedPharmacyInvoice = {
      kind: "pharmacy",
      createdBy: "operator-ut",
      customerSnapshot: { anonymous: true },
      invoiceNumber: "I00012627/000010",
      numberingVersion: 2,
      documentVersion: 2,
      financialYear: "2026-27",
      issuedAt: "2026-10-19T06:30:00.000Z",
      status: "paid",
      currency: "INR",
      subtotal: calc.totals.baseAmountPaise / 100,
      tax: (calc.totals.cgstPaise + calc.totals.utgstPaise) / 100,
      cgstTotal: calc.totals.cgstPaise / 100,
      sgstTotal: 0,
      utgstTotal: calc.totals.utgstPaise / 100,
      igstTotal: 0,
      totalAmount: calc.totals.payablePaise / 100,
      calculation: calc,
      taxDocument: {
        version: 2,
        kind: "tax_invoice",
        issuedAt: "2026-10-19T06:30:00.000Z",
        signatureMode: "manual_on_print",
        placeOfSupply: "04",
        reverseCharge: false,
        issuer: {
          legalName: "Chandigarh Care Pharmacy",
          address: "Sector 17, Chandigarh",
          gstin: "04ABCDE1234F1Z5",
          stateCode: "04",
          registration: "regular",
          drugLicenceNumbers: ["CHD-20-101"],
          authorisedSignatory: "UT Pharmacist",
        },
        recipient: { name: "Walk-in customer", stateCode: "04" },
      },
      items: [
        {
          description: "Azithromycin",
          quantity: 2,
          unitSnapshot: { baseUnit: "tablet", packUnit: "strip", unitsPerPack: 10 },
          amount: calc.lines[0].baseAmountPaise / 2 / 100,
          hsnSacCode: "300490",
          unitCode: "NOS",
          gstRate: 12,
          baseAmountPaise: calc.lines[0].baseAmountPaise,
          cgstPaise: calc.lines[0].cgstPaise,
          sgstPaise: 0,
          utgstPaise: calc.lines[0].utgstPaise,
          igstPaise: 0,
          grossAmountPaise: calc.lines[0].grossAmountPaise,
          batches: [
            {
              batchNumber: "UT-B1",
              quantity: 2,
              expiryValue: "2028-12",
              expiryPrecision: "month",
              mrpPaise: 12000,
              sellingPricePaise: 11200,
            },
          ],
        },
      ],
    };

    expect(canPrintPharmacyInvoice(utInvoice)).toBe(true);
    render(<PharmacyInvoiceDocument invoice={utInvoice} />);
    const paper = screen.getByRole("article", { name: "Issued pharmacy document" });
    expect(within(paper).getByRole("columnheader", { name: "UTGST" })).toBeInTheDocument();
    expect(within(paper).queryByRole("columnheader", { name: "SGST" })).not.toBeInTheDocument();
    expect(within(paper).getAllByText("UTGST")).toHaveLength(2);
  });

  it("recomputes UTGST offline ledger pricing and rejects mismatched SGST mode in a UT branch", () => {
    const calc = calculatePharmacyDocument({
      policy: PHARMACY_CALCULATION_POLICY,
      currency: "INR",
      priceMode: "inclusive",
      taxMode: "utgst",
      invoiceDiscountPaise: 0,
      roundOffPaise: 0,
      lines: [
        {
          lineId: "line-ut-01",
          quantity: 1,
          unitPrice: { numeratorPaise: 11200, denominatorUnits: 1 },
          gstRateBps: 1200,
          lineDiscountPaise: 0,
        },
      ],
    });
    const intent: OfflinePricedLine[] = [{ lineId: "line-ut-01", medicineId: "med-ut-1", discountPaise: 0 }];
    const utOfflineInvoice: Omit<IssuedPharmacyInvoice, "invoiceNumber"> & { utgstTotal: number; igstTotal: number } = {
      kind: "pharmacy",
      createdBy: "op-ut",
      customerSnapshot: { anonymous: true },
      documentVersion: 2,
      financialYear: "2026-27",
      issuedAt: "2026-11-15T06:00:00.000Z",
      currency: "INR",
      status: "paid",
      subtotal: calc.totals.baseAmountPaise / 100,
      totalAmount: calc.totals.payablePaise / 100,
      tax: (calc.totals.cgstPaise + calc.totals.utgstPaise) / 100,
      cgstTotal: calc.totals.cgstPaise / 100,
      sgstTotal: 0,
      utgstTotal: calc.totals.utgstPaise / 100,
      igstTotal: 0,
      calculation: calc,
      taxDocument: {
        version: 2,
        kind: "tax_invoice",
        issuer: {
          legalName: "DNH Depot",
          address: "Silvassa",
          stateCode: "26",
          registration: "regular",
          drugLicenceNumbers: ["DNH-20"],
          authorisedSignatory: "Signatory",
        },
        recipient: { name: "Walk-in customer", stateCode: "26" },
        placeOfSupply: "26",
        reverseCharge: false,
        issuedAt: "2026-11-15T06:00:00.000Z",
        signatureMode: "manual_on_print",
      },
      items: [
        {
          description: "Med UT",
          quantity: 1,
          amount: calc.lines[0].baseAmountPaise / 100,
          hsnSacCode: "300490",
          unitCode: "NOS",
          gstRate: 12,
          baseAmountPaise: calc.lines[0].baseAmountPaise,
          cgstPaise: calc.lines[0].cgstPaise,
          sgstPaise: 0,
          utgstPaise: calc.lines[0].utgstPaise,
          igstPaise: 0,
          grossAmountPaise: calc.lines[0].grossAmountPaise,
          batches: [
            {
              batchNumber: "B-UT",
              expiryValue: "2027-12",
              expiryPrecision: "month",
              sellingPricePaise: 11200,
              mrpPaise: 11200,
              quantity: 1,
            },
          ],
        },
      ],
    };

    expect(validateOfflineLedgerPricing(utOfflineInvoice, intent).totals).toMatchObject({
      baseAmountPaise: 10000,
      cgstPaise: 600,
      sgstPaise: 0,
      utgstPaise: 600,
      payablePaise: 11200,
    });

    expect(() =>
      validateOfflineLedgerPricing(
        {
          ...utOfflineInvoice,
          calculation: { ...calc, taxMode: "sgst" },
        },
        intent,
      ),
    ).toThrow(/captured calculation/);
  });

  it("renders Sec 10(1)(b) third-party consignee metadata and permits printing composition bill of supply", () => {
    const calc = calculatePharmacyDocument({
      policy: PHARMACY_CALCULATION_POLICY,
      currency: "INR",
      priceMode: "exclusive",
      taxMode: "none",
      invoiceDiscountPaise: 0,
      roundOffPaise: 0,
      lines: [
        {
          lineId: "whl-comp-1",
          quantity: 10,
          unitPrice: { numeratorPaise: 1000, denominatorUnits: 1 },
          gstRateBps: 0,
          lineDiscountPaise: 0,
        },
      ],
    });
    const inv: IssuedWholesaleInvoice = {
      id: "660000000000000000000101",
      kind: "pharmacy",
      documentVersion: 4,
      invoiceType: "B2B",
      invoiceNumber: "I00012627/000005",
      numberingVersion: 2,
      invoiceSeries: "I00012627/",
      issuedAt: "2026-10-19T06:30:00.000Z",
      status: "unpaid",
      currency: "INR",
      subtotal: 100,
      tax: 0,
      totalAmount: 100,
      cgstTotal: 0,
      sgstTotal: 0,
      utgstTotal: 0,
      igstTotal: 0,
      customerSnapshot: { anonymous: false, partyId: "770000000000000000000001", name: "Gujarat Distributor" },
      createdBy: "operator-whl",
      calculation: calc,
      taxDocument: {
        version: 4,
        kind: "bill_of_supply",
        pricingPolicy: PHARMACY_CALCULATION_POLICY,
        supplyMode: "wholesale_b2b",
        signatureMode: "manual_on_print",
        supplyType: "intra_state",
        supplyNature: "third_party_bill_to_ship_to",
        placeOfSupplyRule: "igst_sec_10_1_b",
        supplyBasis: "billing_state",
        thirdPartyShipTo: {
          legalName: "Mumbai Consignee Depot",
          gstin: "27AABCM1234F1Z5",
          address: "Andheri East",
          stateCode: "27",
          licenceNumber: "MH-20B-900",
          licenceFormType: "20B",
          directionReference: "DIR-10B-001",
        },
        issuer: {
          legalName: "Composition Depot",
          address: "Ahmedabad",
          stateCode: "24",
          gstin: "24AAACC1234F1Z5",
          registration: "composition",
          wholesaleDrugLicenceNumbers: ["GJ-20B-10"],
          authorisedSignatory: "Comp Signatory",
        },
        recipient: {
          name: "Gujarat Distributor",
          address: "Ahmedabad",
          stateCode: "24",
          deliveryAddress: "Andheri East, Mumbai",
          shippingStateCode: "27",
          gstin: "24AABCG1234F1Z5",
        },
        placeOfSupply: "24",
        reverseCharge: false,
        issuedAt: "2026-10-19T06:30:00.000Z",
      },
      items: [
        {
          description: "Paracetamol",
          quantity: 10,
          billedQuantity: 10,
          freeQuantity: 0,
          amount: 10,
          hsnSacCode: "300490",
          unitCode: "TBS",
          gstRate: 0,
          baseAmountPaise: 10000,
          cgstPaise: 0,
          sgstPaise: 0,
          utgstPaise: 0,
          igstPaise: 0,
          grossAmountPaise: 10000,
          batches: [
            {
              batchNumber: "COMP-1",
              quantity: 10,
              expiryValue: "2028-12",
              expiryPrecision: "month",
              mrpPaise: 2000,
              sellingPricePaise: 1000,
            },
          ],
        },
      ],
    };

    expect(canPrintWholesaleInvoice(inv)).toBe(true);
    render(<PharmacyWholesaleInvoiceDocument invoice={inv} />);
    expect(screen.getByText(/Mumbai Consignee Depot/)).toBeInTheDocument();
    expect(screen.getByText(/DIR-10B-001/)).toBeInTheDocument();
    expect(screen.getByText(/Sec 10\(1\)\(b\)/)).toBeInTheDocument();
  });

  it("renders ITC amounts in rupees (paise / 100) and supports Rule 37 >180d monitor and reversal adjustment", async () => {
    vi.spyOn(api, "get").mockImplementation(async (url: string) => {
      if (url.startsWith("/pharmacy/itc/rule37-monitor")) {
        return {
          data: {
            data: {
              cutoffDays: 180,
              totalAtRiskItcPaise: 120000,
              items: [
                {
                  purchaseId: "pur-185",
                  supplierId: "sup-1",
                  supplierName: "WestMed Distributors",
                  supplierInvoiceNumber: "WM-OLD-185",
                  invoiceDate: "2026-01-10",
                  ageDays: 185,
                  payablePaise: 1120000,
                  paidPaise: 0,
                  duePaise: 1120000,
                  originalItcPaise: 120000,
                  netReversedRule37Paise: 0,
                  remainingReversiblePaise: 120000,
                  recommendedReversal: { taxablePaise: 1000000, igstPaise: 0, cgstPaise: 60000, sgstPaise: 60000, utgstPaise: 0 },
                },
              ],
            },
          },
        } as any;
      }
      return {
        data: {
          data: {
            summary: {
              eligiblePaise: 240000,
              reversedPaise: 40000,
              netItcPaise: 200000,
              matchedCount: 1,
              mismatchCount: 0,
              pendingCount: 0,
            },
            items: [
              {
                id: "itc-1",
                entryKind: "eligible_purchase",
                direction: "credit",
                sourceType: "purchase",
                supplierGstin: "24AABCW1111F1Z2",
                invoiceNumber: "BILL-001",
                taxablePaise: 2000000,
                cgstPaise: 120000,
                sgstPaise: 120000,
                igstPaise: 0,
                totalTaxPaise: 240000,
                sectionRef: "Sec 16(1)",
                gstr2bStatus: "matched",
                createdAt: "2026-11-10T10:00:00Z",
              },
            ],
          },
        },
      } as any;
    });
    const postSpy = vi.spyOn(api, "post").mockResolvedValueOnce({
      data: { data: { id: "adj-1", entryKind: "rule37_reversal", direction: "reversal", totalTaxPaise: 120000, sectionRef: "Rule 37(1)" } },
    } as any);

    render(<PharmacyItcPanel locationId="branch" canManage />);
    expect((await screen.findAllByText(/2,400/)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/2,000/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/2,40,000/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Rule 37 (>180 Days) Monitor" }));
    expect((await screen.findAllByText("WM-OLD-185")).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole("button", { name: "Reverse" })[0]);
    await screen.findByText(/Rule 37 Reversal/);
    fireEvent.click(screen.getByRole("button", { name: "Save adjustment" }));

    await waitFor(() =>
      expect(postSpy).toHaveBeenCalledWith("/pharmacy/itc/adjustment", expect.objectContaining({
        locationId: "branch",
        entryKind: "rule37_reversal",
        purchaseId: "pur-185",
        cgstPaise: 60000,
        sgstPaise: 60000,
      })),
    );
  });
});
