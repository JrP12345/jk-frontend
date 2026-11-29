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
  channel: "retail" | "wholesale";
  medicineName: string;
  scheduleType: "schedule_x" | "narcotic";
  quantity: number;
  serialNumber: string;
  prescriptionCopyRef?: string;
  signedIndentRef?: string;
  buyerLicenceNumber?: string;
  retentionUntil: string;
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
  return (res.data?.data?.items || []) as ScheduleXRegisterItem[];
}
