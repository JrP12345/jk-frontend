import api from "@/lib/api";

export interface PharmacyItcEntryItem {
  id: string;
  entryKind: "eligible_purchase" | "write_off_reversal" | "supplier_return_reversal" | "sample_reversal";
  direction: "credit" | "reversal";
  sourceType: string;
  sourceId?: string;
  supplierGstin?: string;
  invoiceNumber?: string;
  invoiceDate?: string;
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
  createdAt: string;
}

export interface PharmacyItcSummary {
  eligiblePaise: number;
  reversedPaise: number;
  netItcPaise: number;
  matchedCount: number;
  mismatchCount: number;
  pendingCount: number;
}

export async function fetchPharmacyItc(locationId: string, direction?: "credit" | "reversal") {
  const query = new URLSearchParams({ locationId, ...(direction ? { direction } : {}) });
  const res = await api.get(`/pharmacy/itc?${query}`);
  return res.data?.data as { summary: PharmacyItcSummary; items: PharmacyItcEntryItem[] };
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

export async function uploadGstr2bMatch(locationId: string, b2b: unknown[]) {
  const res = await api.post("/pharmacy/itc/gstr2b-match", { locationId, b2b });
  return res.data?.data as {
    matched: number;
    mismatched: number;
    notInBooks: Array<{ supplierGstin: string; invoiceNumber: string; portalTaxPaise: number }>;
  };
}
