import api from "@/lib/api";

export interface DpcoCeilingItem {
  id: string;
  organizationScoped?: boolean;
  genericName: string;
  strength?: string;
  dosageForm?: string;
  ceilingPricePaise: number;
  maxWithGstPaise?: number;
  gstRatePercent: number;
  notificationRef: string;
  effectiveFrom: string;
}

export interface DpcoCeilingPage {
  items: DpcoCeilingItem[];
  nextCursor: string | null;
}

export interface ScheduleXRegisterItem {
  _id: string;
  channel: "retail" | "wholesale" | "clinical" | "hospital_ipd";
  medicineName: string;
  scheduleType: "schedule_x";
  batchNumber: string;
  quantityDispensed: number;
  sellerLicenceForm: string;
  sellerLicenceNumber: string;
  prescriptionCopyRef?: string;
  signedIndentRef?: string;
  buyerLicenceNumber?: string;
  pharmacistRegNumber?: string;
  retentionUntil: string;
  dispensedAt: string;
  createdAt: string;
}

export interface NdpsRegisterItem {
  _id: string;
  channel: "retail" | "wholesale" | "clinical" | "hospital_ipd";
  medicineName: string;
  batchNumber: string;
  quantityDispensed: number;
  ndpsAuthorityMode: "licensed_chemist" | "licensed_dealer" | "recognized_medical_institution";
  ndpsLicenceForm: string;
  ndpsLicenceNumber: string;
  form3ERef?: string;
  consignmentNoteRef?: string;
  signedIndentRef?: string;
  buyerLicenceNumber?: string;
  pharmacistRegNumber?: string;
  retentionUntil: string;
  dispensedAt: string;
  createdAt: string;
}

export async function listDpcoCeilingsPage(
  locationId: string,
  options?: { search?: string; cursor?: string; limit?: number },
): Promise<DpcoCeilingPage> {
  const params = new URLSearchParams({ locationId });
  if (options?.search?.trim()) params.set("search", options.search.trim());
  if (options?.cursor) params.set("cursor", options.cursor);
  if (options?.limit) params.set("limit", String(options.limit));
  const res = await api.get(`/pharmacy/dpco-ceilings?${params}`);
  return {
    items: (res.data?.data?.items || []) as DpcoCeilingItem[],
    nextCursor: (res.data?.data?.nextCursor ?? null) as string | null,
  };
}

export async function listDpcoCeilings(locationId: string) {
  const res = await api.get(`/pharmacy/dpco-ceilings?locationId=${encodeURIComponent(locationId)}`);
  return (res.data?.data?.items || []) as DpcoCeilingItem[];
}

export async function deactivateDpcoCeiling(id: string, locationId: string) {
  await api.delete(`/pharmacy/dpco-ceilings/${encodeURIComponent(id)}?locationId=${encodeURIComponent(locationId)}`);
}

export async function saveDpcoCeiling(payload: {
  locationId: string;
  genericName: string;
  strength?: string;
  dosageForm?: string;
  ceilingPricePaise: number;
  gstRatePercent: number;
  notificationRef: string;
  effectiveFrom: string;
}) {
  const res = await api.post("/pharmacy/dpco-ceilings", payload);
  return res.data?.data as DpcoCeilingItem;
}

export async function listScheduleXRegister(locationId: string) {
  const res = await api.get(`/pharmacy/schedule-x-register?locationId=${encodeURIComponent(locationId)}`);
  return (Array.isArray(res.data?.data) ? res.data.data : res.data?.data?.items || []) as ScheduleXRegisterItem[];
}

export async function listNdpsRegister(locationId: string) {
  const res = await api.get(`/pharmacy/ndps-register?locationId=${encodeURIComponent(locationId)}`);
  return (Array.isArray(res.data?.data) ? res.data.data : res.data?.data?.items || []) as NdpsRegisterItem[];
}
