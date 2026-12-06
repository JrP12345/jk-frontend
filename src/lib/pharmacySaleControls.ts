import api from "./api";

export interface PharmacySaleControl { revision: number; blocked: boolean; reason: string; reviewReference: string; changedAt: string; changedBy: string; blockedAt?: string }
export interface PharmacySaleControls {
  medicineId: string; locationId: string; name: string; saleControl: PharmacySaleControl | null;
  batches: Array<{ id: string; batchNumber: string; expiryDate: string; status: string; saleControl: PharmacySaleControl | null }>;
  nextCursor: string | null;
}
const validControl = (row: PharmacySaleControl | null) => row === null || Boolean(row && Number.isSafeInteger(row.revision) && row.revision >= 1 && typeof row.blocked === "boolean" && typeof row.reason === "string" && typeof row.reviewReference === "string" && Number.isFinite(Date.parse(row.changedAt)));
export async function readPharmacySaleControls(medicineId: string, locationId: string, cursor?: string, signal?: AbortSignal): Promise<PharmacySaleControls> {
  const params = new URLSearchParams({ locationId, ...(cursor ? { cursor } : {}) });
  const { data } = await api.get(`/pharmacy/medicines/${encodeURIComponent(medicineId)}/sale-controls?${params}`, { signal });
  const row = data?.data as PharmacySaleControls;
  if (!row || row.medicineId !== medicineId || row.locationId !== locationId || typeof row.name !== "string" || !validControl(row.saleControl) || !Array.isArray(row.batches) || row.batches.length > 25 || row.batches.some(lot => !/^[a-f\d]{24}$/.test(lot.id) || !validControl(lot.saleControl)) || row.nextCursor !== null && typeof row.nextCursor !== "string") throw new Error("Sale controls could not be confirmed. Reload before making a change.");
  return row;
}
export async function savePharmacySaleControl(kind: "product" | "batch", id: string, locationId: string, input: { expectedRevision: number; blocked: boolean; reason: string; reviewReference: string; confirmed: true }) {
  const { data } = await api.put(`/pharmacy/${kind === "product" ? "medicines" : "batches"}/${encodeURIComponent(id)}/sale-control`, { locationId, ...input });
  const saved = data?.data;
  if (saved?.id !== id || saved.locationId !== locationId || !validControl(saved.saleControl) || saved.saleControl?.revision !== input.expectedRevision + 1 || saved.saleControl.blocked !== input.blocked) throw new Error("Sale-control save is uncertain. Reload to check its current result.");
  return saved as { offlineNotice: string | null };
}

export interface RecallImpact { medicineId: string; locationId: string; batchNumber: string | null; coverage: string; canTraceBills: boolean; products: Array<{ medicineId: string; locationId: string; branch: string; name: string; match: string; physicalUnits: number; archived?: boolean; blocked: boolean; batchCount: number }>; nextCursor: string | null; supplies: Array<{ id: string; invoiceId: string; invoiceNumber?: string; locationId: string; suppliedAt: string; lines: Array<{ medicineId: string; quantity: number; batchNumber: string | null }> }>; nextSupplyCursor: string | null }
export async function readRecallImpact(medicineId: string, locationId: string, query: { cursor?: string; supplyCursor?: string; batchId?: string } = {}, signal?: AbortSignal): Promise<RecallImpact> {
  const row = (await api.get("/pharmacy/medicines/" + encodeURIComponent(medicineId) + "/recall-impact", { params: { locationId, ...query }, signal })).data?.data as RecallImpact;
  if (!row || row.medicineId !== medicineId || row.locationId !== locationId || typeof row.coverage !== "string" || !Array.isArray(row.products) || row.products.length > 25 || !Array.isArray(row.supplies) || row.supplies.length > 25 || row.products.some(item => !item.medicineId || !item.locationId || !Number.isSafeInteger(item.physicalUnits) || item.physicalUnits < 0)) throw Error("Recall impact scope could not be confirmed");
  return row;
}

export interface PharmacyRecallRecord {
  id: string;
  recallNumber: string;
  medicineId: string;
  productName: string;
  batchNumber?: string;
  severity: "class_i" | "class_ii" | "class_iii";
  reason: string;
  noticeReference: string;
  status: "holds_applied" | "notified" | "recovering" | "closed";
  revision: number;
  summary: {
    totalStockUnits: number;
    quarantinedUnits: number;
    disposedUnits: number;
    supplierReturnedUnits: number;
    customerReturnedUnits: number;
    notifiedCount: number;
  };
  branchScopes: Array<{
    locationId: string;
    branchName: string;
    medicineId: string;
    batchIds: string[];
    physicalUnitsAtStart: number;
    quarantinedUnits: number;
    disposedUnits: number;
    supplierReturnedUnits: number;
    customerReturnedUnits: number;
    holdApplied: boolean;
    offlineNotice?: string;
  }>;
  affectedSupplies: Array<{
    id: string;
    supplyType: string;
    documentNumber: string;
    locationId: string;
    branchName?: string;
    suppliedAt: string;
    quantity: number;
    returnedQuantity: number;
    recipientName?: string;
    recipientPhoneMasked?: string;
    recipientEmail?: string;
    notificationStatus: string;
    notifiedAt?: string;
    customerOutcomeNote?: string;
  }>;
  closure?: { closedAt: string; closureReference: string; dispositionSummary: string };
}

export async function listPharmacyRecalls(locationId: string, signal?: AbortSignal) {
  const { data } = await api.get("/pharmacy/recalls", { params: { locationId }, signal });
  return (data?.data?.items || []) as PharmacyRecallRecord[];
}
export async function readPharmacyRecall(recallId: string, locationId: string, signal?: AbortSignal) {
  const { data } = await api.get(`/pharmacy/recalls/${encodeURIComponent(recallId)}`, { params: { locationId }, signal });
  return data?.data as PharmacyRecallRecord;
}
export async function initiateClosedLoopRecall(input: {
  locationId: string;
  medicineId: string;
  batchId?: string;
  batchNumber?: string;
  severity: "class_i" | "class_ii" | "class_iii";
  reason: string;
  noticeReference: string;
  confirmed: true;
}) {
  const { data } = await api.post("/pharmacy/recalls", input);
  return data?.data as PharmacyRecallRecord;
}
export async function notifyPharmacyRecall(recallId: string, input: { locationId: string; expectedRevision: number; messageNote?: string }) {
  const { data } = await api.post(`/pharmacy/recalls/${encodeURIComponent(recallId)}/notify`, input);
  return data?.data as PharmacyRecallRecord;
}
export async function disposePharmacyRecall(
  recallId: string,
  input: {
    locationId: string;
    expectedRevision: number;
    action: "quarantine_disposal" | "supplier_return_record" | "customer_return_record" | "customer_acknowledged";
    batchId?: string;
    quantity?: number;
    supplyId?: string;
    referenceNote: string;
  },
) {
  const { data } = await api.post(`/pharmacy/recalls/${encodeURIComponent(recallId)}/dispose`, input);
  return data?.data as PharmacyRecallRecord;
}
export async function closePharmacyRecall(
  recallId: string,
  input: { locationId: string; expectedRevision: number; closureReference: string; dispositionSummary: string; confirmedZeroRemaining: true },
) {
  const { data } = await api.post(`/pharmacy/recalls/${encodeURIComponent(recallId)}/close`, input);
  return data?.data as PharmacyRecallRecord;
}
