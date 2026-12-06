import api from "./api";
import type { WholesaleDispatchDetails, WholesaleEinvoiceState, WholesaleEwayBillState } from "./pharmacyWholesaleCompliance";
export type FinanceKind =
  | "supplier_return"
  | "supplier_credit"
  | "supplier_payment"
  | "supplier_refund"
  | "customer_refund"
  | "customer_receipt"
  | "customer_advance"
  | "customer_advance_adjustment"
  | "customer_credit_allocation"
  | "customer_pdc"
  | "customer_cheque_bounce"
  | "opening_balance";
export interface FinanceReference { key: string; kind: FinanceKind; sourceId: string }
export interface FinanceOutcome { kind: FinanceKind; sourceId: string; requestKey: string; id: string; label: string; amountPaise: number; invoiceId?: string; data: Record<string, unknown> }
export interface FinanceParty { id: string; name: string; address: string; revision: number; archived: boolean; routeBeat?: string }
export interface SupplierObligation { purchaseId?: string; openingBalanceId?: string; supplierInvoiceNumber?: string; statementNumber?: string; payablePaise: number; confirmedCreditPaise: number; pendingCreditPaise: number; paidPaise: number; duePaise: number; supplierRefundReceivablePaise: number; settlementRevision: number }
export interface FinancialNoteSummary {
  id?: string;
  financialNoteId?: string;
  noteNumber: string;
  noteKind: "credit_note" | "debit_note";
  taxTreatment: "commercial_no_gst" | "gst_adjusted";
  reasonCategory: "rate_difference" | "post_sale_discount" | "shortage_damage_claim" | "scheme_rebate" | "other";
  issuedAt: string;
  sourceDate: string;
  sourceInvoiceId?: string;
  sourceInvoiceNumber?: string;
  sourcePurchaseId?: string;
  sourceSupplierInvoiceNumber?: string;
  receivableInvoiceId?: string;
  gstRate: number;
  baseAmountPaise: number;
  cgstPaise?: number;
  sgstPaise?: number;
  utgstPaise?: number;
  igstPaise?: number;
  totalPaise: number;
  appliedPaise?: number;
  availableToAllocatePaise?: number;
  confirmedCreditPaise?: number;
  remainingClaimPaise?: number;
  reason: string;
  referenceNumber?: string;
  eInvoice?: WholesaleEinvoiceState;
}
export interface SupplierReturnRow {
  id: string;
  purchaseId?: string;
  returnKind?: string;
  circularMode?: string;
  circularDocumentNumber?: string;
  expectedCreditPaise: number;
  confirmedCreditPaise: number;
  compliance?: {
    documentNumber: string;
    eWayBill?: WholesaleEwayBillState;
    dispatch?: WholesaleDispatchDetails;
  };
}
export interface SupplierStatement { supplierId: string; supplierName: string; locationId: string; currency: "INR"; purchases: SupplierObligation[]; openingBalances: SupplierObligation[]; returns: SupplierReturnRow[]; financialNotes?: FinancialNoteSummary[]; totals: Record<string, number> }
export interface CustomerLedgerCreditSummary {
  limitPaise: number | null;
  termsDays: number | null;
  blockOverdue: boolean;
  branchOutstandingPaise: number;
  orgOutstandingPaise: number;
  availableCreditPaise: number | null;
  overduePaise: number;
  overdueInvoiceCount: number;
  orgOverduePaise: number;
  orgOverdueCount: number;
  advanceBalancePaise: number;
  financialCreditAvailablePaise?: number;
  unabsorbedCreditNotePaise: number;
  pendingPdcPaise: number;
  pendingPdcCount: number;
  bouncedPdcPaise: number;
  bouncedPdcCount: number;
}
export interface CustomerStatement {
  customerId: string;
  customerName: string;
  partyRevision?: number;
  locationId: string;
  currency: "INR";
  asOf?: string;
  todayKey?: string;
  timezone?: string;
  invoices: Array<{
    invoiceId: string;
    invoiceNumber: string;
    invoiceType?: "B2C" | "B2B" | "SEZ" | "EXPORT";
    documentVersion: number;
    issuedAt?: string;
    creditDueAt?: string;
    creditAtIssuePaise?: number;
    isOverdue?: boolean;
    daysPastDue?: number;
    agingBucket?: "current" | "1_30" | "31_60" | "61_90" | "90_plus";
    status?: string;
    totalPaise: number;
    paidPaise: number;
    creditedPaise: number;
    creditAdjustedInPaise?: number;
    creditAdjustedOutPaise?: number;
    balancePaise: number;
    refundPayablePaise: number;
    refundedPaise: number;
    paymentRevision: number;
  }>;
  totals: Record<string, number>;
  creditSummary?: CustomerLedgerCreditSummary;
  ageing?: {
    asOf: string;
    currentPaise: number;
    days1To30Paise: number;
    days31To60Paise: number;
    days61To90Paise: number;
    daysOver90Paise: number;
    totalOutstandingPaise: number;
  };
  creditNotes?: Array<{
    creditNoteId: string;
    creditNoteNumber: string;
    noteKind: "gst_credit_note" | "commercial_credit_note";
    sourceInvoiceId: string;
    sourceInvoiceNumber: string;
    issuedAt: string;
    payablePaise: number;
    allocatedPaise?: number;
    allocatedOutPaise?: number;
    remainingAllocatablePaise?: number;
    availableToAllocatePaise?: number;
    sourceRefundPayablePaise: number;
    taxAdjustment: string;
    reason?: string;
  }>;
  pdcs?: Array<{
    eventId: string;
    referenceNumber: string;
    chequeDate?: string;
    bankName?: string;
    amountPaise: number;
    unallocatedAmountPaise: number;
    status: "pending_clearance" | "cleared" | "bounced";
    bounceReason?: string;
    clearanceReference?: string;
    recordedAt: string;
    intendedAllocations?: Array<{ invoiceId: string; invoiceNumber?: string; amountPaise: number }>;
    allocations?: Array<{ invoiceId: string; invoiceNumber?: string; amountPaise: number }>;
  }>;
  pendingPdcs?: Array<{
    eventId: string;
    referenceNumber: string;
    chequeDate?: string;
    bankName?: string;
    amountPaise: number;
    unallocatedAmountPaise: number;
    status: "pending_clearance";
    recordedAt: string;
    intendedAllocations?: Array<{ invoiceId: string; invoiceNumber?: string; amountPaise: number }>;
    allocations?: Array<{ invoiceId: string; invoiceNumber?: string; amountPaise: number }>;
  }>;
  paymentHistory?: Array<{
    id: string;
    eventId?: string;
    receiptId?: string;
    source: "collection_receipt" | "cash_event";
    kind: string;
    recordedAt: string;
    amountPaise: number;
    unallocatedAmountPaise?: number;
    paymentMethod: string;
    referenceNumber?: string;
    chequeDate?: string;
    bankName?: string;
    instrumentStatus?: string;
    bounceReason?: string;
    allocations: Array<{ invoiceId: string; invoiceNumber: string; amountPaise: number }>;
  }>;
  creditOverrides?: Array<{
    invoiceId: string;
    invoiceNumber: string;
    issuedAt: string;
    payablePaise: number;
    creditAtIssuePaise: number;
    reference: string;
    reason: string;
    approvedBy: string;
    approvedAt: string;
  }>;
  period?: { startDate?: string; endDate?: string };
  periodSummary?: {
    openingDuePaise: number;
    periodBilledPaise: number;
    periodCollectedPaise: number;
    periodCreditedPaise: number;
    periodRefundedPaise?: number;
    closingDuePaise: number;
  };
  openChallans?: Array<{
    challanId: string;
    challanNumber: string;
    movementReason: string;
    status: string;
    issuedAt?: string;
    provisionalTotalPaise: number;
    convertible?: boolean;
  }>;
  financialNotes?: FinancialNoteSummary[];
  gstStatementNotice?: string;
}
export interface RefundSource { invoiceId: string; invoiceNumber: string; locationId: string; customerName: string; currency: "INR"; paymentRevision: number; totalPaise: number; paidPaise: number; creditedPaise: number; refundedPaise: number; refundPayablePaise: number }
export interface SupplierReturnSource { purchaseId: string; locationId: string; supplierId: string; supplierName: string; supplierInvoiceNumber: string; purchaseRevision: number; settlementRevision: number; currency: "INR"; lines: Array<{ receiptId: string; receiptLineId: string; batchId: string; description: string; batchNumber: string; receivedQuantity: number; returnedQuantity: number; onHandQuantity: number; remainingQuantity: number; unitSnapshot: { baseUnit: string }; expiryValue: string }> }
export interface SupplierReturnIntent { locationId: string; reason: string; reviewReference: string; lines: Array<{ receiptId: string; receiptLineId: string; quantity: number }> }
export interface SupplierReturnQuote { purchaseId: string; locationId: string; currency: "INR"; expectedCreditPaise: number; issueInput: SupplierReturnIntent & { expectedPurchaseRevision: number; expectedSettlementRevision: number; expectedCreditPaise: number; lines: Array<SupplierReturnIntent["lines"][number] & { expectedStockRevision: number }> } }
const safe = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
export const financeKinds: FinanceKind[] = [
  "supplier_return",
  "supplier_credit",
  "supplier_payment",
  "supplier_refund",
  "customer_refund",
  "customer_receipt",
  "customer_advance",
  "customer_advance_adjustment",
  "customer_credit_allocation",
  "customer_pdc",
  "customer_cheque_bounce",
  "opening_balance",
];
export async function financeParties(locationId: string, kind: "supplier" | "customer", search: string, includeArchived: boolean, cursor?: string, signal?: AbortSignal, routeBeat?: string) {
  const query = new URLSearchParams({ locationId, kind, search, includeArchived: String(includeArchived) }); if (cursor) query.set("cursor", cursor);
  if (routeBeat?.trim()) query.set("routeBeat", routeBeat.trim());
  const response = await api.get(`/pharmacy/settlement-parties?${query}`, { signal }), page = response.data?.data;
  if (!page || !Array.isArray(page.items) || page.items.length > 25 || page.nextCursor !== null && typeof page.nextCursor !== "string" || page.items.some((party: FinanceParty) => !party.id || !party.name || !safe(party.revision))) throw new Error("Party lookup is incomplete");
  return page as { items: FinanceParty[]; nextCursor: string | null };
}
export async function financeOpeningParty(id: string, locationId: string, signal?: AbortSignal) {
  const response = await api.get(`/pharmacy/parties/${encodeURIComponent(id)}?locationId=${encodeURIComponent(locationId)}`, { signal }), party = response.data?.data as FinanceParty & { locationIds: string[]; kinds: string[] };
  if (!party || party.id !== id || !Array.isArray(party.locationIds) || !party.locationIds.includes(locationId) || !Array.isArray(party.kinds) || !party.name || !safe(party.revision)) throw new Error("Original opening party could not be loaded"); return party;
}
export async function supplierStatement(id: string, locationId: string, signal?: AbortSignal) {
  const response = await api.get(`/pharmacy/suppliers/${encodeURIComponent(id)}/statement?locationId=${encodeURIComponent(locationId)}`, { signal }), doc = response.data?.data as SupplierStatement;
  if (!doc || doc.supplierId !== id || doc.locationId !== locationId || doc.currency !== "INR" || !Array.isArray(doc.purchases) || !Array.isArray(doc.openingBalances) || !Array.isArray(doc.returns) || doc.purchases.length > 1000 || doc.openingBalances.length > 1000 || doc.returns.length > 10000 ||
      [...doc.purchases, ...doc.openingBalances].some(row => !safe(row.settlementRevision) || !safe(row.duePaise) || !safe(row.supplierRefundReceivablePaise)) || !doc.totals || Object.values(doc.totals).some(value => !safe(value))) throw new Error("Supplier statement is incomplete"); return doc;
}
export async function customerStatement(
  id: string,
  locationId: string,
  signalOrOpts?: AbortSignal | { signal?: AbortSignal; startDate?: string; endDate?: string },
) {
  const opts = signalOrOpts && "aborted" in signalOrOpts ? { signal: signalOrOpts } : (signalOrOpts || {});
  const query = new URLSearchParams({ locationId });
  if (opts.startDate) query.set("startDate", opts.startDate);
  if (opts.endDate) query.set("endDate", opts.endDate);
  const response = await api.get(`/pharmacy/customers/${encodeURIComponent(id)}/statement?${query}`, { signal: opts.signal }), doc = response.data?.data as CustomerStatement;
  if (!doc || doc.customerId !== id || doc.locationId !== locationId || doc.currency !== "INR" || !Array.isArray(doc.invoices) || doc.invoices.length > 1000 || doc.invoices.some(row => !row.invoiceId || !safe(row.balancePaise) || !safe(row.refundPayablePaise) || !safe(row.paymentRevision)) || !doc.totals || Object.values(doc.totals).some(value => !safe(value))) throw new Error("Customer statement is incomplete"); return doc;
}
export async function fetchCustomerStatementPdfBlob(id: string, locationId: string, startDate?: string, endDate?: string): Promise<{ blob: Blob; fileName: string }> {
  const query = new URLSearchParams({ locationId });
  if (startDate) query.set("startDate", startDate);
  if (endDate) query.set("endDate", endDate);
  const response = await api.get(`/pharmacy/customers/${encodeURIComponent(id)}/statement/pdf?${query}`, { responseType: "blob" });
  const blob = response.data instanceof Blob ? response.data : new Blob([response.data], { type: "application/pdf" });
  const disposition = String((response.headers as Record<string, unknown> | undefined)?.["content-disposition"] || "");
  const matched = disposition.match(/filename="([^"]+)"/);
  return { blob, fileName: matched?.[1] || "customer-statement.pdf" };
}
export async function refundSource(id: string, locationId: string, signal?: AbortSignal) {
  const response = await api.get(`/pharmacy/invoices/${encodeURIComponent(id)}/refund-source?locationId=${encodeURIComponent(locationId)}`, { signal }), doc = response.data?.data as RefundSource;
  if (!doc || doc.invoiceId !== id || doc.locationId !== locationId || doc.currency !== "INR" || [doc.paymentRevision, doc.totalPaise, doc.paidPaise, doc.creditedPaise, doc.refundedPaise, doc.refundPayablePaise].some(value => !safe(value))) throw new Error("Refund source is incomplete"); return doc;
}
export async function refundInvoicePage(locationId: string, invoiceNumber: string, cursor?: string, signal?: AbortSignal) {
  const query = new URLSearchParams({ locationId, invoiceNumber }); if (cursor) query.set("cursor", cursor);
  const response = await api.get(`/pharmacy/refund-invoices?${query}`, { signal }), page = response.data?.data;
  if (!page || !Array.isArray(page.items) || page.items.length > 25 || page.nextCursor !== null && typeof page.nextCursor !== "string") throw new Error("Refund invoice lookup is incomplete"); return page as { items: Array<{ id: string; invoiceNumber: string }>; nextCursor: string | null };
}
export async function supplierReturnSource(id: string, locationId: string, signal?: AbortSignal) {
  const response = await api.get(`/pharmacy/purchases/${encodeURIComponent(id)}/return-source?locationId=${encodeURIComponent(locationId)}`, { signal }), doc = response.data?.data as SupplierReturnSource;
  if (!doc || doc.purchaseId !== id || doc.locationId !== locationId || doc.currency !== "INR" || !Array.isArray(doc.lines) || doc.lines.length > 1000 || doc.lines.some(row => !row.receiptId || !row.receiptLineId || !row.unitSnapshot?.baseUnit || !safe(row.remainingQuantity) || !safe(row.onHandQuantity))) throw new Error("Supplier return source is incomplete"); return doc;
}
export async function supplierReturnQuote(id: string, input: SupplierReturnIntent, signal?: AbortSignal) {
  const response = await api.post(`/pharmacy/purchases/${encodeURIComponent(id)}/returns/quote`, input, { signal }), quote = response.data?.data as SupplierReturnQuote;
  if (!quote || quote.purchaseId !== id || quote.locationId !== input.locationId || quote.currency !== "INR" || !safe(quote.expectedCreditPaise) || quote.issueInput?.expectedCreditPaise !== quote.expectedCreditPaise || quote.issueInput.locationId !== input.locationId || quote.issueInput.reason !== input.reason || quote.issueInput.reviewReference !== input.reviewReference || !Array.isArray(quote.issueInput.lines) || quote.issueInput.lines.length !== input.lines.length || quote.issueInput.lines.some(line => !input.lines.some(row => row.receiptId === line.receiptId && row.receiptLineId === line.receiptLineId && row.quantity === line.quantity))) throw new Error("Supplier return review is incomplete"); return quote;
}
function outcome(value: unknown, reference: FinanceReference, locationId: string): FinanceOutcome {
  const data = value as Record<string, unknown>;
  if (!data || !locationId || data.locationId !== locationId || data.requestKey !== reference.key) throw new Error("Financial result could not be confirmed. Keep the same reference.");
  let id: unknown, label: unknown, amount: unknown;
  if (reference.kind === "opening_balance") { id = data.openingBalanceId; label = data.statementNumber; amount = data.amountPaise; if (data.partyId !== reference.sourceId || !["supplier_due", "customer_due"].includes(String(data.kind))) throw new Error("Opening source result does not match its reference"); }
  else if (reference.kind === "supplier_return") { id = data.returnId; label = "Supplier return"; amount = data.expectedCreditPaise; if (data.purchaseId !== reference.sourceId || data.supplierCreditConfirmed !== false) throw new Error("Supplier return result does not match its reference"); }
  else {
    id = data.eventId; label = data.referenceNumber; amount = data.amountPaise;
    const allocations = Array.isArray(data.allocations) ? (data.allocations as Array<{ amountPaise: number; invoiceId?: string }>) : [];
    const rawAllocatable = Array.isArray(data.allocations);
    const unallocated = data.unallocatedAmountPaise === undefined ? 0 : data.unallocatedAmountPaise;
    const allocatedSum = allocations.reduce((sum, row) => sum + BigInt(safe(row?.amountPaise) ? row.amountPaise : 0), BigInt(0));
    const allowEmptyAlloc = ["customer_advance", "customer_cheque_bounce"].includes(reference.kind) || (["customer_pdc", "customer_receipt"].includes(reference.kind) && unallocated === amount);
    const totalMatches = reference.kind === "customer_cheque_bounce"
      ? rawAllocatable && allocations.length === 0
      : reference.kind === "customer_advance"
        ? rawAllocatable && allocations.length === 0 && safe(unallocated) && unallocated === amount
        : ["customer_receipt", "customer_pdc"].includes(reference.kind)
          ? rawAllocatable && (allocations.length > 0 || allowEmptyAlloc) && allocations.length <= 100 && safe(unallocated) && allocatedSum + BigInt(unallocated) === BigInt(Number(amount))
          : rawAllocatable && allocations.length > 0 && allocations.length <= 100 && allocatedSum === BigInt(Number(amount));
    const validMethod =
      reference.kind === "supplier_credit"
        ? data.paymentMethod === "none"
        : reference.kind === "customer_advance_adjustment"
          ? data.paymentMethod === "advance"
          : reference.kind === "customer_credit_allocation"
            ? data.paymentMethod === "credit_note"
            : ["cash", "upi", "card", "bank", "neft_rtgs", "cheque"].includes(String(data.paymentMethod));
    if (data.kind !== reference.kind || (reference.kind === "customer_refund" ? data.invoiceId !== reference.sourceId : data.partyId !== reference.sourceId) || data.currency !== "INR" || !safe(amount) || amount <= 0 ||
        !totalMatches || allocations.some(row => !safe(row?.amountPaise) || row.amountPaise <= 0) ||
        reference.kind === "customer_refund" && (allocations.length !== 1 || allocations[0].invoiceId !== reference.sourceId) ||
        !validMethod || typeof data.recordedAt !== "string" || !Number.isFinite(new Date(data.recordedAt).getTime())) throw new Error("Settlement result does not match its reference");
  }
  if (typeof id !== "string" || !id || typeof label !== "string" || !label || !safe(amount)) throw new Error("Financial result is incomplete. Keep the same reference.");
  return { kind: reference.kind, sourceId: reference.sourceId, requestKey: reference.key, id, label, amountPaise: amount, invoiceId: typeof data.invoiceId === "string" ? data.invoiceId : undefined, data };
}
export async function submitFinance(reference: FinanceReference, input: object) {
  const path = reference.kind === "opening_balance" ? "/pharmacy/opening-balances" : reference.kind === "supplier_return" ? `/pharmacy/purchases/${encodeURIComponent(reference.sourceId)}/returns` : `/pharmacy/settlements/${reference.kind.replaceAll("_", "-")}`;
  const locationId = (input as { locationId?: unknown }).locationId; if (typeof locationId !== "string" || !locationId) throw new Error("Financial branch reference is missing");
  const response = await api.post(path, input, { headers: { "Idempotency-Key": reference.key } }); return outcome(response.data?.data, reference, locationId);
}
export async function resolveCustomerPdc(
  customerId: string,
  eventId: string,
  action: "clear" | "bounce",
  input: {
    locationId: string;
    manualConfirmed: true;
    reviewReference: string;
    clearanceReference?: string;
    bounceReason?: string;
    excessToAdvance?: boolean;
    allocations?: Array<{ invoiceId: string; amountPaise: number; expectedPaymentRevision?: number }>;
  },
  key: string
) {
  const response = await api.post(`/pharmacy/customers/${encodeURIComponent(customerId)}/pdc/${encodeURIComponent(eventId)}/${action}`, input, { headers: { "Idempotency-Key": key } });
  const expectedKind: FinanceKind = action === "bounce" ? "customer_cheque_bounce" : "customer_receipt";
  return outcome(response.data?.data, { key, kind: expectedKind, sourceId: customerId }, input.locationId);
}
export async function recoverFinance(reference: FinanceReference, locationId: string) {
  const kind = reference.kind === "opening_balance" ? "opening-balance-operations" : reference.kind === "supplier_return" ? "purchase-return-operations" : "cash-operations";
  const response = await api.get(`/pharmacy/${kind}/${encodeURIComponent(reference.key)}?locationId=${encodeURIComponent(locationId)}`); return outcome(response.data?.data, reference, locationId);
}

export async function listFinancialNotes(
  locationId: string,
  partyId?: string,
  partyRole?: "customer" | "supplier",
  signal?: AbortSignal,
): Promise<{ locationId: string; items: FinancialNoteSummary[] }> {
  const params = new URLSearchParams({ locationId });
  if (partyId) params.set("partyId", partyId);
  if (partyRole) params.set("partyRole", partyRole);
  const res = await api.get(`/pharmacy/financial-notes?${params}`, { signal });
  return res.data?.data as { locationId: string; items: FinancialNoteSummary[] };
}

export async function issueFinancialNote(
  payload: {
    locationId: string;
    partyId: string;
    partyRole: "customer" | "supplier";
    noteKind: "credit_note" | "debit_note";
    taxTreatment: "commercial_no_gst" | "gst_adjusted";
    reasonCategory: "rate_difference" | "post_sale_discount" | "shortage_damage_claim" | "scheme_rebate" | "other";
    sourceDate: string;
    baseAmountPaise: number;
    gstRate: number;
    taxMode?: "cgst_sgst" | "cgst_utgst" | "igst" | "exempt";
    sourceInvoiceId?: string;
    sourcePurchaseId?: string;
    applyToSource?: boolean;
    referenceNumber?: string;
    reason: string;
    reviewReference: string;
    expectedPartyRevision?: number;
    expectedSourceRevision?: number;
  },
  idempotencyKey: string,
): Promise<FinancialNoteSummary & { replayed?: boolean }> {
  const res = await api.post("/pharmacy/financial-notes", payload, {
    headers: { "Idempotency-Key": idempotencyKey },
  });
  return res.data?.data as FinancialNoteSummary & { replayed?: boolean };
}

export interface BeatCollectionResult {
  locationId: string;
  routeBeat?: string;
  paymentMethod: string;
  count: number;
  totalCollectedPaise: number;
  requestKey: string;
  replayed?: boolean;
}

export async function submitBeatCollection(
  payload: {
    locationId: string;
    routeBeat?: string;
    paymentMethod: "cash" | "upi" | "card" | "bank" | "neft_rtgs" | "cheque";
    reviewReference: string;
    entries: Array<{ customerId: string; amountPaise: number; referenceNumber: string }>;
  },
  idempotencyKey: string,
): Promise<BeatCollectionResult> {
  const res = await api.post("/pharmacy/settlements/beat-collection", payload, {
    headers: { "Idempotency-Key": idempotencyKey },
  });
  return res.data?.data as BeatCollectionResult;
}
