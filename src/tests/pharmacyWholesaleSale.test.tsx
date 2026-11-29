import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import api from "@/lib/api";
import { printElement } from "@/lib/printBrand";
import { useAuthStore } from "@/store/authStore";
import { PharmacyWholesaleSale } from "@/components/pharmacy/PharmacyWholesaleSale";
import { PharmacyWholesaleInvoiceDocument } from "@/components/pharmacy/PharmacyWholesaleInvoiceDocument";
import { canPrintWholesaleInvoice, type IssuedWholesaleInvoice } from "@/lib/pharmacyWholesaleInvoice";
import { ToastProvider } from "@/components/ui/Toast";
import { datePickerInput } from "./datePickerTestUtils";

const mockApi = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: mockApi }));
vi.mock("@/lib/printBrand", async () => ({
  ...(await vi.importActual("@/lib/printBrand")),
  printElement: vi.fn(),
  getPrintBrandStyles: () => "",
}));

const multiBatchProduct = {
  id: "660000000000000000000010",
  name: "Azithromycin 500mg",
  genericName: "Azithromycin",
  manufacturer: "Cipla MedLabs Ltd",
  barcodes: ["8901234567890"],
  unitDefinition: { version: 1, baseUnit: "tablet", packUnit: "strip", unitsPerPack: 10 },
  stockQuantity: 30,
  stockRevision: 2,
  hsnCode: "3004",
  gstRate: 12,
  taxTreatment: "taxable",
  scheduleType: "schedule_h",
  mrpPaise: 2000,
  wholesalePricing: { defaultRatePaise: 1200, ptrPaise: 1200, ptsPaise: 1100 },
  eligibleBatches: [
    { id: "880000000000000000000001", batchNumber: "AZM-EARLY-01", expiryValue: "2028-06-30", expiryPrecision: "day", expiryDate: "2028-06-30T18:29:59Z", quantity: 10, mrpPaise: 2000, ptrPaise: 1200, ptsPaise: 1100, hsnCode: "3004", gstRate: 12, effectiveCostPaise: 800 },
    { id: "880000000000000000000002", batchNumber: "AZM-LATE-02", expiryValue: "2029-12-31", expiryPrecision: "day", expiryDate: "2029-12-31T18:29:59Z", quantity: 20, mrpPaise: 2000, ptrPaise: 1300, ptsPaise: 1150, hsnCode: "3004", gstRate: 12, effectiveCostPaise: 850 },
  ],
  hasWholesaleRate: true,
  eligible: true,
  effectiveCostPaise: 800,
};

const distributor = {
  id: "770000000000000000000010",
  name: "Deccan Distributors Pvt Ltd",
  customerType: "distributor",
  address: "Banjara Hills",
  stateCode: "36",
  gstRegistration: "registered",
  gstin: "36AABCD2222F1Z5",
  licence: { number: "TS-20B-900", formType: "20B_21B", validUntil: "2099-12-31" },
  creditPolicy: { limitPaise: 500000, termsDays: 14, blockOverdue: true },
  revision: 0,
  wholesaleEligible: true,
  eligibilityReasons: [],
};

const sampleB2BInvoice: IssuedWholesaleInvoice = {
  id: "990000000000000000000001",
  kind: "pharmacy",
  locationId: "loc1",
  createdBy: "u1",
  invoiceType: "B2B",
  invoiceNumber: "B2B/26-27/000001",
  numberingVersion: 3,
  invoiceSeries: "B2B/26-27/",
  numberingSnapshot: { version: 1, prefixTemplate: "B2B/{FY}/", prefix: "B2B/26-27/", digits: 6, sequence: 1, configurationRevision: 1, resetPolicy: "financial_year" },
  issuedAt: "2026-11-28T10:00:00Z",
  financialYear: "2026-27",
  documentVersion: 4,
  currency: "INR",
  status: "unpaid",
  subtotal: 126,
  tax: 15.12,
  discount: 0,
  totalAmount: 141.12,
  cgstTotal: 0,
  sgstTotal: 0,
  utgstTotal: 0,
  igstTotal: 15.12,
  amountPaid: 0,
  balanceDue: 141.12,
  customerSnapshot: { anonymous: false, partyId: distributor.id, name: distributor.name },
  supplierGstin: "24AAACE1234F1Z5",
  customerGstin: distributor.gstin,
  placeOfSupply: "36",
  isInterstate: true,
  calculation: {
    policy: "pharmacy-paise-v2",
    priceMode: "exclusive",
    taxMode: "igst",
    currency: "INR",
    totals: {
      amountBeforeDiscountPaise: 12600,
      lineDiscountPaise: 0,
      invoiceDiscountPaise: 0,
      baseAmountPaise: 12600,
      cgstPaise: 0,
      sgstPaise: 0,
      utgstPaise: 0,
      igstPaise: 1512,
      grossAmountPaise: 14112,
      roundOffPaise: 0,
      payablePaise: 14112,
    },
  },
  taxDocument: {
    version: 4,
    kind: "tax_invoice",
    pricingPolicy: "pharmacy-paise-v2",
    supplyMode: "wholesale_b2b",
    signatureMode: "manual_on_print",
    supplyType: "inter_state",
    supplyBasis: "billing_state",
    issuer: {
      legalName: "Ekavyu Wholesale Depot Pvt Ltd",
      address: "Ahmedabad",
      stateCode: "24",
      gstin: "24AAACE1234F1Z5",
      registration: "regular",
      wholesaleDrugLicenceNumbers: ["GJ-20B-880"],
      authorisedSignatory: "Jay Prajapati",
    },
    recipient: {
      name: distributor.name,
      address: distributor.address,
      stateCode: "36",
      deliveryAddress: distributor.address,
      shippingStateCode: "36",
      gstin: distributor.gstin,
      gstRegistration: "registered",
      customerType: "distributor",
      licenceNumber: "TS-20B-900",
      licenceFormType: "20B_21B",
      licenceValidUntil: "2099-12-31",
    },
    placeOfSupply: "36",
    reverseCharge: false,
    issuedAt: "2026-11-28T10:00:00Z",
  },
  items: [
    {
      description: "Azithromycin 500mg",
      manufacturer: "Cipla MedLabs Ltd",
      wholesalePriceBasis: "ptr",
      quantity: 10,
      amount: 12.6,
      hsnSacCode: "3004",
      unitCode: "TAB",
      gstRate: 12,
      baseAmountPaise: 12600,
      cgstPaise: 0,
      sgstPaise: 0,
      utgstPaise: 0,
      igstPaise: 1512,
      grossAmountPaise: 14112,
      unitSnapshot: { baseUnit: "tablet", packUnit: "strip", unitsPerPack: 10 },
      batches: [
        { batchId: "880000000000000000000001", batchNumber: "AZM-EARLY-01", quantity: 4, expiryValue: "2028-06-30", expiryPrecision: "day", mrpPaise: 2000, sellingPricePaise: 1200 },
        { batchId: "880000000000000000000002", batchNumber: "AZM-LATE-02", quantity: 6, expiryValue: "2029-12-31", expiryPrecision: "day", mrpPaise: 2000, sellingPricePaise: 1300 },
      ],
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.mocked(printElement).mockReset().mockResolvedValue();
  useAuthStore.setState({
    user: { id: "u1", name: "Owner", email: "o@e.test", role: "admin", organization_id: "org1", permissions: ["MANAGE_ORGANIZATION", "MANAGE_MEDICINES"] },
  });
});

afterEach(cleanup);

it("supports full interactive B2B flow (buyer, barcode lookup, multi-batch split, local GST calc, atomic issue, PDF download & B2B print snapshot)", async () => {
  mockApi.get.mockImplementation(async (url: string) => {
    if (url.includes("/tax-profile")) {
      return {
        data: {
          data: {
            organizationId: "org1", locationId: "loc1", revision: 3, registration: "regular",
            legalName: "Ekavyu Wholesale Depot Pvt Ltd", address: "Ahmedabad", stateCode: "24", gstin: "24AAACE1234F1Z5",
            drugLicenceNumbers: ["GJ-20-100"], wholesaleDrugLicenceNumbers: ["GJ-20B-880"], authorisedSignatory: "Jay Prajapati",
            reviewReference: "REV", pricesIncludeTax: false, electronicReportingRequired: false, minimumHsnDigits: 4,
            issueSupported: false, wholesaleSupported: true, wholesaleIssueSupported: true,
          },
        },
      };
    }
    if (url.includes("/wholesale/customers")) {
      return { data: { data: { items: [distributor], nextCursor: null } } };
    }
    if (url.includes("/wholesale/products")) {
      return { data: { data: { items: [multiBatchProduct], nextCursor: null, costVisibility: true } } };
    }
    if (url.includes("/pharmacy/invoices?") && url.includes("invoiceType=B2B")) {
      return { data: { data: { items: [], nextCursor: null } } };
    }
    if (url.includes(`/pharmacy/invoices/${sampleB2BInvoice.id}?`)) {
      return { data: { data: { ...sampleB2BInvoice, paymentRevision: 0 } } };
    }
    if (url.includes("/wholesale/invoices/") && url.includes("/pdf")) {
      return {
        data: new Blob(["%PDF-1.4\n%%EOF\n"], { type: "application/pdf" }),
        headers: { "content-disposition": 'attachment; filename="B2B_26-27_000001.pdf"' },
      };
    }
    return { data: { data: null } };
  });

  mockApi.post.mockImplementation(async (_url: string, _body: unknown, config?: { headers?: Record<string, string> }) => ({
    data: {
      data: {
        channel: "wholesale",
        invoiceId: sampleB2BInvoice.id,
        dispenseId: "disp1",
        invoiceNumber: sampleB2BInvoice.invoiceNumber,
        totalPaise: 14112,
        paidPaise: 0,
        balanceDuePaise: 14112,
        status: "unpaid",
        requestKey: config?.headers?.["Idempotency-Key"] || "whl_123",
        document: sampleB2BInvoice,
      },
    },
  }));

  render(
    <ToastProvider>
      <PharmacyWholesaleSale
        locationId="loc1"
        organizationId="org1"
        inventoryMode="tracked"
        canViewCost
        canOverridePrice
        canSellWholesale
        canCollect
        canOpenTill
        canViewSales
        canOverrideCredit
      />
    </ToastProvider>,
  );

  // 1) Select distributor -> inter-state IGST preview
  fireEvent.click(screen.getByLabelText("Wholesale customer *"));
  fireEvent.click(await screen.findByRole("option", { name: /Deccan Distributors/ }));
  expect(await screen.findByText(/Inter-state IGST/)).toBeInTheDocument();

  // 2) Scan barcode with Enter -> adds multi-batch Azithromycin without extra manual clicks
  const scanner = screen.getByLabelText("Search wholesale medicines or scan barcode (F2)");
  fireEvent.change(scanner, { target: { value: "8901234567890" } });
  fireEvent.keyDown(scanner, { key: "Enter" });
  expect(await screen.findByRole("table", { name: "Wholesale B2B billing grid" })).toBeInTheDocument();

  // Default rate basis uses wholesale_default (1200 paise -> Rs 134.40); switch to PTR for batch-specific PTR rates
  const postCallsBeforeIssue = mockApi.post.mock.calls.length;
  expect(screen.getAllByText(/₹134\.40/).length).toBeGreaterThanOrEqual(2);

  fireEvent.click(screen.getByLabelText("Rate basis"));
  fireEvent.click(screen.getByRole("option", { name: "PTR" }));

  // 3) Manual multi-batch split: 4 from AZM-EARLY-01 (@1200) + 6 from AZM-LATE-02 (@1300) = Rs 126.00 + 12% IGST (Rs 15.12) = Rs 141.12 locally!
  fireEvent.click(screen.getByRole("button", { name: "Auto FEFO" }));
  fireEvent.change(screen.getByLabelText("Qty (AZM-EARLY-01)"), { target: { value: "4" } });
  fireEvent.change(screen.getByLabelText("Qty (AZM-LATE-02)"), { target: { value: "6" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply batch allocation" }));
  expect((await screen.findAllByText(/₹141\.12/)).length).toBeGreaterThanOrEqual(2);
  expect(mockApi.post).toHaveBeenCalledTimes(postCallsBeforeIssue); // zero API calls during batch/qty interactions

  // 4) Issue invoice atomically with batchAllocations & expectedTotalPaise
  fireEvent.click(screen.getByRole("button", { name: "Issue invoice" }));
  await screen.findByText(/B2B Tax Invoice B2B\/26-27\/000001 issued/);

  expect(api.post).toHaveBeenCalledWith(
    "/pharmacy/wholesale/invoices",
    expect.objectContaining({
      locationId: "loc1",
      customerId: distributor.id,
      expectedProfileRevision: 3,
      expectedTotalPaise: 14112,
      lines: [
        expect.objectContaining({
          expectedStockRevision: 2,
          batchAllocations: [
            { batchId: "880000000000000000000001", quantity: 4 },
            { batchId: "880000000000000000000002", quantity: 6 },
          ],
        }),
      ],
    }),
    expect.objectContaining({ headers: expect.objectContaining({ "Idempotency-Key": expect.stringMatching(/^whl_/) }) }),
  );

  // 5) Preview B2B document & verify immutable GSTIN, Form 20B/21B, manufacturer, batches, HSN, IGST & print
  expect(canPrintWholesaleInvoice(sampleB2BInvoice)).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: /Preview B2B invoice/ }));
  const doc = await screen.findByRole("article", { name: "Issued B2B wholesale document" });
  expect(within(doc).getByText(/GJ-20B-880/)).toBeInTheDocument();
  expect(within(doc).getByText(/36AABCD2222F1Z5/)).toBeInTheDocument();
  expect(within(doc).getByText(/Cipla MedLabs Ltd/)).toBeInTheDocument();
  expect(within(doc).getByText("AZM-EARLY-01")).toBeInTheDocument();
  expect(within(doc).getByText("AZM-LATE-02")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /Print/ }));
  await waitFor(() => expect(printElement).toHaveBeenCalledOnce());

  // 6) Verify PDF download endpoint integration
  const origCreateObj = URL.createObjectURL;
  const origRevoke = URL.revokeObjectURL;
  URL.createObjectURL = vi.fn(() => "blob:mock-pdf");
  URL.revokeObjectURL = vi.fn();
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Download PDF/ }));
  await waitFor(() => expect(api.get).toHaveBeenCalledWith(expect.stringContaining(`/pharmacy/wholesale/invoices/${sampleB2BInvoice.id}/pdf`), expect.anything()));
  URL.createObjectURL = origCreateObj;
  URL.revokeObjectURL = origRevoke;
});

it("blocks live B2B invoice issuance when mandatory electronic reporting / e-Invoicing is enabled", async () => {
  mockApi.get.mockImplementation(async (url: string) => {
    if (url.includes("/tax-profile")) {
      return {
        data: {
          data: {
            organizationId: "org1", locationId: "loc1", revision: 1, registration: "regular",
            legalName: "Seller", address: "Addr", stateCode: "24", gstin: "24AAACE1234F1Z5",
            drugLicenceNumbers: ["DL-1"], wholesaleDrugLicenceNumbers: ["GJ-20B-1"], authorisedSignatory: "Sign",
            reviewReference: "REF", pricesIncludeTax: false, electronicReportingRequired: true, minimumHsnDigits: 4,
            issueSupported: false, wholesaleSupported: true, wholesaleIssueSupported: false,
          },
        },
      };
    }
    if (url.includes("/wholesale/customers")) return { data: { data: { items: [distributor], nextCursor: null } } };
    if (url.includes("/wholesale/products")) return { data: { data: { items: [multiBatchProduct], nextCursor: null, costVisibility: false } } };
    return { data: { data: { items: [] } } };
  });

  render(
    <ToastProvider>
      <PharmacyWholesaleSale
        locationId="loc1"
        organizationId="org1"
        inventoryMode="tracked"
        canViewCost={false}
        canOverridePrice={false}
        canSellWholesale
        canCollect
        canOpenTill={false}
        canViewSales
      />
    </ToastProvider>,
  );

  expect(await screen.findByText(/Live B2B invoice issuance is restricted because mandatory GST e-Invoicing/)).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("Wholesale customer *"));
  fireEvent.click(await screen.findByRole("option", { name: /Deccan Distributors/ }));
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  expect(screen.getByRole("button", { name: "Issue invoice" })).toBeDisabled();
  expect(api.post).not.toHaveBeenCalled();

  // Direct render guard rejects malformed/incomplete B2B snapshot
  expect(canPrintWholesaleInvoice({ ...sampleB2BInvoice, totalAmount: 999 })).toBe(false);
  render(<PharmacyWholesaleInvoiceDocument invoice={sampleB2BInvoice} />);
});

it("applies 10+2 trade scheme at Rs 100 in UI grid (Rs 1,000 taxable, 12 units deducted in batches) and renders scheme B2B document", async () => {
  const schemeProduct = {
    ...multiBatchProduct,
    mrpPaise: 20000,
    stockQuantity: 30,
    wholesalePricing: {
      defaultRatePaise: 10000,
      ptrPaise: 10000,
      ptsPaise: 9000,
      schemes: [{ label: "Trade 10+2", buyQuantity: 10, freeQuantity: 2, unit: "base" as const }],
    },
    eligibleBatches: [
      { ...multiBatchProduct.eligibleBatches[0], quantity: 7, mrpPaise: 20000, ptrPaise: 10000, ptsPaise: 9000, effectiveCostPaise: 6000 },
      { ...multiBatchProduct.eligibleBatches[1], quantity: 23, mrpPaise: 20000, ptrPaise: 10000, ptsPaise: 9000, effectiveCostPaise: 6500 },
    ],
  };

  mockApi.get.mockImplementation(async (url: string) => {
    if (url.includes("/tax-profile")) {
      return {
        data: {
          data: {
            organizationId: "org1", locationId: "loc1", revision: 3, registration: "regular",
            legalName: "Ekavyu Wholesale Depot Pvt Ltd", address: "Ahmedabad", stateCode: "24", gstin: "24AAACE1234F1Z5",
            drugLicenceNumbers: ["GJ-20-100"], wholesaleDrugLicenceNumbers: ["GJ-20B-880"], authorisedSignatory: "Jay Prajapati",
            reviewReference: "REV", pricesIncludeTax: false, electronicReportingRequired: false, minimumHsnDigits: 4,
            issueSupported: false, wholesaleSupported: true, wholesaleIssueSupported: true,
          },
        },
      };
    }
    if (url.includes("/wholesale/customers")) return { data: { data: { items: [distributor], nextCursor: null } } };
    if (url.includes("/wholesale/products")) return { data: { data: { items: [schemeProduct], nextCursor: null, costVisibility: true } } };
    return { data: { data: { items: [], nextCursor: null } } };
  });

  render(
    <ToastProvider>
      <PharmacyWholesaleSale
        locationId="loc1"
        organizationId="org1"
        inventoryMode="tracked"
        canViewCost
        canOverridePrice
        canSellWholesale
        canCollect
        canOpenTill
        canViewSales
      />
    </ToastProvider>,
  );

  fireEvent.click(screen.getByLabelText("Wholesale customer *"));
  fireEvent.click(await screen.findByRole("option", { name: /Deccan Distributors/ }));
  fireEvent.click(screen.getByRole("button", { name: "Add" }));

  // Apply configured Trade 10+2 scheme -> shows 10 billed + 2 free = 12 tablet and Rs 1,000.00 taxable + 12% GST = Rs 1,120.00
  fireEvent.click(screen.getByLabelText("Trade scheme"));
  fireEvent.click(await screen.findByRole("option", { name: /Trade 10\+2/ }));
  expect(await screen.findByText(/Billed 10 \+ Free 2 = 12 tablet \(Trade 10\+2\)/)).toBeInTheDocument();
  expect(screen.getAllByText(/₹1,000\.00/).length).toBeGreaterThanOrEqual(1);
  expect(screen.getAllByText(/₹1,120\.00/).length).toBeGreaterThanOrEqual(2);

  // Opening batch modal requires total 12 units (10 billed + 2 free)
  fireEvent.click(screen.getByRole("button", { name: "Auto FEFO" }));
  expect(await screen.findByText(/Total required \(billed \+ free\): 12 tablet/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Use Auto FEFO" }));

  // Scheme B2B invoice document shows 10+2, Scheme label, and exact billed rate Rs 100.00 (not diluted 83.33)
  const schemeInvoice: IssuedWholesaleInvoice = {
    ...sampleB2BInvoice,
    subtotal: 1000,
    tax: 120,
    igstTotal: 120,
    totalAmount: 1120,
    calculation: {
      ...sampleB2BInvoice.calculation!,
      totals: {
        ...sampleB2BInvoice.calculation!.totals,
        amountBeforeDiscountPaise: 100000,
        baseAmountPaise: 100000,
        igstPaise: 12000,
        grossAmountPaise: 112000,
        payablePaise: 112000,
      },
    },
    items: [{
      ...sampleB2BInvoice.items[0],
      billedQuantity: 10,
      freeQuantity: 2,
      quantity: 12,
      billedRateNumeratorPaise: 10000,
      billedRateDenominatorUnits: 1,
      scheme: { mode: "configured", label: "Trade 10+2", buyQuantity: 10, freeQuantity: 2, unit: "base" },
      baseAmountPaise: 100000,
      igstPaise: 12000,
      grossAmountPaise: 112000,
      batches: [
        { batchId: "b1", batchNumber: "AZM-EARLY-01", quantity: 7, billedQuantity: 7, freeQuantity: 0, expiryValue: "2028-06-30", expiryPrecision: "day", mrpPaise: 20000, sellingPricePaise: 10000 },
        { batchId: "b2", batchNumber: "AZM-LATE-02", quantity: 5, billedQuantity: 3, freeQuantity: 2, expiryValue: "2029-12-31", expiryPrecision: "day", mrpPaise: 20000, sellingPricePaise: 10000 },
      ],
    }],
  };
  expect(canPrintWholesaleInvoice(schemeInvoice)).toBe(true);
  render(<PharmacyWholesaleInvoiceDocument invoice={schemeInvoice} />);
  expect(screen.getByText(/Scheme: Trade 10\+2/)).toBeInTheDocument();
  expect(screen.getByText("10+2")).toBeInTheDocument();
  expect(screen.getByText("₹100.00")).toBeInTheDocument();
});

it("displays customer credit exposure, overdue alert, advance deduction, PDC/NEFT modes and credit override reason on wholesale issue", async () => {
  mockApi.get.mockImplementation(async (url: string) => {
    if (url.includes("/tax-profile")) {
      return {
        data: {
          data: {
            organizationId: "org1", locationId: "loc1", revision: 3, registration: "regular",
            legalName: "Ekavyu Wholesale Depot Pvt Ltd", address: "Ahmedabad", stateCode: "24", gstin: "24AAACE1234F1Z5",
            drugLicenceNumbers: ["GJ-20-100"], wholesaleDrugLicenceNumbers: ["GJ-20B-880"], authorisedSignatory: "Jay Prajapati",
            reviewReference: "REV", pricesIncludeTax: false, electronicReportingRequired: false, minimumHsnDigits: 4,
            issueSupported: false, wholesaleSupported: true, wholesaleIssueSupported: true,
          },
        },
      };
    }
    if (url.includes("/wholesale/customers")) return { data: { data: { items: [distributor], nextCursor: null } } };
    if (url.includes("/wholesale/products")) return { data: { data: { items: [multiBatchProduct], nextCursor: null, costVisibility: true } } };
    if (url.includes(`/customers/${distributor.id}/statement`)) {
      return {
        data: {
          data: {
            customerId: distributor.id,
            customerName: distributor.name,
            locationId: "loc1",
            currency: "INR",
            invoices: [],
            totals: { duePaise: 450000, refundPayablePaise: 0, refundedPaise: 0, advanceBalancePaise: 50000 },
            creditSummary: {
              limitPaise: 500000,
              termsDays: 14,
              blockOverdue: true,
              branchOutstandingPaise: 450000,
              orgOutstandingPaise: 450000,
              availableCreditPaise: 50000,
              overduePaise: 120000,
              overdueInvoiceCount: 1,
              orgOverduePaise: 120000,
              orgOverdueCount: 1,
              advanceBalancePaise: 50000,
              unabsorbedCreditNotePaise: 0,
              pendingPdcPaise: 25000,
              pendingPdcCount: 1,
              bouncedPdcPaise: 0,
              bouncedPdcCount: 0,
            },
          },
        },
      };
    }
    return { data: { data: { items: [], nextCursor: null } } };
  });

  mockApi.post.mockImplementation(async (url: string, body: any, config: any) => {
    if (url.endsWith("/wholesale/invoices")) {
      return {
        data: {
          data: {
            channel: "wholesale",
            invoiceId: "inv-pdc-1",
            dispenseId: "disp-pdc-1",
            invoiceNumber: "B2B/26-27/000099",
            totalPaise: body.expectedTotalPaise,
            paidPaise: body.advanceAppliedPaise || 0,
            advanceAppliedPaise: body.advanceAppliedPaise || 0,
            balanceDuePaise: body.expectedTotalPaise - (body.advanceAppliedPaise || 0),
            pdcEventId: "evt-pdc-99",
            status: body.advanceAppliedPaise ? "partially_paid" : "unpaid",
            requestKey: config.headers["Idempotency-Key"],
          },
        },
      };
    }
    return { data: { data: {} } };
  });

  render(
    <ToastProvider>
      <PharmacyWholesaleSale
        locationId="loc1"
        organizationId="org1"
        inventoryMode="tracked"
        canViewCost
        canOverridePrice
        canSellWholesale
        canCollect
        canOpenTill={false}
        canViewSales
        canOverrideCredit
      />
    </ToastProvider>,
  );

  fireEvent.click(screen.getByLabelText("Wholesale customer *"));
  fireEvent.click(await screen.findByRole("option", { name: /Deccan Distributors/ }));
  expect(await screen.findByText(/1 overdue invoice\(s\)/)).toBeInTheDocument();
  expect(screen.getByText(/Overdue invoices block new unpaid credit/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  fireEvent.click(screen.getByRole("button", { name: "Post-dated cheque" }));
  fireEvent.change(screen.getByLabelText("Apply customer advance (max ₹134.40)"), { target: { value: "100" } });
  fireEvent.change(screen.getByLabelText("PDC cheque number *"), { target: { value: "CHQ-889900" } });
  fireEvent.change(datePickerInput(screen.getByLabelText("PDC cheque date *")), { target: { value: "2026-12-20" } });
  fireEvent.change(screen.getByLabelText("PDC amount (INR) *"), { target: { value: "34.40" } });
  fireEvent.change(screen.getByLabelText("Owner credit limit exception ref (optional)"), { target: { value: "DIR-OV-10" } });
  fireEvent.change(screen.getByLabelText("Credit override reason"), { target: { value: "Festival stocking commitment" } });

  fireEvent.click(screen.getByRole("button", { name: "Issue invoice" }));
  await screen.findByText(/B2B Tax Invoice B2B\/26-27\/000099 issued/);

  const issueCall = mockApi.post.mock.calls.find(([url]) => url.endsWith("/wholesale/invoices"));
  expect(issueCall?.[1]).toMatchObject({
    advanceAppliedPaise: 10000,
    creditOverrideReference: "DIR-OV-10",
    creditOverrideReason: "Festival stocking commitment",
    postDatedCheque: { referenceNumber: "CHQ-889900", chequeDate: "2026-12-20", amountPaise: 3440, manualConfirmed: true },
  });
});

it("manages per-buyer wholesale rate contracts & tender caps via the Rate contracts modal", async () => {
  mockApi.get.mockImplementation(async (url: string) => {
    if (url.includes("/wholesale/customers?")) return { data: { data: { items: [distributor] } } };
    if (url.includes(`/customers/${distributor.id}/statement`)) {
      return { data: { data: { totals: { duePaise: 0, advanceBalancePaise: 0 }, invoices: [], openChallans: [], overdueInvoicesCount: 0 } } };
    }
    if (url.includes("/wholesale/products")) return { data: { data: { items: [multiBatchProduct] } } };
    if (url.includes("/wholesale/rate-contracts")) return { data: { data: { items: [] } } };
    return { data: { data: {} } };
  });
  mockApi.put.mockResolvedValueOnce({
    data: {
      data: {
        id: "rc-1",
        medicineId: multiBatchProduct.id,
        medicineName: multiBatchProduct.name,
        baseUnit: "tablet",
        priceBasis: "contract_rate",
        unitRatePaise: 950,
        tradeDiscountBps: 500,
        tenderReference: "TND-2026-09",
        maxBaseUnits: 500,
        suppliedBaseUnits: 0,
        remainingUnits: 500,
        active: true,
        revision: 1,
      },
    },
  });

  render(
    <ToastProvider>
      <PharmacyWholesaleSale
        locationId="loc1"
        organizationId="org1"
        inventoryMode="tracked"
        canViewCost
        canOverridePrice
        canSellWholesale
        canCollect
        canOpenTill={false}
        canViewSales
        canOverrideCredit
      />
    </ToastProvider>,
  );

  fireEvent.click(screen.getByLabelText("Wholesale customer *"));
  fireEvent.click(await screen.findByRole("option", { name: /Deccan Distributors/ }));

  fireEvent.click(await screen.findByRole("button", { name: "Rate contracts" }));
  await screen.findByText("Buyer rate contracts & tenders");

  fireEvent.click(screen.getByRole("combobox", { name: "Product *" }));
  fireEvent.click(await screen.findByRole("option", { name: /Azithromycin 500mg/ }));

  fireEvent.change(screen.getByLabelText("Rate / base unit (INR) *"), { target: { value: "9.50" } });
  fireEvent.change(screen.getByLabelText("Contract discount (%)"), { target: { value: "5" } });
  fireEvent.change(screen.getByLabelText("Tender / MOU ref"), { target: { value: "TND-2026-09" } });
  fireEvent.change(screen.getByLabelText("Max base units cap"), { target: { value: "500" } });
  fireEvent.click(screen.getByRole("button", { name: "Save contract" }));

  await waitFor(() => expect(mockApi.put).toHaveBeenCalledWith(
    "/pharmacy/wholesale/rate-contracts",
    expect.objectContaining({
      locationId: "loc1",
      partyId: distributor.id,
      medicineId: multiBatchProduct.id,
      priceBasis: "contract_rate",
      unitRatePaise: 950,
      tradeDiscountBps: 500,
      tenderReference: "TND-2026-09",
      maxBaseUnits: 500,
      active: true,
    }),
  ));
});
