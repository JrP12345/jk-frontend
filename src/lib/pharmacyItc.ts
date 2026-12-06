import api from "@/lib/api";

export interface PharmacyItcEntryItem {
  id: string;
  entryKind:
    | "eligible_purchase"
    | "write_off_reversal"
    | "supplier_return_reversal"
    | "sample_reversal"
    | "supplier_note_credit"
    | "supplier_note_reversal"
    | "rule37_reversal"
    | "rule37_reclaim"
    | "rule42_43_reversal";
  direction: "credit" | "reversal";
  sourceType: string;
  sourceId?: string;
  relatedPurchaseId?: string;
  supplierGstin?: string;
  invoiceNumber?: string;
  invoiceDate?: string;
  reverseCharge?: boolean;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  utgstPaise?: number;
  igstPaise: number;
  totalTaxPaise: number;
  sectionRef: string;
  reason?: string;
  gstr2bStatus: "pending" | "matched" | "mismatch" | "not_applicable";
  gstr2bDiffPaise?: number;
  gstr2bPeriod?: string;
  gstr2bSection?: string;
  gstr2bReason?: string;
  headMismatch?: boolean;
  createdAt: string;
}

export interface PharmacyItcSummary {
  eligiblePaise: number;
  reversedPaise: number;
  netItcPaise: number;
  rule37ReversedPaise?: number;
  rule37ReclaimedPaise?: number;
  rcmCreditPaise?: number;
  matchedCount: number;
  mismatchCount: number;
  pendingCount: number;
  byHead?: {
    igstPaise: number;
    cgstPaise: number;
    sgstPaise: number;
    utgstPaise: number;
  };
}

export interface Rule37OverdueItem {
  purchaseId: string;
  supplierId: string;
  supplierName: string;
  supplierGstin?: string;
  supplierInvoiceNumber: string;
  invoiceDate: string;
  ageDays: number;
  payablePaise: number;
  paidPaise: number;
  duePaise: number;
  originalItcPaise: number;
  netReversedRule37Paise: number;
  remainingReversiblePaise: number;
  recommendedReversal: {
    taxablePaise: number;
    igstPaise: number;
    cgstPaise: number;
    sgstPaise: number;
    utgstPaise: number;
  };
  expectedCountNote?: number;
}

export interface Gstr2bMatchResult {
  retPeriod?: string;
  matched: number;
  mismatched: number;
  notInBooksCount?: number;
  matchedEntries?: Array<{
    id: string;
    section: string;
    supplierGstin: string;
    documentNumber: string;
    bookTaxPaise: number;
    portalTaxPaise: number;
  }>;
  mismatchedEntries?: Array<{
    id: string;
    section: string;
    supplierGstin: string;
    documentNumber: string;
    bookTaxPaise: number;
    portalTaxPaise: number;
    diffPaise: number;
    headMismatch: boolean;
    reason: string;
  }>;
  notInBooks: Array<{
    section?: string;
    supplierGstin: string;
    documentNumber?: string;
    invoiceNumber: string;
    portalTaxPaise: number;
    itcAvl?: string;
    reason?: string;
  }>;
}

export async function fetchPharmacyItc(
  locationId: string,
  filter?: "credit" | "reversal" | { direction?: "credit" | "reversal"; gstr2bStatus?: string; startDate?: string; endDate?: string },
) {
  const opts = typeof filter === "string" ? { direction: filter } : filter || {};
  const query = new URLSearchParams({ locationId });
  if (opts.direction) query.set("direction", opts.direction);
  if (opts.gstr2bStatus && opts.gstr2bStatus !== "all") query.set("gstr2bStatus", opts.gstr2bStatus);
  if (opts.startDate) query.set("startDate", opts.startDate);
  if (opts.endDate) query.set("endDate", opts.endDate);
  const res = await api.get(`/pharmacy/itc?${query}`);
  return res.data?.data as { summary: PharmacyItcSummary; totalMatchingCount?: number; truncated?: boolean; items: PharmacyItcEntryItem[] };
}

export async function createSampleItcReversal(payload: {
  locationId: string;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  utgstPaise?: number;
  igstPaise: number;
  reason: string;
  invoiceNumber?: string;
}) {
  const res = await api.post("/pharmacy/itc/sample-reversal", payload);
  return res.data?.data as { id: string; entryKind: string; totalTaxPaise: number; sectionRef: string };
}

export async function uploadGstr2bMatch(
  locationId: string,
  payload: unknown[] | { b2b?: unknown[]; b2ba?: unknown[]; cdn?: unknown[]; ret_period?: string; fp?: string },
) {
  const body = Array.isArray(payload) ? { locationId, b2b: payload } : { locationId, ...payload };
  const res = await api.post("/pharmacy/itc/gstr2b-match", body);
  return res.data?.data as Gstr2bMatchResult;
}

export async function fetchRule37OverduePurchases(locationId: string) {
  const query = new URLSearchParams({ locationId });
  const res = await api.get(`/pharmacy/itc/rule37-monitor?${query}`);
  return res.data?.data as { cutoffDays: number; items: Rule37OverdueItem[]; totalAtRiskItcPaise: number };
}

export async function createItcAdjustment(payload: {
  locationId: string;
  entryKind: "rule37_reversal" | "rule37_reclaim" | "rule42_43_reversal";
  purchaseId?: string;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  utgstPaise?: number;
  igstPaise: number;
  sectionRef?: string;
  reason: string;
}) {
  const res = await api.post("/pharmacy/itc/adjustment", payload);
  return res.data?.data as { id: string; entryKind: string; direction: "credit" | "reversal"; totalTaxPaise: number; sectionRef: string };
}
