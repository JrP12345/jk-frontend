import api from "@/lib/api";

export interface IpdRequisitionLine {
  lineId: string;
  medicineId: string;
  medicineName: string;
  requestedQty: number;
  issuedQty: number;
  returnedQty: number;
  marEntries: Array<{ administeredAt: string; doseQty: number; notes?: string }>;
}

export interface IpdRequisitionItem {
  _id: string;
  patientId?: string;
  admissionRef: string;
  wardName: string;
  bedNumber?: string;
  status: "requested" | "issued" | "partially_returned" | "returned" | "cancelled";
  dischargeReconciled?: boolean;
  dischargeInvoiceId?: string;
  lines: IpdRequisitionLine[];
  createdAt: string;
}

export interface CrashCartItem {
  _id: string;
  cartCode: string;
  wardOrOtName: string;
  sealNumber?: string;
  status: "sealed" | "opened" | "replenishment_due";
  items: Array<{
    medicineId: string;
    medicineName: string;
    parLevelQty: number;
    currentQty: number;
    batchNumber?: string;
    expiryDate?: string;
  }>;
}

export interface InsuranceSplitQuote {
  grossPaise: number;
  payerSharePaise: number;
  patientCopayPaise: number;
  disallowedPaise: number;
  preAuthExceededPaise: number;
}

export interface PharmacyClaimItem {
  _id: string;
  claimNumber: string;
  invoiceId?: string;
  payerName: string;
  policyNumber: string;
  totalClaimAmount: number;
  approvedAmount?: number;
  status: "submitted" | "under_review" | "approved" | "rejected" | "settled";
  createdAt: string;
}

export async function listIpdRequisitions(locationId: string) {
  const res = await api.get(`/pharmacy/ipd/requisitions?locationId=${encodeURIComponent(locationId)}`);
  return (res.data?.data?.items || []) as IpdRequisitionItem[];
}

export async function createIpdRequisition(payload: {
  locationId: string;
  patientId?: string;
  admissionRef: string;
  wardName: string;
  bedNumber?: string;
  lines: Array<{ medicineId: string; requestedQty: number }>;
}) {
  const res = await api.post("/pharmacy/ipd/requisitions", payload);
  return res.data?.data as IpdRequisitionItem;
}

export async function issueIpdRequisition(
  id: string,
  locationId: string,
  options?: { doctorId?: string; vaultCustodyVerified?: boolean },
) {
  const res = await api.post(`/pharmacy/ipd/requisitions/${encodeURIComponent(id)}/issue`, {
    locationId,
    ...(options?.doctorId ? { doctorId: options.doctorId } : {}),
    ...(options?.vaultCustodyVerified ? { vaultCustodyVerified: true } : {}),
  });
  return res.data?.data as IpdRequisitionItem;
}

export async function recordMarAdministration(payload: {
  id: string;
  locationId: string;
  lineId: string;
  doseQty: number;
  notes?: string;
}) {
  const res = await api.post(`/pharmacy/ipd/requisitions/${encodeURIComponent(payload.id)}/mar`, payload);
  return res.data?.data as IpdRequisitionItem;
}

export async function returnIpdWardStock(payload: {
  id: string;
  locationId: string;
  lineId: string;
  returnQty: number;
}) {
  const res = await api.post(`/pharmacy/ipd/requisitions/${encodeURIComponent(payload.id)}/return`, payload);
  return res.data?.data as IpdRequisitionItem;
}

export async function reconcileIpdDischarge(payload: {
  locationId: string;
  admissionRef: string;
  patientId?: string;
  encounterId?: string;
  doctorId?: string;
  payerName?: string;
  policyNumber?: string;
  defaultCopayPercent?: number;
}) {
  const res = await api.post("/pharmacy/ipd/discharge-reconcile", payload);
  return res.data?.data as {
    invoiceId: string;
    invoiceNumber: string;
    totalAmount: number;
    taxAmount?: number;
    requisitionsCount: number;
    claim?: { claimId: string; claimNumber: string; payerSharePaise: number; patientCopayPaise: number };
  };
}

export async function listCrashCarts(locationId: string) {
  const res = await api.get(`/pharmacy/ipd/crash-carts?locationId=${encodeURIComponent(locationId)}`);
  return (res.data?.data?.items || []) as CrashCartItem[];
}

export async function saveCrashCart(payload: {
  locationId: string;
  cartCode: string;
  wardOrOtName: string;
  sealNumber?: string;
  items: Array<{ medicineId: string; parLevelQty: number; currentQty: number }>;
}) {
  const res = await api.post("/pharmacy/ipd/crash-carts", payload);
  return res.data?.data as CrashCartItem;
}

export async function consumeCrashCart(payload: {
  id: string;
  locationId: string;
  medicineId: string;
  usedQty: number;
}) {
  const res = await api.post(`/pharmacy/ipd/crash-carts/${encodeURIComponent(payload.id)}/consume`, payload);
  return res.data?.data as CrashCartItem;
}

export async function replenishCrashCart(payload: { id: string; locationId: string; sealNumber?: string }) {
  const res = await api.post(`/pharmacy/ipd/crash-carts/${encodeURIComponent(payload.id)}/replenish`, payload);
  return res.data?.data as CrashCartItem;
}

export async function quotePharmacyInsuranceSplit(payload: {
  locationId: string;
  tpaName: string;
  defaultCopayPercent?: number;
  preAuthCeilingPaise?: number;
  lines: Array<{ serviceCode?: string; totalPaise: number }>;
}) {
  const res = await api.post("/pharmacy/insurance/split-quote", payload);
  return res.data?.data as InsuranceSplitQuote;
}

export async function listPharmacyClaims(locationId: string) {
  const res = await api.get(`/pharmacy/insurance/claims?locationId=${encodeURIComponent(locationId)}`);
  return (res.data?.data?.items || []) as PharmacyClaimItem[];
}

export async function submitPharmacyInsuranceClaim(payload: {
  locationId: string;
  invoiceId: string;
  patientId: string;
  payerName: string;
  policyNumber: string;
  preAuthCode?: string;
  preAuthCeilingPaise?: number;
  defaultCopayPercent?: number;
}) {
  const res = await api.post("/pharmacy/insurance/claims", payload);
  return res.data?.data as { claimId: string; claimNumber: string; split: InsuranceSplitQuote };
}

export async function adjudicatePharmacyClaim(payload: {
  id: string;
  locationId: string;
  status: "under_review" | "approved" | "settled" | "rejected";
  approvedAmount?: number;
}) {
  const res = await api.post(`/pharmacy/insurance/claims/${encodeURIComponent(payload.id)}/adjudicate`, payload);
  return res.data?.data as PharmacyClaimItem;
}
