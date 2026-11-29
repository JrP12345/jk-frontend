import api from "@/lib/api";

export interface CourierShipmentItem {
  _id: string;
  provider: "shiprocket" | "delhivery" | "dunzo" | "manual";
  awbNumber: string;
  recipientName: string;
  recipientPincode: string;
  status: string;
  createdAt: string;
}

export interface FranchiseAgreementItem {
  _id: string;
  agreementCode: string;
  royaltyBps: number;
  pooledRebateBps: number;
  catalogLocked: boolean;
  status: string;
}

export interface InternationalTaxPreview {
  countryCode: string;
  currency: string;
  regime: string;
  netMinorUnits: number;
  taxMinorUnits: number;
  grossMinorUnits: number;
  breakdown: Array<{ label: string; amountMinorUnits: number }>;
}

export async function listCourierShipments(locationId: string) {
  const res = await api.get(`/pharmacy/courier/shipments?locationId=${encodeURIComponent(locationId)}`);
  return (res.data?.data?.items || []) as CourierShipmentItem[];
}

export async function createCourierShipment(payload: {
  locationId: string;
  provider: "shiprocket" | "delhivery" | "dunzo" | "manual";
  awbNumber: string;
  recipientName: string;
  recipientPincode: string;
}) {
  const res = await api.post("/pharmacy/courier/shipments", payload);
  return res.data?.data as CourierShipmentItem;
}

export async function listFranchiseAgreements(locationId: string) {
  const res = await api.get(`/pharmacy/franchise/agreements?locationId=${encodeURIComponent(locationId)}`);
  return (res.data?.data?.items || []) as FranchiseAgreementItem[];
}

export async function previewInternationalTax(params: {
  countryCode: string;
  currency: string;
  netMinorUnits: number;
  taxRateBps: number;
}) {
  const q = new URLSearchParams({
    countryCode: params.countryCode,
    currency: params.currency,
    netMinorUnits: String(params.netMinorUnits),
    taxRateBps: String(params.taxRateBps),
  });
  const res = await api.get(`/pharmacy/tax-engine/preview?${q}`);
  return res.data?.data as InternationalTaxPreview;
}

export interface CompoundingFormulaItem {
  _id: string;
  formulaName: string;
  finishedMedicineId: string;
  beyondUseHours: number;
  ingredients: Array<{ medicineId: string; medicineName: string; qtyPerBatch: number }>;
  professionalValidation: { validated: boolean; validatedByRef?: string };
  productionHistory: Array<{ batchNumber: string; producedQty: number; producedAt: string }>;
}

export interface LtcCycleItem {
  _id: string;
  residentName: string;
  residentCode: string;
  cycleNumber: number;
  cycleDays: number;
  medicineName: string;
  quantity: number;
  dispensedAt: string;
}

export async function listCompoundingFormulas(locationId: string) {
  const res = await api.get(`/pharmacy/specialty/compounding?locationId=${encodeURIComponent(locationId)}`);
  return (res.data?.data?.items || []) as CompoundingFormulaItem[];
}

export async function produceCompoundingBatch(payload: {
  id: string;
  locationId: string;
  batchNumber: string;
  producedQty: number;
}) {
  const res = await api.post(`/pharmacy/specialty/compounding/${encodeURIComponent(payload.id)}/produce`, payload);
  return res.data?.data as { batchNumber: string; producedQty: number };
}

export async function listLtcCycles(locationId: string) {
  const res = await api.get(`/pharmacy/specialty/ltc-cycles?locationId=${encodeURIComponent(locationId)}`);
  return (res.data?.data?.items || []) as LtcCycleItem[];
}

export async function recordLtcCycle(payload: {
  locationId: string;
  residentName: string;
  residentCode: string;
  cycleNumber: number;
  cycleDays: number;
  medicineId: string;
  quantity: number;
}) {
  const res = await api.post("/pharmacy/specialty/ltc-cycles", payload);
  return res.data?.data as LtcCycleItem;
}

export async function configureMedicineSpecialtyProfile(
  medicineId: string,
  payload: Record<string, unknown>,
) {
  const res = await api.post(`/pharmacy/specialty/medicines/${encodeURIComponent(medicineId)}/profile`, payload);
  return res.data?.data;
}

export async function verifyPackShipment(id: string, locationId: string) {
  const res = await api.post(`/pharmacy/courier/shipments/${encodeURIComponent(id)}/pack-verify`, { locationId });
  return res.data?.data as CourierShipmentItem;
}

export async function handoverShipment(id: string, locationId: string, riderHandoverRef: string) {
  const res = await api.post(`/pharmacy/courier/shipments/${encodeURIComponent(id)}/handover`, {
    locationId,
    riderHandoverRef,
    provider: "manual",
  });
  return res.data?.data as CourierShipmentItem;
}

export async function resolveShipmentFailure(id: string, locationId: string, status: "failed" | "cancelled" | "rto") {
  const res = await api.post(`/pharmacy/courier/shipments/${encodeURIComponent(id)}/resolve-failure`, {
    locationId,
    status,
    returnRestocked: true,
    paymentReconciled: true,
  });
  return res.data?.data as CourierShipmentItem;
}

export async function reconcileFranchiseRoyalty(agreementId: string, locationId: string, periodLabel: string) {
  const res = await api.post("/pharmacy/franchise/royalty-reconcile", {
    agreementId,
    locationId,
    periodLabel,
    reference: `REC-${Date.now().toString().slice(-6)}`,
  });
  return res.data?.data as { periodLabel: string; turnoverPaise: number; royaltyPaise: number; pooledRebatePaise: number };
}
