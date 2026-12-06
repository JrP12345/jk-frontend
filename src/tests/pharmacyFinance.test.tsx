import { datePickerInput } from "./datePickerTestUtils";
import { drawerFixture } from "./fixtures/pharmacyDrawer";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PharmacyFinance, type PharmacyFinanceProps } from "@/components/pharmacy/PharmacyFinance";
import { PharmacyDocumentButton } from "@/components/pharmacy/PharmacyDocumentButton";
import { ToastProvider } from "@/components/ui";
import { useAuthStore } from "@/store/authStore";
import { printElement } from "@/lib/printBrand";
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: api }));
vi.mock("@/lib/printBrand", async () => ({ ...await vi.importActual("@/lib/printBrand"), printElement: vi.fn() }));
const response = (data: unknown) => ({ data: { data } });
const defaults: PharmacyFinanceProps = { locationId: "branch", canViewSuppliers: true, canViewCustomers: true, canSettle: true, canReturn: true, canCollect: true, canViewSales: true, canOpening: true };
const obligation = { payablePaise: 11800, confirmedCreditPaise: 0, pendingCreditPaise: 5900, paidPaise: 0, duePaise: 11800, supplierRefundReceivablePaise: 0, settlementRevision: 0 };
const supplier = { supplierId: "supplier", supplierName: "Actual supplier", locationId: "branch", currency: "INR", purchases: [{ ...obligation, purchaseId: "purchase", supplierInvoiceNumber: "BILL-001" }], openingBalances: [{ ...obligation, openingBalanceId: "opening", statementNumber: "O00012627/000001", payablePaise: 5000, duePaise: 5000 }], returns: [{ id: "purchase-return", purchaseId: "purchase", expectedCreditPaise: 5900, confirmedCreditPaise: 0 }], totals: { openingDuePaise: 5000, payablePaise: 16800, confirmedCreditPaise: 0, paidPaise: 0, duePaise: 16800, pendingCreditPaise: 5900, supplierRefundReceivablePaise: 0 } };
const customer = { customerId: "customer", customerName: "Actual customer", locationId: "branch", currency: "INR", invoices: [{ invoiceId: "invoice", invoiceNumber: "I00012627/000001", documentVersion: 2, totalPaise: 2000, paidPaise: 2000, creditedPaise: 1000, balancePaise: 0, refundedPaise: 0, refundPayablePaise: 1000, paymentRevision: 2 }], totals: { duePaise: 0, refundPayablePaise: 1000, refundedPaise: 0 } };
const refund = { ...customer.invoices[0], locationId: "branch", customerName: "Actual customer", currency: "INR" };
const supplierSource = { purchaseId: "purchase", locationId: "branch", supplierId: "supplier", supplierName: "Actual supplier", supplierInvoiceNumber: "BILL-001", currency: "INR", purchaseRevision: 2, settlementRevision: 0, lines: [{ receiptId: "receipt", receiptLineId: "receipt-line", batchId: "batch", description: "Actual product", batchNumber: "RECEIVED", receivedQuantity: 4, returnedQuantity: 0, onHandQuantity: 4, remainingQuantity: 4, unitSnapshot: { baseUnit: "tablet" }, expiryValue: "2099-12" }] };
const openingInvoice = { id: "opening-invoice", kind: "pharmacy", locationId: "branch", openingBalanceId: "opening-created", documentVersion: 3, invoiceNumber: "O00012627/000002", financialYear: "2026-27", issuedAt: "2026-10-20T06:30:00Z", currency: "INR", status: "unpaid", totalAmount: 50, subtotal: 50, tax: 0, cgstTotal: 0, sgstTotal: 0, amountPaid: 0, balanceDue: 50, paymentRevision: 0, items: [], customerSnapshot: { anonymous: false, partyId: "customer", name: "Actual customer" }, openingBalanceSnapshot: { amountPaise: 5000, sourceDate: "2026-10-19", sourceReference: "ACTUAL-SOURCE", reviewReference: "Actual review", issuer: { legalName: "Captured Pharmacy", address: "Captured branch", drugLicenceNumbers: ["CAPTURED-LICENCE"] } } };
function financialResult(url: string, body: any, config: any) {
  const requestKey = config.headers["Idempotency-Key"];
  if (url.endsWith("/opening-balances")) return { openingBalanceId: "opening-created", invoiceId: "opening-invoice", kind: body.kind, partyId: body.partyId, locationId: "branch", statementNumber: openingInvoice.invoiceNumber, amountPaise: body.amountPaise, sourceDate: body.sourceDate, requestKey };
  if (url.endsWith("/returns")) return { returnId: "supplier-return", purchaseId: "purchase", locationId: "branch", expectedCreditPaise: 5900, supplierCreditConfirmed: false, settlementRevision: 1, requestKey };
  return { eventId: "event", locationId: "branch", partyId: body.supplierId, invoiceId: body.invoiceId, kind: url.split("/").at(-1)!.replaceAll("-", "_"), amountPaise: body.amountPaise, currency: "INR", paymentMethod: body.paymentMethod, referenceNumber: body.referenceNumber, recordedAt: "2026-10-20T06:30:00Z", allocations: body.allocations || [{ invoiceId: body.invoiceId, amountPaise: body.amountPaise }], after: body.invoiceId ? { refundPayablePaise: 1000 - body.amountPaise } : { purchases: [] }, requestKey };
}
function change(label: string, value: string) { const node = screen.getByLabelText(label), input = node.getAttribute("aria-haspopup") === "dialog" ? datePickerInput(node) : node.getAttribute("role") === "combobox" ? document.getElementById(node.id.replace(/-trigger$/, ""))! : node; fireEvent.change(input, { target: { value } }); }
const mount = (props: Partial<PharmacyFinanceProps> = {}) => render(<ToastProvider><PharmacyFinance {...defaults} {...props} /></ToastProvider>);
async function chooseSupplier() { fireEvent.click(screen.getByRole("button", { name: "Search supplier statements" })); fireEvent.click(await screen.findByRole("button", { name: "Open supplier statement Actual supplier" })); await screen.findByRole("region", { name: "Supplier balance statement" }); }
function supplierEvidence(amount = "118") { change("Actual supplier amount (INR)", amount); change("Actual supplier document/payment reference", "ACTUAL-PAYMENT-001"); change("Supplier settlement review reference", "Actual reviewed money movement"); fireEvent.click(screen.getByRole("checkbox", { name: /supplier money movement actually completed/ })); }
beforeEach(() => {
  sessionStorage.clear(); useAuthStore.setState({ user: { id: "finance", name: "Finance", role: "cashier", email: "finance@example.test", organization_id: "org", permissions: ["MANAGE_ORGANIZATION"] } }); vi.mocked(printElement).mockReset().mockResolvedValue();
  api.get.mockReset().mockImplementation(async (url: string) => {
    if (url === "/pharmacy/till") return response({ active: drawerFixture });
    if (url.includes("/settlement-parties?")) { const kind = new URLSearchParams(url.split("?")[1]).get("kind"); return response({ items: [{ id: kind, name: `Actual ${kind}`, address: "Actual address", revision: 0, archived: false }], nextCursor: null }); }
    if (url.includes("/suppliers/supplier/statement?")) return response(supplier); if (url.includes("/customers/customer/statement?")) return response(customer); if (url.includes("/refund-source?")) return response(refund); if (url.includes("/refund-invoices?")) return response({ items: [{ id: "invoice", invoiceNumber: refund.invoiceNumber }], nextCursor: null }); if (url.includes("/purchases/purchase/return-source?")) return response(supplierSource); if (url.includes("/invoices/invoice?")) return response({ id: "invoice", kind: "pharmacy", locationId: "branch", invoiceNumber: refund.invoiceNumber, totalAmount: 20, amountPaid: 20, balanceDue: 0, paymentRevision: 3, status: "paid", currency: "INR", items: [], customerSnapshot: { anonymous: true } }); if (url.includes("/invoices/opening-invoice?")) return response(openingInvoice); if (url.includes("/collections?")) return response({ items: [], nextCursor: null }); return response({ items: [], nextCursor: null });
  });
  api.post.mockReset().mockImplementation(async (url: string, body: any, config: any) => url.endsWith("/returns/quote") ? response({ purchaseId: "purchase", locationId: "branch", currency: "INR", expectedCreditPaise: 5900, issueInput: { ...body, expectedPurchaseRevision: 2, expectedSettlementRevision: 0, expectedCreditPaise: 5900, lines: body.lines.map((row: any) => ({ ...row, expectedStockRevision: 1 })) } }) : response(financialResult(url, body, config)));
  Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
});
afterEach(() => { vi.restoreAllMocks(); });
it("loads an expiry shortcut into original received stock without selecting quantities or creating credit", async () => {
  mount({ initialReturn: { purchaseId: "purchase", batchId: "batch" } });
  const quantity = await screen.findByLabelText("Supplier return quantity RECEIVED"); expect(quantity).toHaveValue(0);
  expect(api.get.mock.calls.some(([url]) => url.includes("/purchases/purchase/return-source?"))).toBe(true);
  expect(screen.getByRole("button", { name: "Review expected supplier credit" })).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
});
it("offers goods returns without exposing settlement choices to return-only staff", async () => {
  mount({ canSettle: false, initialReturn: { purchaseId: "purchase", batchId: "batch" } });
  await screen.findByLabelText("Supplier return quantity RECEIVED");
  fireEvent.click(screen.getByRole("combobox", { name: "Supplier financial action" }));
  expect(await screen.findByRole("option", { name: "Return original received stock" })).toBeInTheDocument();
  expect(screen.queryByRole("option", { name: "Confirm actual supplier payment" })).not.toBeInTheDocument();
  expect(screen.queryByRole("option", { name: "Record actual supplier credit note" })).not.toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
});
it("requires actual payout evidence and allocates one supplier payment across a bill and opening balance", async () => {
  mount(); await chooseSupplier();
  const submit = screen.getByRole("button", { name: "Record actual supplier payment" });
  // The statement can render before the independently loaded drawer is ready.
  await waitFor(() => expect(submit).toBeEnabled(), { timeout: 3000 });
  fireEvent.click(submit); await screen.findByText(/Confirm the actual evidence/); expect(api.post).not.toHaveBeenCalled(); supplierEvidence("150"); change("Allocate BILL-001 (INR)", "100"); change("Allocate Opening O00012627/000001 (INR)", "50"); fireEvent.click(submit); await screen.findByText("Supplier payment recorded");
  expect(api.post.mock.calls[0][1]).toMatchObject({ amountPaise: 15000, paymentMethod: "bank", manualConfirmed: true, allocations: [{ purchaseId: "purchase", amountPaise: 10000, expectedSettlementRevision: 0 }, { openingBalanceId: "opening", amountPaise: 5000, expectedSettlementRevision: 0 }] }); expect(sessionStorage.getItem(sessionStorage.key(0)!)).not.toMatch(/amountPaise|referenceNumber|reviewReference|Actual/);
});
it("records actual supplier note evidence separately from an expected return credit", async () => {
  mount(); await chooseSupplier(); change("Supplier financial action", "supplier_credit"); change("Actual supplier amount (INR)", "59"); change("Actual supplier document/payment reference", "ACTUAL-NOTE-001"); change("Actual supplier credit date", "2026-10-20"); change("Supplier settlement review reference", "Actual note review"); change("Allocate Supplier Return -> BILL-001 (INR)", "59"); fireEvent.click(screen.getByRole("checkbox", { name: /verified this actual supplier credit note/ })); fireEvent.click(screen.getByRole("button", { name: "Record confirmed supplier credit" })); await screen.findByText("Supplier credit recorded"); expect(api.post.mock.calls[0][1]).toMatchObject({ paymentMethod: "none", sourceDate: "2026-10-20", allocations: [{ purchaseReturnId: "purchase-return", amountPaise: 5900, expectedSettlementRevision: 0 }] });
});
it("reviews source-receipt quantities and posts supplier goods return without a money event", async () => {
  mount(); await chooseSupplier(); change("Supplier financial action", "supplier_return"); fireEvent.click(screen.getByRole("button", { name: "Review supplier return BILL-001" })); await screen.findByRole("region", { name: "Supplier received return source" }); change("Supplier return quantity RECEIVED", "2"); change("Actual supplier return reason", "Actual goods returned"); change("Supplier return review/reference", "Actual supplier source review"); fireEvent.click(screen.getByRole("button", { name: "Review expected supplier credit" })); await screen.findByRole("region", { name: "Supplier return credit review" }); fireEvent.click(screen.getByRole("button", { name: "Confirm supplier goods return" })); await screen.findByText("Supplier return recorded"); expect(api.post.mock.calls[1][1]).toMatchObject({ expectedCreditPaise: 5900, lines: [{ receiptId: "receipt", receiptLineId: "receipt-line", quantity: 2, expectedStockRevision: 1 }] }); expect(api.post.mock.calls.some(([url]) => url.includes("/settlements/"))).toBe(false);
});
it("confirms capped customer refund against the original invoice and revision", async () => {
  mount(); fireEvent.click(screen.getByRole("tab", { name: "Customer dues & refunds" })); fireEvent.click(screen.getByRole("button", { name: "Find refundable bills" })); fireEvent.click(await screen.findByRole("button", { name: `Review refund bill ${refund.invoiceNumber}` })); await screen.findByRole("region", { name: "Customer refund source" }); change("Actual customer refund (INR)", "7"); change("Actual customer refund reference", "ACTUAL-REFUND-001"); change("Customer payout review reference", "Actual payout review"); fireEvent.click(screen.getByRole("checkbox", { name: /refund was actually paid/ })); fireEvent.click(screen.getByRole("button", { name: "Record actual customer refund" })); await screen.findByText("Customer refund recorded"); expect(api.post.mock.calls[0][1]).toMatchObject({ invoiceId: "invoice", amountPaise: 700, expectedPaymentRevision: 2, expectedRefundPayablePaise: 1000, manualConfirmed: true });
});
it("freezes an uncertain supplier payment and retries identical body and key", async () => {
  api.post.mockRejectedValueOnce(new Error("response lost")); mount(); await chooseSupplier(); supplierEvidence(); change("Allocate BILL-001 (INR)", "118"); fireEvent.click(screen.getByRole("button", { name: "Record actual supplier payment" })); await screen.findByText("response lost"); const first = api.post.mock.calls[0]; fireEvent.click(screen.getByRole("button", { name: "Retry same financial command" })); await screen.findByText("Supplier payment recorded"); expect(api.post.mock.calls[1]).toEqual(first);
});
it("recovers an opaque financial reference after reload without another payout", async () => {
  api.post.mockRejectedValueOnce(new Error("timeout")); const view = mount(); await chooseSupplier(); supplierEvidence(); change("Allocate BILL-001 (INR)", "118"); fireEvent.click(screen.getByRole("button", { name: "Record actual supplier payment" })); await screen.findByText("timeout"); const call = api.post.mock.calls[0], saved = financialResult(call[0], call[1], call[2]); view.unmount(); const original = api.get.getMockImplementation()!; api.get.mockImplementation(async (url: string, config: unknown) => url.includes("/cash-operations/") ? response(saved) : original(url, config)); mount(); fireEvent.click(screen.getByRole("button", { name: "Check financial result" })); await screen.findByText("Supplier payment recorded"); expect(api.post).toHaveBeenCalledOnce(); fireEvent.click(screen.getByRole("button", { name: "Done with financial command" })); expect(sessionStorage.length).toBe(0);
});
it("blocks payout dispatch if recovery storage is unavailable", async () => {
  mount(); await chooseSupplier(); supplierEvidence(); change("Allocate BILL-001 (INR)", "118"); vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("storage unavailable"); }); fireEvent.click(screen.getByRole("button", { name: "Record actual supplier payment" })); await screen.findByText("storage unavailable"); expect(api.post).not.toHaveBeenCalled();
});
it("keeps readonly finance accessible without payout authority", async () => {
  mount({ canSettle: false, canReturn: false }); await chooseSupplier(); expect(screen.getByRole("button", { name: "Record actual supplier payment" })).toBeDisabled(); expect(api.post).not.toHaveBeenCalled();
});
it("rejects over-allocation within an otherwise confirmed supplier payment", async () => {
  mount(); await chooseSupplier(); supplierEvidence("119"); change("Allocate BILL-001 (INR)", "119"); fireEvent.click(screen.getByRole("button", { name: "Record actual supplier payment" })); await screen.findByText(/within each remaining source/); expect(api.post).not.toHaveBeenCalled();
});
it("keeps the opaque pending payment across a permission change while clearing private forms", async () => {
  api.post.mockRejectedValueOnce(new Error("timeout")); mount(); await chooseSupplier(); supplierEvidence(); change("Allocate BILL-001 (INR)", "118"); fireEvent.click(screen.getByRole("button", { name: "Record actual supplier payment" })); await screen.findByText("timeout"); const call = api.post.mock.calls[0], saved = financialResult(call[0], call[1], call[2]);
  const original = api.get.getMockImplementation()!; api.get.mockImplementation(async (url: string, config: unknown) => url.includes("/cash-operations/") ? response(saved) : original(url, config)); await act(async () => { useAuthStore.setState({ user: { ...useAuthStore.getState().user!, permissions: ["PHARMACY_PURCHASE"] } }); });
  expect(screen.queryByRole("region", { name: "Supplier balance statement" })).not.toBeInTheDocument(); expect(screen.getByText("Pending financial command")).toBeInTheDocument(); fireEvent.click(screen.getByRole("button", { name: "Check financial result" })); await screen.findByText("Supplier payment recorded"); expect(api.post).toHaveBeenCalledOnce();
});
it("does not confirm an inconsistent server event or discard its recovery reference", async () => {
  api.post.mockImplementationOnce(async (url, body, config) => response({ ...financialResult(url, body, config), amountPaise: 1 })); mount(); await chooseSupplier(); supplierEvidence(); change("Allocate BILL-001 (INR)", "118"); fireEvent.click(screen.getByRole("button", { name: "Record actual supplier payment" })); await screen.findByText(/Settlement result does not match/); expect(screen.queryByText("Supplier payment recorded")).not.toBeInTheDocument(); expect(sessionStorage.length).toBe(1);
});
it("creates an explicitly reviewed opening debt and opens its separate statement collection flow", async () => {
  mount(); fireEvent.click(screen.getByRole("tab", { name: "Reviewed opening dues" })); fireEvent.click(screen.getByRole("button", { name: "Search customer statements" })); fireEvent.click(await screen.findByRole("button", { name: "Open customer statement Actual customer" })); change("Actual opening due (INR)", "50"); change("Opening source date", "2026-10-19"); change("Actual dated opening source reference", "ACTUAL-SOURCE"); change("Opening source review reference", "Actual source review"); fireEvent.click(screen.getByRole("checkbox", { name: /reviewed this actual dated opening debt/ })); fireEvent.click(screen.getByRole("button", { name: "Record reviewed opening due" })); await screen.findByText("Opening balance recorded"); await screen.findByRole("dialog", { name: "Collect opening balance" }); expect(api.post.mock.calls[0][1]).toMatchObject({ kind: "customer_due", partyId: "customer", expectedPartyRevision: 0, amountPaise: 5000, sourceDate: "2026-10-19", confirmedSource: true }); expect(screen.getByRole("button", { name: "Print statement" })).toBeEnabled();
});
it("prints a captured opening statement with no supply or tax invoice presentation", async () => {
  render(<ToastProvider><PharmacyDocumentButton invoice={openingInvoice} /></ToastProvider>); fireEvent.click(screen.getByRole("button", { name: "Preview opening balance statement" })); const paper = screen.getByRole("article", { name: "Saved pharmacy opening balance statement" }); expect(paper).toHaveTextContent("ACTUAL-SOURCE"); expect(paper).toHaveTextContent("Captured Pharmacy"); expect(screen.queryByRole("article", { name: "Issued pharmacy document" })).not.toBeInTheDocument(); fireEvent.click(screen.getByRole("button", { name: "Print opening balance statement" })); await waitFor(() => expect(printElement).toHaveBeenCalledOnce()); expect(api.post).not.toHaveBeenCalled();
});
it("ignores a late payout result after a branch change and retains the original reference", async () => {
  let finish!: (value: unknown) => void; api.post.mockImplementation(() => new Promise(resolve => { finish = resolve; })); const view = mount(); await chooseSupplier(); supplierEvidence(); change("Allocate BILL-001 (INR)", "118"); fireEvent.click(screen.getByRole("button", { name: "Record actual supplier payment" })); await waitFor(() => expect(api.post).toHaveBeenCalledOnce()); const call = api.post.mock.calls[0]; view.rerender(<ToastProvider><PharmacyFinance {...defaults} locationId="other-branch" /></ToastProvider>); await act(async () => { finish(response(financialResult(call[0], call[1], call[2]))); }); expect(screen.queryByText("Supplier payment recorded")).not.toBeInTheDocument(); expect(screen.queryByRole("region", { name: "Supplier balance statement" })).not.toBeInTheDocument(); expect(sessionStorage.length).toBe(1);
});

it("displays customer ageing, processes multi-invoice NEFT receipts, credit-note allocations and PDC bounce resolution", async () => {
  const b2bCustomerStatement = {
    customerId: "customer",
    customerName: "Actual customer",
    locationId: "branch",
    currency: "INR",
    invoices: [
      { invoiceId: "inv-a", invoiceNumber: "B2B-001", invoiceType: "B2B", documentVersion: 4, isOverdue: true, daysPastDue: 15, totalPaise: 20000, paidPaise: 0, creditedPaise: 0, balancePaise: 20000, refundPayablePaise: 0, refundedPaise: 0, paymentRevision: 0 },
      { invoiceId: "inv-b", invoiceNumber: "B2B-002", invoiceType: "B2B", documentVersion: 4, isOverdue: false, daysPastDue: 0, totalPaise: 15000, paidPaise: 0, creditedPaise: 0, balancePaise: 15000, refundPayablePaise: 0, refundedPaise: 0, paymentRevision: 0 },
    ],
    totals: { duePaise: 35000, refundPayablePaise: 5000, refundedPaise: 0, advanceBalancePaise: 2000, pendingPdcPaise: 10000 },
    creditSummary: {
      limitPaise: 50000,
      termsDays: 14,
      blockOverdue: true,
      branchOutstandingPaise: 35000,
      orgOutstandingPaise: 35000,
      availableCreditPaise: 15000,
      overduePaise: 20000,
      overdueInvoiceCount: 1,
      orgOverduePaise: 20000,
      orgOverdueCount: 1,
      advanceBalancePaise: 2000,
      unabsorbedCreditNotePaise: 5000,
      pendingPdcPaise: 10000,
      pendingPdcCount: 1,
      bouncedPdcPaise: 0,
      bouncedPdcCount: 0,
    },
    ageing: { asOf: "2026-11-28T00:00:00Z", currentPaise: 15000, days1To30Paise: 20000, days31To60Paise: 0, days61To90Paise: 0, daysOver90Paise: 0, totalOutstandingPaise: 35000 },
    creditNotes: [{ creditNoteId: "cn-1", creditNoteNumber: "C2627/001", noteKind: "gst_credit_note", sourceInvoiceId: "inv-paid", sourceInvoiceNumber: "B2B-000", issuedAt: "2026-11-25T10:00:00Z", payablePaise: 5000, allocatedPaise: 0, remainingAllocatablePaise: 5000, sourceRefundPayablePaise: 5000, taxAdjustment: "professional_review_required" }],
    pdcs: [{ eventId: "pdc-1", referenceNumber: "CHQ-7711", chequeDate: "2026-12-05", bankName: "HDFC", amountPaise: 10000, unallocatedAmountPaise: 0, status: "pending_clearance", recordedAt: "2026-11-26T10:00:00Z", allocations: [{ invoiceId: "inv-a", invoiceNumber: "B2B-001", amountPaise: 10000 }] }],
    pendingPdcs: [{ eventId: "pdc-1", referenceNumber: "CHQ-7711", chequeDate: "2026-12-05", bankName: "HDFC", amountPaise: 10000, unallocatedAmountPaise: 0, status: "pending_clearance", recordedAt: "2026-11-26T10:00:00Z", allocations: [{ invoiceId: "inv-a", invoiceNumber: "B2B-001", amountPaise: 10000 }] }],
    paymentHistory: [],
    creditOverrides: [{ invoiceId: "inv-a", invoiceNumber: "B2B-001", issuedAt: "2026-11-01T10:00:00Z", payablePaise: 20000, creditAtIssuePaise: 20000, reference: "DIR-1", reason: "Seasonal stock", approvedBy: "admin", approvedAt: "2026-11-01T10:00:00Z" }],
  };

  api.get.mockImplementation(async (url: string) => {
    if (url === "/pharmacy/till") return response({ active: drawerFixture });
    if (url.includes("/settlement-parties?")) return response({ items: [{ id: "customer", name: "Actual customer", address: "Addr", revision: 0, archived: false }], nextCursor: null });
    if (url.includes("/customers/customer/statement?")) return response(b2bCustomerStatement);
    return response({ items: [], nextCursor: null });
  });
  api.post.mockImplementation(async (url: string, body: any, config: any) => {
    const requestKey = config.headers["Idempotency-Key"];
    if (url.includes("/pdc/pdc-1/clear")) return response({ eventId: "clear-1", locationId: "branch", partyId: "customer", kind: "customer_receipt", amountPaise: 10000, unallocatedAmountPaise: 10000, paymentMethod: "cheque", instrumentStatus: "cleared", referenceNumber: "CHQ-7711", recordedAt: "2026-11-28T10:00:00Z", currency: "INR", allocations: body.allocations, requestKey });
    if (url.includes("/pdc/pdc-1/bounce")) {
      return response({ eventId: "bounce-1", locationId: "branch", partyId: "customer", kind: "customer_cheque_bounce", resolvedPdcId: "pdc-1", amountPaise: 10000, paymentMethod: "cheque", instrumentStatus: "bounced", bounceReason: body.bounceReason, referenceNumber: "CHQ-7711", recordedAt: "2026-11-28T10:00:00Z", currency: "INR", allocations: [], requestKey });
    }
    return response({ eventId: "evt-1", locationId: "branch", partyId: body.customerId, kind: url.split("/").at(-1)!.replaceAll("-", "_"), amountPaise: body.amountPaise, unallocatedAmountPaise: 0, currency: "INR", paymentMethod: body.paymentMethod, referenceNumber: body.referenceNumber, recordedAt: "2026-11-28T10:00:00Z", allocations: body.allocations || [], requestKey });
  });

  async function chooseCustomer() {
    fireEvent.click(screen.getByRole("button", { name: "Search customer statements" }));
    fireEvent.click(await screen.findByRole("button", { name: "Open customer statement Actual customer" }));
    await screen.findByRole("region", { name: "Customer balance statement" });
  }

  mount();
  fireEvent.click(screen.getByRole("tab", { name: "Customer dues & refunds" }));
  await chooseCustomer();
  expect(screen.getByText("Receivables ageing breakdown")).toBeInTheDocument();
  expect(screen.getByText(/Overdue 15d/)).toBeInTheDocument();

  // Record 1 NEFT receipt across 2 open invoices + excess advance
  fireEvent.click(screen.getByRole("tab", { name: /Receipts, Advances & PDC/ }));
  change("Total customer receipt / advance (INR)", "250");
  change("Payment / UTR reference", "UTR-998877");
  change("Customer receipt review note", "Multi-bill NEFT");
  change("Allocate B2B-001 (Due ₹200.00)", "200");
  change("Allocate B2B-002 (Due ₹150.00)", "50");
  fireEvent.click(screen.getByRole("checkbox", { name: /verified this customer settlement/ }));
  fireEvent.click(screen.getByRole("button", { name: "Record customer payment" }));
  await screen.findByText("Customer receipt recorded");
  expect(api.post.mock.calls[0][1]).toMatchObject({
    customerId: "customer",
    amountPaise: 25000,
    paymentMethod: "neft_rtgs",
    saveRemainderAsAdvance: true,
    allocations: [
      { invoiceId: "inv-a", amountPaise: 20000, expectedPaymentRevision: 0 },
      { invoiceId: "inv-b", amountPaise: 5000, expectedPaymentRevision: 0 },
    ],
  });
  fireEvent.click(screen.getByRole("button", { name: "Done with financial command" }));
  await chooseCustomer();

  // Allocate credit note C2627/001 to open invoice B2B-002
  fireEvent.click(screen.getByRole("tab", { name: /^Credit Notes/ }));
  change("CN adjustment reference", "CN-ADJ-1");
  change("CN adjustment review note", "Adjust return against B2B-002");
  change("Apply CN to B2B-002 (Due ₹150.00)", "50");
  fireEvent.click(screen.getByRole("button", { name: "Allocate credit note" }));
  await screen.findByText("Credit note allocated");
  expect(api.post.mock.calls[1][0]).toContain("/customer-credit-allocation");
  fireEvent.click(screen.getByRole("button", { name: "Done with financial command" }));
  await chooseCustomer();

  // An explicitly empty allocation editor sends [] and retains all cleared funds as advance.
  fireEvent.click(screen.getByRole("tab", { name: /Post-Dated Cheques/ }));
  fireEvent.click(screen.getByRole("button", { name: "Adjust allocations" }));
  change("Allocate PDC CHQ-7711 -> B2B-001", "-1");
  change("Clearance / return ref CHQ-7711", "BANK-CLEAR-1");
  fireEvent.click(screen.getByRole("button", { name: "Clear cheque" }));
  await screen.findByText("Check PDC allocation for B2B-001");
  expect(api.post.mock.calls).toHaveLength(2);
  change("Allocate PDC CHQ-7711 -> B2B-001", "");
  fireEvent.click(screen.getByRole("button", { name: "Clear cheque" }));
  await screen.findByText(/cleared \(/);
  expect(api.post.mock.calls[2][1]).toMatchObject({ allocations: [], excessToAdvance: true });

  // Bounce pending PDC (synthetic statement deliberately retains the pending cheque).
  fireEvent.click(screen.getByRole("tab", { name: /Post-Dated Cheques/ }));
  change("Clearance / return ref CHQ-7711", "RET-MEMO-1");
  change("Review / bounce reason CHQ-7711", "Insufficient funds");
  fireEvent.click(screen.getByRole("button", { name: "Mark bounced" }));
  await screen.findByText(/marked bounced/);
  expect(api.post.mock.calls[3][0]).toContain("/customers/customer/pdc/pdc-1/bounce");
  expect(api.post.mock.calls[3][1]).toMatchObject({ manualConfirmed: true, bounceReason: "Insufficient funds" });
});

it("issues a financial-only Credit Note from the Customer Debit / Credit Notes tab without stock movement", async () => {
  api.post.mockResolvedValueOnce(
    response({
      financialNoteId: "fn-1",
      noteNumber: "FC00012627/00001",
      noteKind: "credit_note",
      taxTreatment: "commercial_no_gst",
      totalPaise: 5000,
      availableToAllocatePaise: 5000,
    }),
  );

  mount();
  fireEvent.click(screen.getByRole("tab", { name: "Customer dues & refunds" }));
  fireEvent.click(screen.getByRole("button", { name: "Search customer statements" }));
  fireEvent.click(await screen.findByRole("button", { name: "Open customer statement Actual customer" }));
  await screen.findByRole("region", { name: "Customer balance statement" });

  fireEvent.click(screen.getByRole("tab", { name: /Debit \/ Credit Notes/ }));
  change("Note date *", "2026-11-29");
  change("Base amount (INR) *", "50");
  change("Reason / narrative *", "Post-sale rate difference rebate");
  change("Review / approval ref *", "FIN-CN-2026");

  fireEvent.click(screen.getByRole("button", { name: "Issue Financial Credit Note" }));
  await screen.findByText(/Issued FC00012627\/00001/);

  expect(api.post).toHaveBeenCalledWith(
    "/pharmacy/financial-notes",
    expect.objectContaining({
      locationId: "branch",
      partyId: "customer",
      partyRole: "customer",
      noteKind: "credit_note",
      taxTreatment: "commercial_no_gst",
      reasonCategory: "rate_difference",
      baseAmountPaise: 5000,
      sourceDate: "2026-11-29",
    }),
    expect.anything(),
  );
});

it("allocates unlinked supplier notes to a target bill and renders customer PDC intendedAllocations and credit note availableToAllocatePaise without crashing", async () => {
  const prevGet = api.get.getMockImplementation()!;
  api.get.mockImplementation(async (url: string) => {
    if (url.includes("/customers/customer/statement?")) {
      return response({
        ...customer,
        invoices: [{ invoiceId: "invoice-2", invoiceNumber: "W001/26-27/009", documentVersion: 4, totalPaise: 15000, paidPaise: 0, creditedPaise: 0, balancePaise: 15000, refundedPaise: 0, refundPayablePaise: 0, paymentRevision: 0 }],
        creditNotes: [{ creditNoteId: "cn-unabs", creditNoteNumber: "CRN-001", sourceInvoiceId: "invoice", payablePaise: 6000, allocatedOutPaise: 1000, availableToAllocatePaise: 5000 }],
        pendingPdcs: [{ eventId: "pdc-1", paymentMethod: "cheque", amountPaise: 4000, chequeDate: "2026-12-10", bankName: "HDFC", referenceNumber: "CHQ-771", status: "pending_clearance", intendedAllocations: [{ invoiceId: "invoice-2", invoiceNumber: "W001/26-27/009", amountPaise: 4000 }] }],
        pdcs: [{ eventId: "pdc-1", paymentMethod: "cheque", amountPaise: 4000, chequeDate: "2026-12-10", bankName: "HDFC", referenceNumber: "CHQ-771", status: "pending_clearance", intendedAllocations: [{ invoiceId: "invoice-2", invoiceNumber: "W001/26-27/009", amountPaise: 4000 }] }],
        periodSummary: { openingDuePaise: 0, periodInvoicedPaise: 15000, periodCollectedPaise: 0, periodCreditedPaise: 5000, periodRefundedPaise: 0, closingDuePaise: 10000 },
        totals: { duePaise: 15000, refundPayablePaise: 0, refundedPaise: 0 },
      });
    }
    if (url.includes("/suppliers/supplier/statement?")) {
      return response({
        ...supplier,
        returns: [{ id: "unlinked-ret", circularDocumentNumber: "DC-EXP-99", expectedCreditPaise: 5000, confirmedCreditPaise: 0 }],
        financialNotes: [{ id: "unlinked-fn", noteNumber: "FDN-SUP-01", noteKind: "credit_note", totalPaise: 3000, remainingClaimPaise: 3000, reason: "Scheme discount" }],
      });
    }
    return prevGet(url);
  });

  const view = mount();
  await chooseSupplier();
  change("Supplier financial action", "supplier_credit");
  change("Actual supplier amount (INR)", "30");
  change("Actual supplier document/payment reference", "SUP-CR-99");
  change("Actual supplier credit date", "2026-10-20");
  change("Supplier settlement review reference", "Allocate unlinked scheme note");
  change("Allocate Claim FDN-SUP-01 -> BILL-001 (INR)", "30");
  fireEvent.click(screen.getByRole("checkbox", { name: /verified this actual supplier credit note/ }));
  fireEvent.click(screen.getByRole("button", { name: "Record confirmed supplier credit" }));
  await screen.findByText("Supplier credit recorded");
  expect(api.post.mock.calls.at(-1)?.[1]).toMatchObject({
    allocations: [{ financialNoteId: "unlinked-fn", purchaseId: "purchase", amountPaise: 3000, expectedSettlementRevision: 0 }],
  });
  fireEvent.click(screen.getByRole("button", { name: "Done with financial command" }));

  fireEvent.click(screen.getByRole("tab", { name: "Customer dues & refunds" }));
  fireEvent.click(screen.getByRole("button", { name: "Search customer statements" }));
  fireEvent.click(await screen.findByRole("button", { name: "Open customer statement Actual customer" }));
  await screen.findByRole("region", { name: "Customer balance statement" });
  fireEvent.click(screen.getByRole("tab", { name: /^Credit Notes/ }));
  expect((await screen.findAllByText(/CRN-001/)).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("tab", { name: /Post-Dated Cheques/ }));
  await screen.findByText("Cheque CHQ-771");
  expect(screen.getByText(/Against:/)).toBeInTheDocument();
  view.unmount();
});

it("records route / salesman beat bulk collections from Customer dues & refunds", async () => {
  api.post.mockRejectedValueOnce(new Error("Connection lost after submission"));
  api.post.mockResolvedValueOnce(
    response({
      locationId: "branch",
      routeBeat: "North Zone - Tue",
      paymentMethod: "upi",
      count: 1,
      totalCollectedPaise: 25000,
      requestKey: "beat-k1",
    }),
  );

  mount();
  fireEvent.click(screen.getByRole("tab", { name: "Customer dues & refunds" }));
  fireEvent.click(screen.getByRole("button", { name: "Beat Collection" }));
  await screen.findByText("Route / Salesman Beat Bulk Collection");

  fireEvent.change(screen.getByLabelText("Route / Beat name"), { target: { value: "North Zone - Tue" } });
  const methodCombo = screen.getByRole("combobox", { name: "Collection method *" });
  fireEvent.click(methodCombo);
  fireEvent.click(await screen.findByRole("option", { name: "UPI" }));
  fireEvent.change(screen.getByLabelText("Batch review ref *"), { target: { value: "BEAT-TUE-01" } });

  const custCombo = screen.getByRole("combobox", { name: "Customer *" });
  await waitFor(() => expect(document.getElementById(custCombo.id.replace(/-trigger$/, ""))).toHaveTextContent(/Actual customer/));
  fireEvent.click(custCombo);
  fireEvent.click(await screen.findByRole("option", { name: "Actual customer" }));

  fireEvent.change(screen.getByLabelText("Amount (INR) *"), { target: { value: "250" } });
  fireEvent.change(screen.getByLabelText("Receipt / UTR ref *"), { target: { value: "UTR-BEAT-1" } });
  fireEvent.click(screen.getByRole("button", { name: "Record collection" }));
  await screen.findByText("Could not record beat collection.");
  const originalCommand = api.post.mock.calls.at(-1);
  expect(screen.getByLabelText("Amount (INR) *")).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Retry collection" }));

  await screen.findByText("Beat collection recorded");
  expect(api.post.mock.calls.at(-1)).toEqual(originalCommand);
  expect(screen.getByRole("button", { name: "Record collection" })).toBeDisabled();
  expect(api.post).toHaveBeenCalledWith(
    "/pharmacy/settlements/beat-collection",
    expect.objectContaining({
      locationId: "branch",
      routeBeat: "North Zone - Tue",
      paymentMethod: "upi",
      reviewReference: "BEAT-TUE-01",
      entries: [{ customerId: "customer", amountPaise: 25000, referenceNumber: "UTR-BEAT-1" }],
    }),
    expect.anything(),
  );
});

it("allocates unlinked supplier notes to a target bill and renders customer PDC intendedAllocations and credit note availableToAllocatePaise without crashing", async () => {
  const prevGet = api.get.getMockImplementation()!;
  api.get.mockImplementation(async (url: string) => {
    if (url.includes("/customers/customer/statement?")) {
      return response({
        ...customer,
        invoices: [{ invoiceId: "invoice-2", invoiceNumber: "W001/26-27/009", documentVersion: 4, totalPaise: 15000, paidPaise: 0, creditedPaise: 0, balancePaise: 15000, refundedPaise: 0, refundPayablePaise: 0, paymentRevision: 0 }],
        creditNotes: [{ creditNoteId: "cn-unabs", creditNoteNumber: "CRN-001", sourceInvoiceId: "invoice", payablePaise: 6000, allocatedOutPaise: 1000, availableToAllocatePaise: 5000 }],
        pendingPdcs: [{ eventId: "pdc-1", paymentMethod: "cheque", amountPaise: 4000, chequeDate: "2026-12-10", bankName: "HDFC", referenceNumber: "CHQ-771", status: "pending_clearance", intendedAllocations: [{ invoiceId: "invoice-2", invoiceNumber: "W001/26-27/009", amountPaise: 4000 }] }],
        pdcs: [{ eventId: "pdc-1", paymentMethod: "cheque", amountPaise: 4000, chequeDate: "2026-12-10", bankName: "HDFC", referenceNumber: "CHQ-771", status: "pending_clearance", intendedAllocations: [{ invoiceId: "invoice-2", invoiceNumber: "W001/26-27/009", amountPaise: 4000 }] }],
        periodSummary: { openingDuePaise: 0, periodInvoicedPaise: 15000, periodCollectedPaise: 0, periodCreditedPaise: 5000, periodRefundedPaise: 0, closingDuePaise: 10000 },
        totals: { duePaise: 15000, refundPayablePaise: 0, refundedPaise: 0 },
      });
    }
    if (url.includes("/suppliers/supplier/statement?")) {
      return response({
        ...supplier,
        returns: [{ id: "unlinked-ret", circularDocumentNumber: "DC-EXP-99", expectedCreditPaise: 5000, confirmedCreditPaise: 0 }],
        financialNotes: [{ id: "unlinked-fn", noteNumber: "FDN-SUP-01", noteKind: "credit_note", totalPaise: 3000, remainingClaimPaise: 3000, reason: "Scheme discount" }],
      });
    }
    return prevGet(url);
  });

  const view = mount();
  await chooseSupplier();
  change("Supplier financial action", "supplier_credit");
  change("Actual supplier amount (INR)", "30");
  change("Actual supplier document/payment reference", "SUP-CR-99");
  change("Actual supplier credit date", "2026-10-20");
  change("Supplier settlement review reference", "Allocate unlinked scheme note");
  change("Allocate Claim FDN-SUP-01 -> BILL-001 (INR)", "30");
  fireEvent.click(screen.getByRole("checkbox", { name: /verified this actual supplier credit note/ }));
  fireEvent.click(screen.getByRole("button", { name: "Record confirmed supplier credit" }));
  await screen.findByText("Supplier credit recorded");
  expect(api.post.mock.calls.at(-1)?.[1]).toMatchObject({
    allocations: [{ financialNoteId: "unlinked-fn", purchaseId: "purchase", amountPaise: 3000, expectedSettlementRevision: 0 }],
  });
  fireEvent.click(screen.getByRole("button", { name: "Done with financial command" }));

  fireEvent.click(screen.getByRole("tab", { name: "Customer dues & refunds" }));
  fireEvent.click(screen.getByRole("button", { name: "Search customer statements" }));
  fireEvent.click(await screen.findByRole("button", { name: "Open customer statement Actual customer" }));
  await screen.findByRole("region", { name: "Customer balance statement" });
  fireEvent.click(screen.getByRole("tab", { name: /^Credit Notes/ }));
  expect((await screen.findAllByText(/CRN-001/)).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("tab", { name: /Post-Dated Cheques/ }));
  await screen.findByText("Cheque CHQ-771");
  expect(screen.getByText(/Against:/)).toBeInTheDocument();
  view.unmount();
});
