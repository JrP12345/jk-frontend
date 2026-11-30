import api from "@/lib/api";

export interface InwardChallanLine {
  lineId: string;
  medicineId: string;
  medicineSnapshot: { name: string; genericName?: string; strength?: string };
  unitSnapshot: { version: number; baseUnit: string; packUnit: string; unitsPerPack: number };
  batchId: string;
  batchNumber: string;
  expiryPrecision: "day" | "month";
  expiryValue: string;
  gs1Scan?: { rawQr: string; gtin?: string; serial?: string };
  packs: number;
  looseUnits: number;
  baseQuantity: number;
  costTotalPaise: number;
  sellingPricePaise: number;
  mrpPaise?: number;
}

export interface InwardChallanItem {
  id: string;
  supplierId: string;
  supplierName: string;
  challanNumber: string;
  challanDate: string;
  status: "open" | "reconciled";
  revision: number;
  linkedPurchaseId?: string;
  linkedPurchaseInvoiceNumber?: string;
  notes: string;
  lines: InwardChallanLine[];
}

export async function listInwardChallans(locationId: string, status?: "open" | "reconciled") {
  const query = new URLSearchParams({ locationId, ...(status ? { status } : {}) });
  const res = await api.get(`/pharmacy/inward-challans?${query}`);
  return (res.data?.data?.items || []) as InwardChallanItem[];
}

export async function receiveInwardChallan(
  payload: {
    locationId: string;
    supplierId: string;
    challanNumber: string;
    challanDate: string;
    notes?: string;
    lines: Array<{
      medicineId: string;
      batchNumber: string;
      expiry: { precision: "day" | "month"; value: string };
      gs1Qr?: string;
      packs: number;
      looseUnits: number;
      costTotalPaise: number;
      sellingPricePaise: number;
      mrpPaise?: number;
    }>;
  },
  idempotencyKey: string,
) {
  const res = await api.post("/pharmacy/inward-challans", payload, {
    headers: { "Idempotency-Key": idempotencyKey },
  });
  return res.data?.data as { id: string; challanNumber: string; status: string; revision: number; linesCount: number };
}

export async function reconcileInwardChallan(
  challanId: string,
  payload: { locationId: string; purchaseId: string; expectedChallanRevision: number },
) {
  const res = await api.post(`/pharmacy/inward-challans/${encodeURIComponent(challanId)}/reconcile`, payload);
  return res.data?.data as { id: string; challanNumber: string; status: string; linkedPurchaseId: string; linkedPurchaseInvoiceNumber: string };
}
