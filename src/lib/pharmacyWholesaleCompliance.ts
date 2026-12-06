import api from "./api";
import type { WholesaleQuoteInput, WholesaleQuoteLineInput } from "./pharmacyWholesale";

export type TransportMode = "road" | "rail" | "air" | "ship";
export type DispatchStatus = "not_dispatched" | "packed" | "dispatched" | "in_transit" | "delivered";
export type ChallanMovementReason =
  | "sale_on_approval"
  | "quantity_unknown"
  | "stock_transfer_same_state"
  | "job_work"
  | "exhibition_or_testing";

export interface WholesaleEinvoiceState {
  applicable: boolean;
  status:
    | "not_applicable"
    | "pending_irp"
    | "pending_manual"
    | "reconciliation_required"
    | "irn_generated"
    | "failed"
    | "cancelled";
  providerMode?: "blocked" | "manual_portal" | "gsp_api";
  gatewayEnvironment?: "sandbox" | "production";
  docType?: "INV" | "CRN" | "DBN";
  irn?: string;
  ackNo?: string;
  ackDt?: string;
  signedQrCode?: string;
  signedInvoice?: string;
  verificationStatus?: "unverified" | "verified";
  verificationMethod?: "nic_qr_signature" | "provider_reconciliation";
  verifiedAt?: string;
  outcomeUncertain?: boolean;
  errorMessage?: string;
  retryCount?: number;
  cancelReasonCode?: string;
  cancelRemarks?: string;
  cancelledAt?: string;
  returnEwbApplicable?: boolean;
  returnEwbMandatoryReason?: string;
  returnEwbMode?: "none" | "buyer_ewb" | "seller_ewb" | "manual_portal";
  returnEwbNo?: string;
}

export type EwbTargetKind = "invoice" | "challan" | "purchase_return";

export interface WholesaleEwayBillState {
  applicable: boolean;
  mandatoryReason?: string;
  thresholdPaise?: number;
  status: "not_applicable" | "pending" | "reconciliation_required" | "part_b_pending" | "generated" | "failed" | "cancelled";
  providerMode?: "none" | "irp_integrated" | "gsp_api" | "manual_portal";
  gatewayEnvironment?: "sandbox" | "production";
  ewbNo?: string;
  ewbDate?: string;
  validUntil?: string;
  transMode?: TransportMode;
  transporterId?: string;
  transporterName?: string;
  transDocNo?: string;
  transDocDate?: string;
  vehicleNo?: string;
  vehicleType?: "regular" | "over_dimensional";
  distanceKm?: number;
  coveredByChallanNumber?: string;
  coveredByChallanEwbNo?: string;
  outcomeUncertain?: boolean;
  retryCount?: number;
  extensionCount?: number;
  lastExtendedAt?: string;
  errorMessage?: string;
}

export interface WholesaleDispatchDetails {
  mode: "counter_pickup" | "delivery";
  status: DispatchStatus;
  revision: number;
  shippingAddress?: string;
  shippingCity?: string;
  shippingStateCode?: string;
  shippingPinCode?: string;
  transporterName?: string;
  transporterId?: string;
  transportMode?: TransportMode;
  vehicleNo?: string;
  vehicleType?: "regular" | "over_dimensional";
  consignmentRef?: string;
  consignmentDate?: string;
  distanceKm?: number;
  packageCount?: number;
  grossWeightKg?: number;
  packingNotes?: string;
  packedAt?: string;
  dispatchedAt?: string;
  deliveredAt?: string;
}

export interface WholesaleDeliveryChallan {
  id: string;
  revision?: number;
  buyerRevision?: number;
  challanNumber: string;
  financialYear: string;
  status: "open" | "dispatched" | "partial" | "converted" | "returned";
  movementReason: ChallanMovementReason;
  reasonNotes?: string;
  convertible: boolean;
  issuedAt: string;
  buyerId: string;
  buyerSnapshot: { name: string; revision?: number; gstin?: string; stateCode?: string; address?: string };
  placeOfSupply: string;
  isInterstate: boolean;
  calculation?: {
    totals: { taxablePaise?: number; baseAmountPaise?: number; cgstPaise: number; sgstPaise: number; utgstPaise: number; igstPaise: number; payablePaise: number };
  };
  totals?: { taxablePaise: number; cgstPaise: number; sgstPaise: number; utgstPaise: number; igstPaise: number; payablePaise: number };
  remainingSummary?: {
    remainingTotalUnits: number;
    convertedTotalUnits: number;
    returnedTotalUnits: number;
    remainingEstimatedPayablePaise: number;
  };
  lines: Array<{
    lineId: string;
    description: string;
    hsnCode: string;
    quantity: number;
    billedQuantity: number;
    freeQuantity: number;
    convertedQuantity?: number;
    returnedQuantity?: number;
    remainingQuantity?: number;
    unitSnapshot?: { baseUnit: string };
    totalAmountPaise: number;
  }>;
  eWayBill?: WholesaleEwayBillState;
  dispatch?: WholesaleDispatchDetails;
  convertedInvoiceId?: string;
  convertedInvoiceNumber?: string;
  convertedAt?: string;
  conversions?: Array<{
    invoiceId: string;
    invoiceNumber: string;
    convertedAt: string;
    totalPaise: number;
    units: number;
  }>;
  returnedAt?: string;
  returnReason?: string;
  partialReturns?: Array<{
    returnedAt: string;
    reason: string;
    units: number;
    returnEwbNo?: string;
  }>;
}

export interface DispatchUpdatePayload {
  locationId: string;
  expectedDispatchRevision: number;
  mode?: "counter_pickup" | "delivery";
  status?: DispatchStatus;
  shippingAddress?: string;
  shippingCity?: string;
  shippingStateCode?: string;
  shippingPinCode?: string;
  transporterName?: string;
  transporterId?: string;
  transportMode?: TransportMode;
  vehicleNo?: string;
  vehicleType?: "regular" | "over_dimensional";
  consignmentRef?: string;
  consignmentDate?: string;
  distanceKm?: number;
  packageCount?: number;
  grossWeightKg?: number;
  packingNotes?: string;
}

export async function updateInvoiceDispatch(invoiceId: string, payload: DispatchUpdatePayload) {
  const res = await api.put(`/pharmacy/wholesale/invoices/${encodeURIComponent(invoiceId)}/dispatch`, payload);
  return res.data?.data as { id: string; targetKind: string; dispatch: WholesaleDispatchDetails; eWayBill?: WholesaleEwayBillState };
}

export async function updateChallanDispatch(challanId: string, payload: DispatchUpdatePayload) {
  const res = await api.put(`/pharmacy/wholesale/challans/${encodeURIComponent(challanId)}/dispatch`, payload);
  return res.data?.data as { id: string; targetKind: string; dispatch: WholesaleDispatchDetails; eWayBill?: WholesaleEwayBillState };
}

export async function fetchDispatchPdfBlob(invoiceId: string, locationId: string, type: "packing" | "dispatch"): Promise<{ blob: Blob; fileName: string }> {
  const res = await api.get(`/pharmacy/wholesale/invoices/${encodeURIComponent(invoiceId)}/dispatch-pdf?locationId=${encodeURIComponent(locationId)}&type=${type}`, {
    responseType: "blob",
  });
  const blob = res.data instanceof Blob ? res.data : new Blob([res.data], { type: "application/pdf" });
  const disposition = String((res.headers as Record<string, unknown> | undefined)?.["content-disposition"] || "");
  const matched = disposition.match(/filename="([^"]+)"/);
  return { blob, fileName: matched?.[1] || `wholesale-${type}.pdf` };
}

export async function fetchEinvoiceJson(invoiceId: string, locationId: string) {
  const res = await api.get(`/pharmacy/wholesale/invoices/${encodeURIComponent(invoiceId)}/e-invoice/json?locationId=${encodeURIComponent(locationId)}`);
  return res.data?.data as { filename: string; payload: Record<string, unknown> };
}

export async function generateEinvoiceIrn(invoiceId: string, locationId: string, idempotencyKey = `irn_${crypto.randomUUID()}`) {
  const res = await api.post(`/pharmacy/wholesale/invoices/${encodeURIComponent(invoiceId)}/e-invoice/generate`, { locationId }, { headers: { "Idempotency-Key": idempotencyKey } });
  return res.data?.data as { invoiceId: string; eInvoice: WholesaleEinvoiceState; eWayBill?: WholesaleEwayBillState };
}

export async function reconcileEinvoiceIrn(invoiceId: string, locationId: string) {
  const res = await api.post(`/pharmacy/wholesale/invoices/${encodeURIComponent(invoiceId)}/e-invoice/reconcile`, { locationId });
  return res.data?.data as { invoiceId: string; eInvoice: WholesaleEinvoiceState };
}

export async function recordManualEinvoiceIrn(
  invoiceId: string,
  payload: {
    locationId: string;
    irn: string;
    ackNo: string;
    ackDt: string;
    signedQrCode: string;
    signedInvoice?: string;
    reconcileWithProvider?: boolean;
  },
  idempotencyKey = `mirn_${crypto.randomUUID()}`,
) {
  const res = await api.post(`/pharmacy/wholesale/invoices/${encodeURIComponent(invoiceId)}/e-invoice/manual`, payload, { headers: { "Idempotency-Key": idempotencyKey } });
  return res.data?.data as { invoiceId: string; eInvoice: WholesaleEinvoiceState; eWayBill?: WholesaleEwayBillState };
}

export async function cancelEinvoiceIrn(invoiceId: string, payload: { locationId: string; cancelReasonCode: "1" | "2" | "3" | "4"; cancelRemarks: string; manualPortalConfirmed?: boolean }) {
  const res = await api.post(`/pharmacy/wholesale/invoices/${encodeURIComponent(invoiceId)}/e-invoice/cancel`, payload);
  return res.data?.data as { invoiceId: string; eInvoice: WholesaleEinvoiceState };
}

function ewbBaseUrl(targetKind: EwbTargetKind, id: string): string {
  const encoded = encodeURIComponent(id);
  if (targetKind === "purchase_return") return `/pharmacy/purchase-returns/${encoded}/e-way-bill`;
  return `/pharmacy/wholesale/${targetKind === "invoice" ? "invoices" : "challans"}/${encoded}/e-way-bill`;
}

export async function fetchEwbJson(targetKind: EwbTargetKind, id: string, locationId: string) {
  const res = await api.get(`${ewbBaseUrl(targetKind, id)}/json?locationId=${encodeURIComponent(locationId)}`);
  return res.data?.data as { filename: string; payload: Record<string, unknown> };
}

export async function generateEwayBill(targetKind: EwbTargetKind, id: string, locationId: string, idempotencyKey = `ewb_${crypto.randomUUID()}`) {
  const res = await api.post(`${ewbBaseUrl(targetKind, id)}/generate`, { locationId }, { headers: { "Idempotency-Key": idempotencyKey } });
  return res.data?.data as { targetId: string; eWayBill: WholesaleEwayBillState; reconciled?: boolean };
}

export async function reconcileEwayBill(targetKind: EwbTargetKind, id: string, locationId: string) {
  const res = await api.post(`${ewbBaseUrl(targetKind, id)}/reconcile`, { locationId });
  return res.data?.data as { targetId: string; eWayBill: WholesaleEwayBillState; reconciled?: boolean };
}

export async function recordManualEwayBill(
  targetKind: EwbTargetKind,
  id: string,
  payload: {
    locationId: string;
    ewbNo: string;
    ewbDate: string;
    validUntil?: string;
    vehicleNo?: string;
    vehicleType?: "regular" | "over_dimensional";
    transportMode?: TransportMode;
    consignmentRef?: string;
    consignmentDate?: string;
    transporterId?: string;
    transporterName?: string;
    distanceKm?: number;
    reconcileWithProvider?: boolean;
  },
) {
  const res = await api.post(`${ewbBaseUrl(targetKind, id)}/manual`, payload);
  return res.data?.data as { targetId: string; eWayBill: WholesaleEwayBillState; reconciled?: boolean };
}

export async function getCreditNoteCompliance(creditNoteId: string, locationId: string) {
  const res = await api.get(`/pharmacy/returns/credit-notes/${encodeURIComponent(creditNoteId)}/compliance?locationId=${encodeURIComponent(locationId)}`);
  return res.data?.data as WholesaleEinvoiceState | null;
}

export async function fetchCreditNoteEinvoiceJson(creditNoteId: string, locationId: string) {
  const res = await api.get(`/pharmacy/returns/credit-notes/${encodeURIComponent(creditNoteId)}/e-invoice/json?locationId=${encodeURIComponent(locationId)}`);
  return res.data?.data as { filename: string; payload: Record<string, unknown> };
}

export async function generateCreditNoteIrn(creditNoteId: string, locationId: string, idempotencyKey: string) {
  const res = await api.post(`/pharmacy/returns/credit-notes/${encodeURIComponent(creditNoteId)}/e-invoice/generate`, { locationId }, { headers: { "Idempotency-Key": idempotencyKey } });
  const data = (res.data?.data || {}) as Partial<WholesaleEinvoiceState>;
  return { applicable: true, status: "irn_generated", ...data } as WholesaleEinvoiceState;
}

export async function reconcileCreditNoteIrn(creditNoteId: string, locationId: string) {
  const res = await api.post(`/pharmacy/returns/credit-notes/${encodeURIComponent(creditNoteId)}/e-invoice/reconcile`, { locationId });
  const data = (res.data?.data || {}) as Partial<WholesaleEinvoiceState>;
  return { applicable: true, ...data } as WholesaleEinvoiceState;
}

export async function recordManualCreditNoteIrn(
  creditNoteId: string,
  payload: {
    locationId: string;
    irn: string;
    ackNo: string;
    ackDt: string;
    signedQrCode: string;
    signedInvoice?: string;
    reconcileWithProvider?: boolean;
  },
  idempotencyKey: string,
) {
  const res = await api.post(`/pharmacy/returns/credit-notes/${encodeURIComponent(creditNoteId)}/e-invoice/manual`, payload, { headers: { "Idempotency-Key": idempotencyKey } });
  const data = (res.data?.data || {}) as Partial<WholesaleEinvoiceState>;
  return { applicable: true, status: "irn_generated", ...data } as WholesaleEinvoiceState;
}

export async function cancelCreditNoteIrn(
  creditNoteId: string,
  payload: { locationId: string; cancelReasonCode: "1" | "2" | "3" | "4"; cancelRemarks: string; manualPortalConfirmed?: boolean },
) {
  const res = await api.post(`/pharmacy/returns/credit-notes/${encodeURIComponent(creditNoteId)}/e-invoice/cancel`, payload);
  return res.data?.data as WholesaleEinvoiceState;
}

export async function getFinancialNoteCompliance(financialNoteId: string, locationId: string) {
  const res = await api.get(`/pharmacy/financial-notes/${encodeURIComponent(financialNoteId)}/compliance?locationId=${encodeURIComponent(locationId)}`);
  return res.data?.data as WholesaleEinvoiceState | null;
}

export async function fetchFinancialNoteEinvoiceJson(financialNoteId: string, locationId: string) {
  const res = await api.get(`/pharmacy/financial-notes/${encodeURIComponent(financialNoteId)}/e-invoice/json?locationId=${encodeURIComponent(locationId)}`);
  return res.data?.data as { filename: string; payload: Record<string, unknown> };
}

export async function generateFinancialNoteIrn(financialNoteId: string, locationId: string, idempotencyKey = `fn_irn_${crypto.randomUUID()}`) {
  const res = await api.post(`/pharmacy/financial-notes/${encodeURIComponent(financialNoteId)}/e-invoice/generate`, { locationId }, { headers: { "Idempotency-Key": idempotencyKey } });
  return res.data?.data as WholesaleEinvoiceState;
}

export async function reconcileFinancialNoteIrn(financialNoteId: string, locationId: string) {
  const res = await api.post(`/pharmacy/financial-notes/${encodeURIComponent(financialNoteId)}/e-invoice/reconcile`, { locationId });
  return res.data?.data as WholesaleEinvoiceState;
}

export async function recordManualFinancialNoteIrn(
  financialNoteId: string,
  payload: {
    locationId: string;
    irn: string;
    ackNo: string;
    ackDt: string;
    signedQrCode: string;
    signedInvoice?: string;
    reconcileWithProvider?: boolean;
  },
  idempotencyKey = `fn_mirn_${crypto.randomUUID()}`,
) {
  const res = await api.post(`/pharmacy/financial-notes/${encodeURIComponent(financialNoteId)}/e-invoice/manual`, payload, { headers: { "Idempotency-Key": idempotencyKey } });
  return res.data?.data as WholesaleEinvoiceState;
}

export async function cancelFinancialNoteIrn(
  financialNoteId: string,
  payload: { locationId: string; cancelReasonCode: "1" | "2" | "3" | "4"; cancelRemarks: string; manualPortalConfirmed?: boolean },
) {
  const res = await api.post(`/pharmacy/financial-notes/${encodeURIComponent(financialNoteId)}/e-invoice/cancel`, payload);
  return res.data?.data as WholesaleEinvoiceState;
}

export async function updateEwayBillPartB(
  targetKind: EwbTargetKind,
  id: string,
  payload: {
    locationId: string;
    transportMode: TransportMode;
    vehicleNo?: string;
    vehicleType?: "regular" | "over_dimensional";
    consignmentRef?: string;
    consignmentDate?: string;
    transporterId?: string;
    transporterName?: string;
    fromPlace?: string;
    fromStateCode?: string;
    reasonCode?: "1" | "2" | "3" | "4" | "5";
    reasonRem?: string;
  },
) {
  const res = await api.post(`${ewbBaseUrl(targetKind, id)}/part-b`, payload);
  return res.data?.data as { targetId: string; eWayBill: WholesaleEwayBillState; dispatch?: WholesaleDispatchDetails };
}

export async function extendEwayBill(
  targetKind: EwbTargetKind,
  id: string,
  payload: {
    locationId: string;
    transportMode: TransportMode;
    vehicleNo?: string;
    consignmentRef?: string;
    consignmentDate?: string;
    fromPlace: string;
    fromStateCode: string;
    remainingDistance: number;
    extnRsnCode: "1" | "2" | "3" | "4" | "5";
    extnRemarks: string;
    transitType?: "R" | "W" | "O";
    consignmentStatus?: "M" | "T";
    validUntil?: string;
    manualPortalConfirmed?: boolean;
  },
) {
  const res = await api.post(`${ewbBaseUrl(targetKind, id)}/extend`, payload);
  return res.data?.data as { targetId: string; eWayBill: WholesaleEwayBillState };
}

export async function cancelEwayBill(targetKind: EwbTargetKind, id: string, payload: { locationId: string; cancelReasonCode: "1" | "2" | "3" | "4"; cancelRemarks: string; manualPortalConfirmed?: boolean }) {
  const res = await api.post(`${ewbBaseUrl(targetKind, id)}/cancel`, payload);
  return res.data?.data as { targetId: string; eWayBill: WholesaleEwayBillState };
}

export async function updatePurchaseReturnDispatch(purchaseReturnId: string, payload: DispatchUpdatePayload) {
  const res = await api.put(`/pharmacy/purchase-returns/${encodeURIComponent(purchaseReturnId)}/dispatch`, payload);
  return res.data?.data as { id: string; targetKind: string; dispatch: WholesaleDispatchDetails; eWayBill?: WholesaleEwayBillState };
}

export async function listDeliveryChallans(locationId: string, status?: string): Promise<{ items: WholesaleDeliveryChallan[]; nextCursor: string | null }> {
  const query = new URLSearchParams({ locationId });
  if (status) query.set("status", status);
  const res = await api.get(`/pharmacy/wholesale/challans?${query}`);
  return res.data?.data as { items: WholesaleDeliveryChallan[]; nextCursor: string | null };
}

export async function getDeliveryChallan(challanId: string, locationId: string): Promise<WholesaleDeliveryChallan> {
  const res = await api.get(`/pharmacy/wholesale/challans/${encodeURIComponent(challanId)}?locationId=${encodeURIComponent(locationId)}`);
  return res.data?.data as WholesaleDeliveryChallan;
}

export async function issueDeliveryChallan(
  payload: WholesaleQuoteInput & {
    expectedCustomerRevision: number;
    expectedProfileRevision: number;
    movementReason: ChallanMovementReason;
    reasonNotes?: string;
    dispatch?: Omit<DispatchUpdatePayload, "locationId" | "expectedDispatchRevision" | "status">;
    lines: WholesaleQuoteLineInput[];
  },
  idempotencyKey: string,
) {
  const res = await api.post("/pharmacy/wholesale/challans", payload, { headers: { "Idempotency-Key": idempotencyKey } });
  return res.data?.data as WholesaleDeliveryChallan;
}

export async function convertChallanToInvoice(
  challanId: string,
  payload: {
    locationId: string;
    expectedChallanRevision?: number;
    expectedProfileRevision: number;
    expectedCustomerRevision: number;
    paymentTermsDays?: number;
    creditOverrideReference?: string;
    creditOverrideReason?: string;
    roundOffPaise?: number;
    advanceAppliedPaise?: number;
    includeDocument?: true;
    lines?: Array<{ lineId: string; quantity: number }>;
  },
  idempotencyKey: string,
) {
  const res = await api.post(`/pharmacy/wholesale/challans/${encodeURIComponent(challanId)}/convert`, payload, {
    headers: { "Idempotency-Key": idempotencyKey },
  });
  return res.data?.data as {
    channel: "wholesale";
    invoiceId: string;
    invoiceNumber: string;
    deliveryChallanId: string;
    deliveryChallanNumber: string;
    challanStatus?: "partial" | "converted";
    totalPaise: number;
    paidPaise?: number;
    balanceDuePaise: number;
    status: string;
    eInvoice?: WholesaleEinvoiceState;
    eWayBill?: WholesaleEwayBillState;
    document?: unknown;
  };
}

export async function returnDeliveryChallan(
  challanId: string,
  payload: { locationId: string; expectedChallanRevision?: number; reason: string; returnEwbNo?: string; lines?: Array<{ lineId: string; quantity: number }> },
  idempotencyKey: string,
) {
  const res = await api.post(`/pharmacy/wholesale/challans/${encodeURIComponent(challanId)}/return`, payload, {
    headers: { "Idempotency-Key": idempotencyKey },
  });
  return res.data?.data as { challanId: string; challanNumber: string; status: "partial" | "returned" };
}

export async function fetchChallanPdfBlob(challanId: string, locationId: string): Promise<{ blob: Blob; fileName: string }> {
  const res = await api.get(`/pharmacy/wholesale/challans/${encodeURIComponent(challanId)}/pdf?locationId=${encodeURIComponent(locationId)}`, {
    responseType: "blob",
  });
  const blob = res.data instanceof Blob ? res.data : new Blob([res.data], { type: "application/pdf" });
  const disposition = String((res.headers as Record<string, unknown> | undefined)?.["content-disposition"] || "");
  const matched = disposition.match(/filename="([^"]+)"/);
  return { blob, fileName: matched?.[1] || "delivery-challan.pdf" };
}

export type ComplianceGatewayProviderType =
  | "taxpro_gsp"
  | "sandbox_co_in"
  | "cleartax_compatible"
  | "nic_irp_v1"
  | "generic_gsp_rest";

export type ProviderOperationKey =
  | "testConnection"
  | "generateIrn"
  | "getIrnByDoc"
  | "cancelIrn"
  | "generateEwbByIrn"
  | "getEwbByIrn"
  | "generateEwbStandalone"
  | "getEwbByDoc"
  | "getEwayBill"
  | "updateEwbPartB"
  | "extendEwbValidity"
  | "cancelEwb";

export interface ComplianceGatewayConnectionTestSummary {
  testedAt: string;
  testedEnvironment: "sandbox" | "production";
  ok: boolean;
  latencyMs: number;
  diagnosticCode?: string;
  correlationId?: string;
  endpointTested?: string;
  message?: string;
  operationsChecked?: string[];
}

export interface ComplianceGatewayState {
  locationId: string;
  configured: boolean;
  providerType: ComplianceGatewayProviderType;
  environment: "sandbox" | "production";
  baseUrl: string;
  ewbBaseUrl?: string;
  irpPreference?: "auto" | "1" | "2";
  gstin: string;
  clientId: string;
  username: string;
  enabled: boolean;
  revision: number;
  lastVerifiedAt?: string | null;
  lastAuthError?: string | null;
  lastAuthFailedAt?: string | null;
  authFailureCount?: number;
  lastConnectionTest?: ComplianceGatewayConnectionTestSummary | null;
}

export interface ComplianceProviderCapability {
  providerType: ComplianceGatewayProviderType;
  displayName: string;
  integrationRoute: "direct_irp" | "gsp_passthrough" | "gsp_saas_api" | "custom_rest_bridge";
  recommendedFor: string;
  authMechanism: string;
  encryptionScheme: string;
  staticIpRequiredByTenant: boolean;
  turnoverEligibility: string;
  pricingModel: string;
  credentialMapping: {
    clientIdLabel: string;
    clientSecretLabel: string;
    usernameLabel: string;
    passwordLabel: string;
    ewbBaseUrlSupported: boolean;
    irpPreferenceSupported: boolean;
  };
  approvedHosts: { sandbox: string[]; production: string[] };
  operations: Record<
    ProviderOperationKey,
    { supported: boolean; status: "verified" | "conditional" | "unsupported"; note?: string }
  >;
  caveats: string[];
}

export interface ComplianceGatewayCapabilitiesResponse {
  providers: ComplianceProviderCapability[];
  nicKeyConfig: {
    sandboxKeySource: string;
    productionKeySource: string;
    sandboxConfigured: boolean;
    productionConfigured: boolean;
  };
}

export interface ComplianceCallLogItem {
  id: string;
  operation: string;
  targetKind: string;
  targetId: string | null;
  documentNumber: string | null;
  correlationId: string;
  environment: "sandbox" | "production";
  providerType: string;
  httpMethod: string | null;
  endpointHost: string | null;
  endpointPath: string | null;
  httpStatus: number | null;
  outcome:
    | "success"
    | "duplicate_recovered"
    | "reconciliation_required"
    | "auth_failed"
    | "rate_limited"
    | "validation_failed"
    | "upstream_error"
    | "not_found";
  errorCode: string | null;
  remediationHint: string | null;
  sanitizedMessage: string | null;
  latencyMs: number | null;
  tokenRefreshed: boolean;
  createdAt: string;
}

export interface ComplianceGatewayStatusResponse {
  locationId: string;
  gateway: ComplianceGatewayState;
  taxProfileSummary: {
    configured: boolean;
    registration: string | null;
    gstin: string | null;
    eInvoiceMode: string;
    eWayBillMode: string;
    eWayBillEnabled: boolean;
    manualFallbackAlwaysAvailable: boolean;
  };
  session: {
    active: boolean;
    tokenExpiresAt?: string;
    remainingSeconds?: number;
    irpRouted?: string;
  };
  throttle: {
    windowCount: number;
    windowLimit: number;
    windowSeconds: number;
    consecutiveValidationErrors: number;
    cooldownRemainingSeconds: number;
    lastErrorCode?: string;
    lastErrorAt?: string;
  } | null;
  httpMetrics: Record<string, { state?: string; failures?: number; successes?: number; totalRequests?: number }>;
  nicKeySource: string;
  capabilities: ComplianceProviderCapability;
  queueSummary: {
    einvoicePending: number;
    einvoiceReconciliationRequired: number;
    einvoiceFailed: number;
    ewbReconciliationRequired: number;
    ewbFailed: number;
    outboxPending: number;
    outboxDeadLetter: number;
  };
  readinessChecks: Array<{
    key: string;
    label: string;
    ok: boolean;
    advisoryOnly?: boolean;
    note?: string;
  }>;
  recentCallLogs: ComplianceCallLogItem[];
}

export interface ComplianceGatewayConnectionTestResult {
  testedAt: string;
  testedEnvironment: "sandbox" | "production";
  ok: boolean;
  latencyMs: number;
  correlationId: string;
  endpointTested: string;
  message: string;
  operationsChecked: string[];
  providerType: ComplianceGatewayProviderType;
  tokenExpiresAt: string | null;
  publicKeySource: string | null;
  savedConfigUpdated: boolean;
}

export async function fetchComplianceGateway(locationId: string, signal?: AbortSignal) {
  const res = await api.get(`/pharmacy/compliance-gateway?locationId=${encodeURIComponent(locationId)}`, { signal });
  return res.data?.data as ComplianceGatewayState;
}

export async function saveComplianceGateway(payload: {
  locationId: string;
  expectedRevision: number;
  providerType: ComplianceGatewayProviderType;
  environment: "sandbox" | "production";
  baseUrl: string;
  ewbBaseUrl?: string;
  irpPreference?: "auto" | "1" | "2";
  gstin: string;
  clientId: string;
  username: string;
  clientSecret?: string;
  password?: string;
  enabled: boolean;
  confirmed: boolean;
}) {
  const res = await api.put("/pharmacy/compliance-gateway", payload);
  return res.data?.data as ComplianceGatewayState;
}

export async function fetchComplianceGatewayCapabilities(locationId: string, signal?: AbortSignal) {
  const res = await api.get(`/pharmacy/compliance-gateway/capabilities?locationId=${encodeURIComponent(locationId)}`, { signal });
  return res.data?.data as ComplianceGatewayCapabilitiesResponse;
}

export async function fetchComplianceGatewayStatus(locationId: string, signal?: AbortSignal) {
  const res = await api.get(`/pharmacy/compliance-gateway/status?locationId=${encodeURIComponent(locationId)}`, { signal });
  return res.data?.data as ComplianceGatewayStatusResponse;
}

export async function testComplianceGatewayConnection(payload: {
  locationId: string;
  providerType?: ComplianceGatewayProviderType;
  environment?: "sandbox" | "production";
  baseUrl?: string;
  ewbBaseUrl?: string;
  irpPreference?: "auto" | "1" | "2";
  gstin?: string;
  clientId?: string;
  username?: string;
  clientSecret?: string;
  password?: string;
}) {
  const res = await api.post("/pharmacy/compliance-gateway/test", payload);
  return res.data?.data as ComplianceGatewayConnectionTestResult;
}

export async function resetComplianceGatewaySession(locationId: string) {
  const res = await api.post("/pharmacy/compliance-gateway/reset-session", { locationId });
  return res.data?.data as { locationId: string; reset: boolean; session: { active: boolean } };
}
