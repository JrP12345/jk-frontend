import api from "@/lib/api";

export interface DpcoCeilingItem {
  id: string;
  genericName: string;
  strength?: string;
  dosageForm?: string;
  ceilingPricePaise: number;
  gstRatePercent: number;
  notificationRef: string;
  effectiveFrom: string;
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

export async function listDpcoCeilings(locationId: string) {
  const res = await api.get(`/pharmacy/dpco-ceilings?locationId=${encodeURIComponent(locationId)}`);
  return (res.data?.data?.items || []) as DpcoCeilingItem[];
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
