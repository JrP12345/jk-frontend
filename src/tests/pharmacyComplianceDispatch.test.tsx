import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import api from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { PharmacyWholesaleCompliancePanel } from "@/components/pharmacy/PharmacyWholesaleCompliancePanel";
import { PharmacyDeliveryChallanSection } from "@/components/pharmacy/PharmacyDeliveryChallanSection";
import { PharmacyComplianceGatewaySettings } from "@/components/pharmacy/PharmacyComplianceGatewaySettings";
import { PharmacyCustomerFinance } from "@/components/pharmacy/PharmacyCustomerFinance";
import { PharmacyNavigation } from "@/components/pharmacy/PharmacyNavigation";
import { PharmacyReturnDocumentButton } from "@/components/pharmacy/PharmacyReturnDocumentButton";
import { PharmacyFinancialNotePanel } from "@/components/pharmacy/PharmacyFinancialNotePanel";
import { ToastProvider } from "@/components/ui/Toast";
import type { IssuedWholesaleInvoice } from "@/lib/pharmacyWholesaleInvoice";
import { datePickerInput } from "./datePickerTestUtils";

const mockApi = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: mockApi }));

const baseInvoice: IssuedWholesaleInvoice = {
  id: "990000000000000000000099",
  kind: "pharmacy",
  locationId: "loc1",
  createdBy: "u1",
  invoiceType: "B2B",
  invoiceNumber: "B2B/26-27/000099",
  issuedAt: "2026-11-29T08:00:00Z",
  financialYear: "2026-27",
  documentVersion: 4,
  currency: "INR",
  status: "unpaid",
  subtotal: 60000,
  tax: 7200,
  totalAmount: 67200,
  amountPaid: 0,
  balanceDue: 67200,
  paymentRevision: 0,
  cgstTotal: 0,
  sgstTotal: 0,
  igstTotal: 7200,
  eInvoice: {
    applicable: true,
    status: "pending_manual",
    providerMode: "manual_portal",
  },
  eWayBill: {
    applicable: true,
    status: "pending",
    providerMode: "manual_portal",
    mandatoryReason: "Consignment value exceeds Rs 50,000",
  },
  dispatch: {
    mode: "delivery",
    status: "packed",
    revision: 0,
    shippingAddress: "Bhiwandi Logistics Park",
    shippingStateCode: "27",
    shippingPinCode: "400053",
  },
  calculation: {
    policy: "pharmacy-paise-v2",
    priceMode: "exclusive",
    taxMode: "igst",
    currency: "INR",
    totals: {
      amountBeforeDiscountPaise: 6000000,
      lineDiscountPaise: 0,
      invoiceDiscountPaise: 0,
      baseAmountPaise: 6000000,
      cgstPaise: 0,
      sgstPaise: 0,
      utgstPaise: 0,
      igstPaise: 720000,
      grossAmountPaise: 6720000,
      roundOffPaise: 0,
      payablePaise: 6720000,
    },
  },
  taxDocument: {
    version: 4,
    kind: "tax_invoice",
    pricingPolicy: "pharmacy-paise-v2",
    supplyMode: "wholesale_b2b",
    signatureMode: "manual_on_print",
    issuer: {
      legalName: "Ekavyu Depot",
      address: "Sanand",
      pincode: "380015",
      stateCode: "24",
      gstin: "24AAACE1234F1Z5",
      registration: "regular",
      wholesaleDrugLicenceNumbers: ["GJ-20B-101"],
      authorisedSignatory: "Jay",
    },
    recipient: {
      name: "Maharashtra MedTrade Pvt Ltd",
      address: "Andheri East",
      pincode: "400053",
      stateCode: "27",
      gstin: "27AABCD1234F1Z5",
      gstRegistration: "registered",
      customerType: "distributor",
    },
    placeOfSupply: "27",
    reverseCharge: false,
    issuedAt: "2026-11-29T08:00:00Z",
  },
  items: [
    {
      description: "Cefixime 200mg",
      hsnSacCode: "3004",
      unitCode: "BOX",
      gstRate: 12,
      quantity: 40,
      amount: 1500,
      baseAmountPaise: 6000000,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 720000,
      grossAmountPaise: 6720000,
      batches: [{ batchNumber: "CFX-001", quantity: 40, expiryValue: "2029-06-30", expiryPrecision: "day", mrpPaise: 200000, sellingPricePaise: 150000 }],
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
  useAuthStore.setState({ user: { id: "u1", organization_id: "org1", role: "staff" } as never });
});

afterEach(() => {
  cleanup();
});

it("records portal IRN and handles dispatch update cleanly on Wholesale Compliance Panel", async () => {
  const updatedWithIrn: IssuedWholesaleInvoice = {
    ...baseInvoice,
    eInvoice: {
      applicable: true,
      status: "irn_generated",
      providerMode: "manual_portal",
      irn: "d".repeat(64),
      ackNo: "112600112233",
      ackDt: "2026-11-29 10:30:00",
      signedQrCode: "eyJhbGciOiJSUzI1NiJ9.eyJpcnAiOiJvayJ9.sig1234567890",
    },
  };
  mockApi.post.mockResolvedValue({ data: { data: { invoiceId: baseInvoice.id, eInvoice: updatedWithIrn.eInvoice } } });
  mockApi.get.mockResolvedValue({ data: { data: updatedWithIrn } });
  const onUpdated = vi.fn();

  render(<PharmacyWholesaleCompliancePanel invoice={baseInvoice} locationId="loc1" canSellWholesale onUpdated={onUpdated} />);

  fireEvent.click(screen.getByRole("button", { name: "Record Portal IRN" }));
  fireEvent.change(screen.getByLabelText("Genuine 64-hex IRN *"), { target: { value: "d".repeat(64) } });
  fireEvent.change(screen.getByLabelText("NIC Ack No *"), { target: { value: "112600112233" } });
  fireEvent.change(screen.getByLabelText("NIC Ack Date/Time *"), { target: { value: "2026-11-29 10:30:00" } });
  fireEvent.change(screen.getByLabelText("Signed QR Payload *"), { target: { value: "eyJhbGciOiJSUzI1NiJ9.eyJpcnAiOiJvayJ9.sig1234567890" } });
  fireEvent.click(screen.getByRole("button", { name: "Save Verified IRN" }));

  await waitFor(() => {
    expect(mockApi.post).toHaveBeenCalledWith(
      `/pharmacy/wholesale/invoices/${baseInvoice.id}/e-invoice/manual`,
      expect.objectContaining({ irn: "d".repeat(64), ackNo: "112600112233" }),
      expect.objectContaining({ headers: expect.objectContaining({ "Idempotency-Key": expect.stringMatching(/^mirn_/) }) }),
    );
  });
  expect(onUpdated).toHaveBeenCalledWith(updatedWithIrn);
});

it("lists convertible Rule 55 Delivery Challans and converts one to a B2B invoice", async () => {
  mockApi.get.mockResolvedValue({
    data: {
      data: {
        items: [
          {
            id: "ch1",
            challanNumber: "DC2627/00001",
            financialYear: "2026-27",
            status: "open",
            movementReason: "sale_on_approval",
            convertible: true,
            issuedAt: "2026-11-29T07:00:00Z",
            buyerId: "c1",
            buyerSnapshot: { name: "Apollo Chemists" },
            placeOfSupply: "24",
            isInterstate: false,
            calculation: { totals: { cgstPaise: 600, sgstPaise: 600, utgstPaise: 0, igstPaise: 0, payablePaise: 11200 } },
            lines: [],
          },
        ],
        nextCursor: null,
      },
    },
  });
  mockApi.post.mockResolvedValue({ data: { data: { invoiceId: "inv-from-challan", invoiceNumber: "B2B/26-27/000105" } } });
  const onConverted = vi.fn();

  render(
    <PharmacyDeliveryChallanSection
      locationId="loc1"
      selectedCustomer={null}
      draftQuoteInput={null}
      sellerRevision={1}
      canSellWholesale
      onConvertedInvoice={onConverted}
    />,
  );

  fireEvent.click(await screen.findByRole("button", { name: "Manage Challans" }));
  expect(await screen.findByText("DC2627/00001")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Convert to Invoice" }));

  await waitFor(() => {
    expect(mockApi.post).toHaveBeenCalledWith(
      "/pharmacy/wholesale/challans/ch1/convert",
      expect.objectContaining({ locationId: "loc1", includeDocument: true }),
      expect.objectContaining({ headers: expect.objectContaining({ "Idempotency-Key": expect.stringMatching(/^whl_conv_/) }) }),
    );
  });
  expect(onConverted).toHaveBeenCalledWith("inv-from-challan");
});

it("supports consolidated customer period filtering and Statement PDF download", async () => {
  mockApi.get.mockImplementation(async (url: string) => {
    if (url.includes("/settlement-parties")) {
      return { data: { data: { items: [{ id: "c1", name: "Apollo Chemists", address: "Pune", revision: 1, archived: false }], nextCursor: null } } };
    }
    if (url.includes("/statement/pdf")) {
      return {
        data: new Blob(["%PDF-1.4 mock"], { type: "application/pdf" }),
        headers: { "content-disposition": 'attachment; filename="Apollo_statement.pdf"' },
      };
    }
    if (url.includes("/statement")) {
      return {
        data: {
          data: {
            customerId: "c1",
            customerName: "Apollo Chemists",
            locationId: "loc1",
            currency: "INR",
            gstStatementNotice: "Statement of Account only — not a consolidated GST tax invoice.",
            period: { startDate: "2026-11-01", endDate: "2026-11-30" },
            periodSummary: { openingDuePaise: 5000, periodBilledPaise: 12000, periodCollectedPaise: 2000, periodCreditedPaise: 0, closingDuePaise: 15000 },
            openChallans: [{ challanId: "ch1", challanNumber: "DC2627/00001", movementReason: "sale_on_approval", status: "open", provisionalTotalPaise: 11200 }],
            invoices: [
              { invoiceId: "i1", invoiceNumber: "B2B/26-27/000001", documentVersion: 4, status: "unpaid", totalPaise: 12000, paidPaise: 2000, creditedPaise: 0, balancePaise: 10000, refundPayablePaise: 0, refundedPaise: 0, paymentRevision: 0 },
            ],
            totals: { duePaise: 10000, totalPaise: 12000, paidPaise: 2000, creditedPaise: 0, refundedPaise: 0, refundPayablePaise: 0, advanceBalancePaise: 0, pendingPdcPaise: 0 },
          },
        },
      };
    }
    return { data: { data: { items: [], nextCursor: null } } };
  });

  render(
    <ToastProvider>
      <PharmacyCustomerFinance
        locationId="loc1"
        command={{ pending: null, busy: false, error: "", result: null, submit: vi.fn(), recover: vi.fn(), discard: vi.fn(), clearResult: vi.fn() } as never}
        canSettle
        canCollect
        canViewSales
        locked={false}
        resume={0}
      />
    </ToastProvider>,
  );

  fireEvent.click(screen.getByRole("button", { name: /Search customer/i }));
  fireEvent.click(await screen.findByRole("button", { name: /Apollo Chemists/ }));

  expect(await screen.findByText(/Statement of Account only/)).toBeInTheDocument();
  expect(screen.getByText(/1 open CGST Rule 55 Delivery Challan/)).toBeInTheDocument();

  const fromInput = datePickerInput(screen.getByLabelText("From"));
  const toInput = datePickerInput(screen.getByLabelText("To"));
  fireEvent.change(fromInput, { target: { value: "2026-11-01" } });
  fireEvent.change(toInput, { target: { value: "2026-11-30" } });
  fireEvent.click(screen.getByRole("button", { name: "Refresh statement" }));

  await waitFor(() => {
    expect(api.get).toHaveBeenCalledWith(expect.stringContaining("startDate=2026-11-01&endDate=2026-11-30"), expect.anything());
  });

  const origCreate = URL.createObjectURL;
  const origRevoke = URL.revokeObjectURL;
  URL.createObjectURL = vi.fn(() => "blob:stmt-pdf");
  URL.revokeObjectURL = vi.fn();
  fireEvent.click(screen.getByRole("button", { name: "Statement PDF" }));
  await waitFor(() => {
    expect(api.get).toHaveBeenCalledWith(expect.stringContaining("/statement/pdf?locationId=loc1&startDate=2026-11-01&endDate=2026-11-30"), expect.objectContaining({ responseType: "blob" }));
  });
  URL.createObjectURL = origCreate;
  URL.revokeObjectURL = origRevoke;
});

it("lazy-loads delivery challans only when expanded and sends challan/buyer revisions on convert", async () => {
  mockApi.get.mockResolvedValue({
    data: {
      data: {
        items: [
          {
            id: "ch-rev",
            revision: 3,
            buyerRevision: 5,
            challanNumber: "DC2627/00009",
            financialYear: "2026-27",
            status: "open",
            movementReason: "sale_on_approval",
            convertible: true,
            issuedAt: "2026-11-29T08:00:00Z",
            buyerId: "b9",
            buyerSnapshot: { name: "MedHub", revision: 2, stateCode: "24" },
            placeOfSupply: "24",
            isInterstate: false,
            totals: { taxablePaise: 5000, cgstPaise: 300, sgstPaise: 300, utgstPaise: 0, igstPaise: 0, payablePaise: 5600 },
            lines: [],
          },
        ],
        nextCursor: null,
      },
    },
  });
  mockApi.post.mockResolvedValue({ data: { data: { invoiceId: "inv9", invoiceNumber: "B2B/26-27/000201" } } });

  render(
    <PharmacyDeliveryChallanSection
      locationId="loc1"
      selectedCustomer={null}
      draftQuoteInput={null}
      sellerRevision={2}
      canSellWholesale
      onConvertedInvoice={vi.fn()}
    />,
  );

  // Collapsed on mount: must NOT call challan list API eagerly
  expect(mockApi.get).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Manage Challans" }));
  expect(await screen.findByText("DC2627/00009")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Convert to Invoice" }));

  await waitFor(() => {
    expect(mockApi.post).toHaveBeenCalledWith(
      "/pharmacy/wholesale/challans/ch-rev/convert",
      expect.objectContaining({
        locationId: "loc1",
        expectedChallanRevision: 3,
        expectedCustomerRevision: 5,
      }),
      expect.anything(),
    );
  });
});

it("exposes CRN IRN portal recording and generation actions on GST sales return credit notes", async () => {
  mockApi.get.mockImplementation(async (url: string) => {
    if (url.includes("/pharmacy/returns/ret1?")) {
      return {
        data: {
          data: {
            id: "ret1",
            locationId: "loc1",
            invoiceId: "inv1",
            invoiceNumber: "B2B/26-27/000099",
            createdAt: "2026-11-29T10:00:00Z",
            actorId: "u1",
            approvedBy: "u1",
            reason: "Damaged goods",
            reviewReference: "REV-1",
            disposition: "quarantined",
            lines: [
              { description: "Azithromycin", batchNumber: "B1", quantity: 5, condition: "damaged", disposition: "quarantined", payablePaise: 5600 },
            ],
            creditNote: {
              id: "cn1",
              returnId: "ret1",
              locationId: "loc1",
              invoiceId: "inv1",
              sourceInvoiceNumber: "B2B/26-27/000099",
              creditNoteNumber: "CN2627/00011",
              noteKind: "gst_credit_note",
              issuedAt: "2026-11-29T10:00:00Z",
              sourceIssuedAt: "2026-11-29T08:00:00Z",
              currency: "INR",
              taxAdjustment: "professional_review_required",
              baseAmountPaise: 5000,
              cgstPaise: 0,
              sgstPaise: 0,
              utgstPaise: 0,
              igstPaise: 600,
              grossAmountPaise: 5600,
              roundOffPaise: 0,
              payablePaise: 5600,
              issuerSnapshot: {
                issuer: { legalName: "Ekavyu Wholesale", address: "Ahmedabad", gstin: "24AAACE1234F1Z5", wholesaleDrugLicenceNumbers: ["GJ-20B-1"] },
                recipient: { name: "Buyer LLP", gstin: "27AABCD1234F1Z5" },
              },
            },
          },
        },
      };
    }
    if (url.includes("/compliance")) {
      return { data: { data: { applicable: true, status: "pending_manual" } } };
    }
    return { data: { data: null } };
  });
  mockApi.post.mockResolvedValue({
    data: {
      data: {
        applicable: true,
        status: "irn_generated",
        irn: "b".repeat(64),
        ackNo: "5544332211",
        ackDt: "2026-11-29 10:30:00",
        signedQrCode: "SIGNED-CRN-QR-PAYLOAD-VALID-1234567890",
      },
    },
  });

  render(
    <ToastProvider>
      <PharmacyReturnDocumentButton returnId="ret1" locationId="loc1" creditNoteNumber="CN2627/00011" canApprove />
    </ToastProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: /View credit note CN2627\/00011/i }));

  expect(await screen.findByRole("button", { name: "Generate CRN IRN" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Record Portal IRN" }));

  fireEvent.change(screen.getByLabelText("64-hex IRN *"), { target: { value: "b".repeat(64) } });
  fireEvent.change(screen.getByLabelText("NIC Ack No *"), { target: { value: "5544332211" } });
  fireEvent.change(screen.getByLabelText("Ack Date/Time *"), { target: { value: "2026-11-29 10:30:00" } });
  fireEvent.change(screen.getByLabelText("Signed QR Payload *"), { target: { value: "SIGNED-CRN-QR-PAYLOAD-VALID-1234567890" } });
  fireEvent.click(screen.getByRole("button", { name: "Save Verified CRN IRN" }));

  await waitFor(() => {
    expect(mockApi.post).toHaveBeenCalledWith(
      "/pharmacy/returns/credit-notes/cn1/e-invoice/manual",
      expect.objectContaining({ locationId: "loc1", irn: "b".repeat(64) }),
      expect.anything(),
    );
  });
  expect(await screen.findByText(/CRN IRN: b{64}/)).toBeInTheDocument();
});

it("keeps Wholesale sale in compact primary navigation tabs instead of hiding inside More", () => {
  render(
    <PharmacyNavigation
      compact
      activeTab="wholesale-sale"
      onChange={vi.fn()}
      tabs={[
        { id: "inventory", label: "Inventory", content: <div>Inv</div> },
        { id: "wholesale-sale", label: "Wholesale sale", content: <div>B2B</div> },
        { id: "sales", label: "Sales & collections", content: <div>Sales</div> },
        { id: "finance", label: "Finance & dues", content: <div>Finance</div> },
      ]}
    />,
  );
  expect(screen.getByRole("tab", { name: "Wholesale sale" })).toBeInTheDocument();
});

it("updates dispatch/portal EWB and optional conversion terms on an open Rule 55 challan", async () => {
  mockApi.get.mockResolvedValue({
    data: {
      data: {
        items: [
          {
            id: "ch-disp-1",
            revision: 0,
            challanNumber: "DC2627/00009",
            financialYear: "2026-27",
            status: "open",
            movementReason: "sale_on_approval",
            convertible: true,
            issuedAt: "2026-11-29T07:00:00Z",
            buyerId: "c1",
            buyerRevision: 2,
            buyerSnapshot: { name: "Apollo Chemists", revision: 2 },
            placeOfSupply: "24",
            isInterstate: false,
            totals: { taxablePaise: 5500000, cgstPaise: 0, sgstPaise: 0, utgstPaise: 0, igstPaise: 0, payablePaise: 5500000 },
            eWayBill: { applicable: true, status: "pending", providerMode: "manual_portal" },
            lines: [],
          },
        ],
        nextCursor: null,
      },
    },
  });
  mockApi.put.mockResolvedValue({ data: { data: { id: "ch-disp-1", targetKind: "challan", dispatch: { revision: 1, status: "dispatched" } } } });
  mockApi.post.mockResolvedValue({
    data: {
      data: {
        invoiceId: "inv-chl-terms",
        invoiceNumber: "B2B/26-27/000201",
        eWayBill: { applicable: true, status: "generated", ewbNo: "191000000888" },
      },
    },
  });

  render(
    <PharmacyDeliveryChallanSection
      locationId="loc1"
      selectedCustomer={null}
      draftQuoteInput={null}
      sellerRevision={1}
      canSellWholesale
      onConvertedInvoice={vi.fn()}
    />,
  );

  fireEvent.click(await screen.findByRole("button", { name: "Manage Challans" }));
  expect(await screen.findByText("DC2627/00009")).toBeInTheDocument();
  expect(screen.getByText("₹55,000.00")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Dispatch / EWB" }));
  fireEvent.change(screen.getByLabelText("Vehicle No"), { target: { value: "gj01xy1111" } });
  fireEvent.click(screen.getByRole("button", { name: "Save challan dispatch" }));
  await waitFor(() => {
    expect(mockApi.put).toHaveBeenCalledWith(
      "/pharmacy/wholesale/challans/ch-disp-1/dispatch",
      expect.objectContaining({ locationId: "loc1", vehicleNo: "GJ01XY1111" }),
    );
  });

  fireEvent.click(screen.getByRole("button", { name: "Terms" }));
  fireEvent.change(screen.getByLabelText("Credit terms (days)"), { target: { value: "30" } });
  fireEvent.change(screen.getByLabelText("Credit override ref (optional)"), { target: { value: "OWNER-OK-7" } });
  fireEvent.click(screen.getByRole("button", { name: "Convert to Invoice" }));

  await waitFor(() => {
    expect(mockApi.post).toHaveBeenCalledWith(
      "/pharmacy/wholesale/challans/ch-disp-1/convert",
      expect.objectContaining({
        locationId: "loc1",
        paymentTermsDays: 30,
        creditOverrideReference: "OWNER-OK-7",
      }),
      expect.anything(),
    );
  });
});

it("allows updating already-configured compliance gateway metadata without re-typing encrypted secrets", async () => {
  mockApi.get.mockResolvedValue({
    data: {
      data: {
        locationId: "loc1",
        configured: true,
        providerType: "generic_gsp_rest",
        environment: "sandbox",
        baseUrl: "https://sandbox.gsp.example.in",
        gstin: "24AAACE1234F1Z5",
        clientId: "cid-1",
        username: "apiuser",
        enabled: true,
        revision: 2,
      },
    },
  });
  mockApi.put.mockResolvedValue({
    data: {
      data: {
        locationId: "loc1",
        configured: true,
        providerType: "generic_gsp_rest",
        environment: "production",
        baseUrl: "https://sandbox.gsp.example.in",
        gstin: "24AAACE1234F1Z5",
        clientId: "cid-1",
        username: "apiuser",
        enabled: true,
        revision: 3,
      },
    },
  });

  render(<PharmacyComplianceGatewaySettings locationId="loc1" />);
  await screen.findByDisplayValue("apiuser");

  fireEvent.click(screen.getByRole("checkbox", { name: /I confirm these API credentials/ }));
  const saveBtn = screen.getByRole("button", { name: "Save compliance credentials" });
  expect(saveBtn).toBeEnabled();
  fireEvent.click(saveBtn);

  await waitFor(() => {
    expect(mockApi.put).toHaveBeenCalledWith(
      "/pharmacy/compliance-gateway",
      expect.not.objectContaining({ clientSecret: expect.anything(), password: expect.anything() }),
    );
  });
});

it("supports partial Rule 55 Delivery Challan conversion with per-line quantities", async () => {
  const openChallan = {
    id: "ch-partial-1",
    challanNumber: "DC00012627/00001",
    status: "open",
    movementReason: "sale_on_approval",
    issuedAt: "2026-11-29T09:00:00Z",
    financialYear: "2026-27",
    revision: 0,
    buyerSnapshot: { name: "City Care Chemist", gstin: "27AABCC1234F1Z5" },
    totals: { payablePaise: 50000 },
    convertible: true,
    lines: [
      {
        lineId: "l1",
        medicineId: "m1",
        description: "Cefixime 200mg",
        hsnCode: "3004",
        quantity: 10,
        billedQuantity: 10,
        freeQuantity: 0,
        convertedQuantity: 0,
        returnedQuantity: 0,
        remainingQuantity: 10,
        totalAmountPaise: 50000,
        unitSnapshot: { baseUnit: "tablet" },
      },
    ],
  };

  mockApi.get.mockImplementation(async (url: string) => {
    if (url.includes("/wholesale/challans?")) return { data: { data: { items: [openChallan] } } };
    if (url.includes("/wholesale/customers")) return { data: { data: { items: [] } } };
    if (url.includes("/tax-profile")) return { data: { data: { revision: 3 } } };
    return { data: { data: {} } };
  });
  mockApi.post.mockResolvedValueOnce({
    data: { data: { invoiceNumber: "B2B/26-27/000123", challanStatus: "partial" } },
  });

  render(
    <ToastProvider>
      <PharmacyDeliveryChallanSection
        locationId="loc1"
        organizationId="org1"
        canSellWholesale
        canViewWholesale
        selectedCustomer={{ id: "c1", name: "City Care Chemist", revision: 2 }}
        draftLines={[]}
        onConverted={vi.fn()}
      />
    </ToastProvider>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Manage Challans" }));
  await screen.findByText("DC00012627/00001");

  fireEvent.click(screen.getByRole("button", { name: "Partial" }));
  fireEvent.change(screen.getByLabelText("Cefixime 200mg (Rem: 10 tablet)"), { target: { value: "4" } });
  fireEvent.click(screen.getByRole("button", { name: "Convert Selected Qty" }));

  await screen.findByText(/partially converted to B2B Invoice B2B\/26-27\/000123/);
  expect(mockApi.post).toHaveBeenCalledWith(
    "/pharmacy/wholesale/challans/ch-partial-1/convert",
    expect.objectContaining({
      locationId: "loc1",
      expectedChallanRevision: 0,
      lines: [{ lineId: "l1", quantity: 4 }],
    }),
    expect.anything(),
  );
});

it("displays reconciliation_required banner, gateway auth error warning, and GST financial note IRN actions", async () => {
  const uncertainInv: IssuedWholesaleInvoice = {
    ...baseInvoice,
    eInvoice: {
      applicable: true,
      status: "reconciliation_required",
      providerMode: "gsp_api",
      outcomeUncertain: true,
    },
  };
  const onUpdated = vi.fn();
  render(<PharmacyWholesaleCompliancePanel invoice={uncertainInv} locationId="loc1" canSellWholesale onUpdated={onUpdated} />);
  expect(screen.getByText(/IRP outcome uncertain - reconciliation required/i)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Reconcile & Complete IRN" })).toBeInTheDocument();

  cleanup();
  mockApi.get.mockResolvedValue({
    data: {
      data: {
        locationId: "loc1",
        configured: true,
        providerType: "nic_irp_v1",
        environment: "sandbox",
        baseUrl: "https://einv-apisandbox.nic.in",
        gstin: "24AAACE1234F1Z5",
        clientId: "cid-1",
        username: "apiuser",
        enabled: true,
        revision: 2,
        lastAuthError: "[1001] Invalid password",
        authFailureCount: 2,
      },
    },
  });
  render(<PharmacyComplianceGatewaySettings locationId="loc1" />);
  expect(await screen.findByText(/Last IRP authentication error \(2\)/)).toBeInTheDocument();

  cleanup();
  mockApi.post.mockResolvedValue({
    data: { data: { applicable: true, status: "irn_generated", verificationStatus: "verified" } },
  });
  const onIssued = vi.fn();
  render(
    <PharmacyFinancialNotePanel
      locationId="loc1"
      partyId="c1"
      partyRole="customer"
      partyName="Maharashtra MedTrade Pvt Ltd"
      sourceOptions={[{ id: "inv1", label: "B2B/26-27/000099" }]}
      existingNotes={[
        {
          id: "fn1",
          noteNumber: "FD00012627/00001",
          noteKind: "debit_note",
          taxTreatment: "gst_adjusted",
          reasonCategory: "rate_difference",
          issuedAt: "2026-11-29T10:00:00Z",
          sourceDate: "2026-11-29",
          sourceInvoiceId: "inv1",
          sourceInvoiceNumber: "B2B/26-27/000099",
          gstRate: 12,
          baseAmountPaise: 100000,
          totalPaise: 112000,
          reason: "Rate adjustment",
          eInvoice: {
            applicable: true,
            status: "pending_irp",
            providerMode: "gsp_api",
            docType: "DBN",
          },
        },
      ]}
      disabled={false}
      onIssued={onIssued}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Generate IRN" }));
  await waitFor(() => {
    expect(mockApi.post).toHaveBeenCalledWith(
      "/pharmacy/financial-notes/fn1/e-invoice/generate",
      { locationId: "loc1" },
      expect.objectContaining({ headers: expect.objectContaining({ "Idempotency-Key": expect.stringMatching(/^fn_irn_/) }) }),
    );
  });
});
